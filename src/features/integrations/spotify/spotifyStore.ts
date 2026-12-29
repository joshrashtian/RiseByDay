import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  buildAuthorizeUrl,
  exchangeCodeForTokens,
  fetchCurrentlyPlaying,
  fetchProfile,
  fetchRecentlyPlayed,
  refreshAccessToken,
  SpotifyAuthError,
  SpotifyRateLimitError,
} from "@/features/integrations/spotify/api";
import { resolveClientId } from "@/features/integrations/spotify/config";
import {
  getSpotifyClientId,
  useIntegrationsConfigStore,
} from "@/features/integrations/integrationsConfigStore";
import {
  latestPlayedAtMs,
  mergePlays,
} from "@/features/integrations/spotify/history";
import {
  createCodeVerifier,
  createState,
  deriveCodeChallenge,
} from "@/features/integrations/oauth/pkce";
import { isTauri } from "@/lib/tauriEnv";
import type {
  SpotifyAccount,
  SpotifyNowPlaying,
  SpotifyPlay,
  SpotifyTokens,
} from "@/types";

const STORAGE_KEY = "risebyday-spotify";

/**
 * Tauri `invoke` rejects with the raw Rust `Err` payload — a plain string for
 * `Result<T, String>` — so an `instanceof Error` check alone would swallow
 * every listener failure behind the generic fallback.
 */
function describeError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

type OauthCallback = {
  code: string | null;
  state: string | null;
  error: string | null;
};

export type SpotifyStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

type SpotifyState = {
  tokens?: SpotifyTokens;
  account?: SpotifyAccount;
  /**
   * Append-only local log, newest first. Spotify has no history-by-date API,
   * so this is accumulated by polling and is the only long-term record.
   */
  plays: SpotifyPlay[];
  /** Epoch ms of the first successful poll — history cannot predate it. */
  historyStartedAt?: number;
  lastSyncedAt?: number;

  status: SpotifyStatus;
  error?: string;
  nowPlaying?: SpotifyNowPlaying | null;
  isSyncing: boolean;

  /** Saves the user's own client ID to integrations.json. */
  setClientId: (clientId: string) => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => void;
  clearHistory: () => void;
  syncHistory: () => Promise<void>;
  /** Cheap single-endpoint refresh of `nowPlaying`, safe to poll often. */
  syncNowPlaying: () => Promise<void>;
};

/** The client ID older versions kept in this store's localStorage. */
let legacyClientId: string | undefined;

/** Moves a client ID saved by an older version into integrations.json, once.
 * Run after the config has loaded. */
export async function migrateLegacySpotifyClientId(): Promise<void> {
  const legacy = legacyClientId;
  legacyClientId = undefined;
  if (!legacy || getSpotifyClientId()) return;
  try {
    await useIntegrationsConfigStore.getState().setValue("spotify", "clientId", legacy);
  } catch (err) {
    console.error("Could not move the Spotify client ID into integrations.json", err);
  }
}

/** Serialises refreshes so parallel callers cannot burn the rotated token. */
let refreshInFlight: Promise<SpotifyTokens> | null = null;

export const useSpotifyStore = create<SpotifyState>()(
  persist(
    (set, get) => {
      /** Returns a live access token, refreshing (and rotating) if needed. */
      async function ensureAccessToken(): Promise<string> {
        const { tokens } = get();
        if (!tokens) throw new SpotifyAuthError("Spotify is not connected.");
        if (Date.now() < tokens.expiresAt) return tokens.accessToken;

        const clientId = resolveClientId(getSpotifyClientId());
        if (!clientId) throw new SpotifyAuthError("Missing Spotify client ID.");

        refreshInFlight ??= refreshAccessToken({
          clientId,
          refreshToken: tokens.refreshToken,
        })
          .then((next) => {
            set({ tokens: next });
            return next;
          })
          .finally(() => {
            refreshInFlight = null;
          });

        return (await refreshInFlight).accessToken;
      }

      return {
        plays: [],
        status: "disconnected",
        isSyncing: false,
        nowPlaying: null,

        setClientId: (clientId) =>
          useIntegrationsConfigStore.getState().setValue("spotify", "clientId", clientId),

        connect: async () => {
          if (get().status === "connecting") return;

          const clientId = resolveClientId(getSpotifyClientId());
          if (!clientId) {
            set({
              status: "error",
              error:
                "Add your Spotify client ID in Settings before connecting.",
            });
            return;
          }
          if (!isTauri()) {
            set({
              status: "error",
              error:
                "Connecting needs the desktop app — the OAuth redirect is caught by a local listener.",
            });
            return;
          }

          set({ status: "connecting", error: undefined });

          try {
            const codeVerifier = createCodeVerifier();
            const state = createState();
            const codeChallenge = await deriveCodeChallenge(codeVerifier);

            // Start listening *before* opening the browser, otherwise a fast
            // redirect can arrive before the port is bound. Both are awaited
            // together so a bind failure is caught rather than left as an
            // unhandled rejection while `openUrl` is still pending.
            const [result] = await Promise.all([
              invoke<OauthCallback>("spotify_oauth_listen", { timeoutSecs: 300 }),
              openUrl(buildAuthorizeUrl({ clientId, codeChallenge, state })),
            ]);

            if (result.error) throw new Error(`Spotify denied access: ${result.error}`);
            if (!result.code) throw new Error("Spotify did not return an authorization code.");
            if (result.state !== state) {
              throw new Error("Spotify returned a mismatched state value.");
            }

            const tokens = await exchangeCodeForTokens({
              clientId,
              code: result.code,
              codeVerifier,
            });
            const account = await fetchProfile(tokens.accessToken);

            set({
              tokens,
              account,
              status: "connected",
              error: undefined,
              historyStartedAt: get().historyStartedAt ?? Date.now(),
            });

            await get().syncHistory();
          } catch (error) {
            set({
              status: "error",
              error: describeError(error, "Could not connect to Spotify."),
            });
          }
        },

        disconnect: () =>
          set({
            tokens: undefined,
            account: undefined,
            status: "disconnected",
            error: undefined,
            nowPlaying: null,
          }),

        // The log is kept on disconnect — it is unrecoverable once dropped.
        clearHistory: () =>
          set({ plays: [], historyStartedAt: undefined, lastSyncedAt: undefined }),

        syncNowPlaying: async () => {
          if (!get().tokens) return;
          try {
            const accessToken = await ensureAccessToken();
            set({ nowPlaying: await fetchCurrentlyPlaying(accessToken) });
          } catch (error) {
            if (error instanceof SpotifyAuthError) {
              set({
                tokens: undefined,
                account: undefined,
                nowPlaying: null,
                status: "error",
                error: "Spotify sign-in expired. Reconnect to keep logging plays.",
              });
            }
            // Rate limits and network blips just leave the last value in place.
          }
        },

        syncHistory: async () => {
          const { tokens, isSyncing, plays } = get();
          if (!tokens || isSyncing) return;

          set({ isSyncing: true });
          try {
            const accessToken = await ensureAccessToken();

            // `after` keeps the response to plays we have not logged yet. On a
            // first sync we take the full window Spotify will give us.
            const cursor = latestPlayedAtMs(plays);
            const [incoming, nowPlaying] = await Promise.all([
              fetchRecentlyPlayed(accessToken, cursor),
              fetchCurrentlyPlaying(accessToken).catch(() => null),
            ]);

            set({
              plays: mergePlays(plays, incoming),
              nowPlaying,
              lastSyncedAt: Date.now(),
              status: "connected",
              error: undefined,
              historyStartedAt: get().historyStartedAt ?? Date.now(),
            });
          } catch (error) {
            if (error instanceof SpotifyRateLimitError) {
              // Transient and self-correcting; the next poll backs off anyway.
              return;
            }
            if (error instanceof SpotifyAuthError) {
              set({
                tokens: undefined,
                account: undefined,
                status: "error",
                error: "Spotify sign-in expired. Reconnect to keep logging plays.",
              });
              return;
            }
            set({
              status: "error",
              error: describeError(error, "Could not reach Spotify."),
            });
          } finally {
            set({ isSyncing: false });
          }
        },
      };
    },
    {
      name: STORAGE_KEY,
      // Transient fields are recomputed on launch; only durable state persists.
      partialize: (state) => ({
        tokens: state.tokens,
        account: state.account,
        plays: state.plays,
        historyStartedAt: state.historyStartedAt,
        lastSyncedAt: state.lastSyncedAt,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.tokens) state.status = "connected";
        // Captured before the next persist write drops it; see
        // migrateLegacySpotifyClientId.
        const legacy = (state as { clientIdOverride?: unknown } | undefined)
          ?.clientIdOverride;
        if (typeof legacy === "string" && legacy.trim()) {
          legacyClientId = legacy.trim();
        }
      },
    },
  ),
);

export function selectIsSpotifyConnected(state: SpotifyState): boolean {
  return Boolean(state.tokens);
}

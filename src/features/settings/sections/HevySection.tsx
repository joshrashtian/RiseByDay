import { useEffect, useId, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { IoEyeOffOutline, IoEyeOutline, IoKeyOutline, IoOpenOutline } from "react-icons/io5";
import { HevyLogo } from "@/features/integrations/hevy/HevyLogo";
import { isTauri } from "@/lib/tauriEnv";
import { useHevyStore } from "@/features/integrations/hevy/hevyStore";
import {
  selectHevyApiKey,
  useIntegrationsConfigStore,
} from "@/features/integrations/integrationsConfigStore";
import Container from "@/features/settings/components/Container";
import SettingsHeader from "@/features/settings/components/Header";

const HEVY_DEVELOPER_URL = "https://hevy.com/settings?developer";

export function HevySection() {
  const uid = useId();
  const apiKey = useIntegrationsConfigStore(selectHevyApiKey);
  const setValue = useIntegrationsConfigStore((s) => s.setValue);
  const hevyError = useHevyStore((s) => s.error);

  const [draft, setDraft] = useState(apiKey ?? "");
  const [reveal, setReveal] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The file loads asynchronously and reloads on focus: follow it.
  useEffect(() => {
    setDraft(apiKey ?? "");
  }, [apiKey]);

  const save = async (value: string, message: string) => {
    setError(null);
    try {
      await setValue("hevy", "apiKey", value);
      setStatus(message);
      window.setTimeout(() => setStatus(null), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  };

  const openDeveloperPage = () => {
    if (isTauri()) void openUrl(HEVY_DEVELOPER_URL);
    else window.open(HEVY_DEVELOPER_URL, "_blank", "noopener");
  };

  return (
    <div className="space-y-5">
      <SettingsHeader>
        <div className="flex items-start gap-3">
          <HevyLogo className="mt-1 size-6 shrink-0 text-ink" />
          <div>
            <SettingsHeader.Title>Hevy</SettingsHeader.Title>
            <SettingsHeader.Subtitle>
              Show your workouts on your calendar. Needs Hevy Pro.
            </SettingsHeader.Subtitle>
          </div>
        </div>
      </SettingsHeader>

      <Container>
        <Container.Header icon={<IoKeyOutline />} heading="API key" />
        <Container.Body className="space-y-3 px-4 py-4">
          <p className="text-sm font-medium text-ink">
            {apiKey ? "Connected" : "Not connected"}
          </p>
          {apiKey && hevyError ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Hevy returned an error ({hevyError}). Check that the key is right
              and your Hevy Pro is active.
            </p>
          ) : null}
          <p className="text-sm text-muted">
            In Hevy, open Settings → Developer and create an API key, then paste
            it here. It's saved on this computer only, in{" "}
            <code className="font-mono">integrations.json</code>, and is never
            synced or uploaded.
          </p>
          <button
            type="button"
            onClick={openDeveloperPage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            Open Hevy developer settings
            <IoOpenOutline className="size-3.5" aria-hidden />
          </button>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save(draft, "Saved");
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor={`${uid}-key`} className="sr-only">
              Hevy API key
            </label>
            <div className="relative min-w-0 flex-1">
              <input
                id={`${uid}-key`}
                type={reveal ? "text" : "password"}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Paste your API key"
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-lg border border-line bg-surface py-2 pl-3 pr-9 font-mono text-xs text-ink outline-none ring-accent/40 focus:ring-2"
              />
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? "Hide key" : "Show key"}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-ink"
              >
                {reveal ? <IoEyeOffOutline aria-hidden /> : <IoEyeOutline aria-hidden />}
              </button>
            </div>
            <button
              type="submit"
              disabled={draft.trim() === (apiKey ?? "")}
              className="shrink-0 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-surface transition-opacity disabled:opacity-40"
            >
              Save
            </button>
            {apiKey ? (
              <button
                type="button"
                onClick={() => void save("", "Removed")}
                className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
              >
                Remove
              </button>
            ) : null}
          </form>
          {status || error ? (
            <p
              className={`text-xs ${error ? "text-red-600 dark:text-red-300" : "text-muted"}`}
            >
              {error ?? status}
            </p>
          ) : null}
        </Container.Body>
      </Container>
    </div>
  );
}

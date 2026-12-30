# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Frontend dev server only (port 1420, hot reload)
bun run dev

# Full Tauri desktop app with hot reload (preferred for development)
bun run tauri dev

# Type-check + Vite build (frontend only)
bun run build

# Full native app bundle
bun run tauri build

# Toggle sidebar: Cmd+\ (keyboard shortcut wired in sidebar.tsx)
```

There is no test suite.

## Architecture

**Stack:** Tauri v2 (Rust shell) + React 19 + TypeScript + Vite + Tailwind CSS v4 + Zustand + React Router (HashRouter) + Framer Motion (`motion/react`)

**`@/` path alias** maps to `src/`.

### Folder layout (`src/`)

Code is grouped **by feature**, not by file type.

| Folder | What lives there |
|---|---|
| `main.tsx` | Entry point: mounts the providers and `App` |
| `app/` | `App.tsx` (router), `App.css`, `providers/`, app-wide `hooks/`, and `shell/` (sidebar, right panel, breadcrumbs) |
| `features/<name>/` | Everything for one feature: screens, components, store, hooks and helpers |
| `cloud/` | Supabase client, API client, row mappers, and `sync/` |
| `ui/` | Shared presentational controls (buttons, inputs, selects, date picker, icons) |
| `lib/` | Small app-wide helpers that belong to no feature (feature flags, zoom, Tauri detection) |
| `types/` | Shared types |
| `assets/` | Fonts, audio, images. The docs site loads fonts from here |

Features: `auth`, `blocks`, `calendar`, `cognition` (command bar and its window),
`home`, `integrations` (`canvas`, `google`, `hevy`, `ics`, `oauth`, `spotify`,
`weather`), `pomodoro`, `projects`, `settings`, `social`, `sounds`, `tasks`,
`themes`, `toolkit`, `undo`, `welcome`.

A feature's screen and store sit at the top of its folder. Larger features add
subfolders (`components/`, `hooks/`, `lib/`, `pages/`, `views/`, `sections/`);
small ones stay flat. Import with `./` or `../` inside a feature and `@/` across
features.

### Entry point & provider tree

`src/main.tsx` wraps everything in:
```
MotionPreferenceProvider → GuideProvider → ContextMenuProvider → PopupProvider
  → DayTransitionProvider → ProfileProvider → RightPanelProvider → App
```

`src/app/App.tsx` owns the top-level router, sidebar layout, and the settings modal (opened as an overlay on top of `/`, not a real route).

### State

Each store sits at the top of its feature folder. The persisted ones use Zustand `persist` to localStorage:

| Store | Key | What it holds |
|---|---|---|
| `tasksStore` | `risebyday-tasks` | All tasks, CRUD, ICS import |
| `settingsStore` | *(settings)* | Visual prefs, sidebar state, blocks, categories, audio, zoom |
| `pomodoroStore` | *(pomodoro)* | Timer state, dock visibility |
| `homeFocusStore` | *(inline)* | Focused task ID, drag state |
| `calendarIntegrationsStore` | *(calendars)* | Connected calendar configs |
| `spotifyStore` | `risebyday-spotify` | Spotify tokens + accumulated play log |

`settingsStore` is the configuration hub — it holds `blockConfigs` (time-of-day blocks), `categoryConfigs`, `sidebar` state (mode, width, nav order), `audioPrefs`, and `customSounds`.

### Cloud (Supabase)

Postgres schema lives in `supabase/migrations/` as six idempotent SQL files
(apply in filename order via the dashboard SQL editor or `supabase db push`);
`supabase/seed.sql` fills a dev account, `supabase/reset_dev.sql` wipes a dev
project. `supabase/README.md` covers the dev/prod split and the sync contract.

| Layer | File |
|---|---|
| Typed client | `src/cloud/supabase.ts` (`createClient<Database>`) |
| Auth | `src/features/auth/authStore.ts` |
| Task sync | `src/cloud/sync/tasksSync.ts` — `syncNow()` pulls a delta, then pushes dirty rows; merge rules in `taskMerge.ts` |
| Category sync | `src/cloud/sync/categoriesSync.ts` — three-way merge against a persisted last-synced snapshot; runs at the start of `syncNow()` |
| Row types | `src/types/database.ts` — hand-maintained mirror of the SQL |
| Row ⇄ domain | `src/cloud/mappers.ts` — pure, no React |

`src/types/index.ts`, `src/types/database.ts` and `src/cloud/mappers.ts` are
the portable set: copy them into a CLI or React Native client and the only
change needed is the `@/` path alias.

Two rules the schema depends on: `tasks.updated_at` is **client-owned** (it is
the last-write-wins token, so there is no server trigger on it; the delta cursor
is the server-stamped `server_updated_at`), and deletes are **soft** — `deleted_at` is set so other devices observe the
delete on their next pull.

### Spotify

Read-only listening history, surfaced as a tab in the right panel.

**Hidden behind `VITE_ENABLE_SPOTIFY=true`** (`src/lib/featureFlags.ts`). Spotify
only grants extended quota to apps with 250k+ MAU, so the app is stuck in
development mode (hand-allowlisted users only). With the flag off, the route,
settings section, toolkit panel, right-panel tab, Pomodoro now-playing and
calendar listening rail are all hidden; the code stays in place.

| Layer | File |
|---|---|
| OAuth loopback listener | `src-tauri/src/spotify_oauth.rs` (`spotify_oauth_listen`) |
| Flow config | `src/features/integrations/spotify/config.ts` |
| PKCE helpers | `src/features/integrations/oauth/pkce.ts` |
| Web API client | `src/features/integrations/spotify/api.ts` |
| Log merge / day grouping | `src/features/integrations/spotify/history.ts` |
| Store | `src/features/integrations/spotify/spotifyStore.ts` |
| Right panel tab | `src/features/integrations/spotify/SpotifyListeningHistory.tsx` |

Auth is **Authorization Code + PKCE** — a desktop app cannot hold a client
secret. Rust binds a one-shot `TcpListener` on `127.0.0.1:14565` to catch the
redirect; that URI is matched by Spotify as an exact string, so the port here
and the one registered in the dashboard must agree.

The constraint that shapes everything: `/me/player/recently-played` returns only
the **last 50 plays** and cannot be queried by date. So the day-by-day timeline
is not fetched but **accumulated** — `useSpotifyHistorySync` polls every 3
minutes while the window is visible, and `mergePlays` dedupes on Spotify's
`played_at`. History cannot be backfilled before the day the account was
connected, and the log is capped at `MAX_STORED_PLAYS` because it lives in
localStorage.

### Providers (`src/app/providers/`)

- **`ContextMenuProvider`** — right-click menus via `contextMenu.openMenu(event, items)`
- **`PopupProvider`** — modal popup system; `usePopup()` returns `open(content)` / `close()`
- **`DayTransitionProvider`** — focus mode toggle (current-block vs all-day)
- **`ProfileProvider`** — profile bottom sheet; `openProfile()` from `useProfile()`
- **`RightPanelProvider`** — right panel state, via `useRightPanel()`

### Theme system (`src/features/themes/`)

Color themes are JSON files. Built-in ones live in `presets/`; `colorThemes.ts` parses them and `main.tsx` applies the saved one before first paint. User themes are files on disk, read through `src-tauri/src/user_themes.rs` and held in `userThemesStore`. `appTheme.ts` handles light / dark / system.

### Sidebar (`src/app/shell/sidebar/sidebar.tsx`)

Three content modes: `"tasks"` | `"social"` | `"apps"`. In tasks mode, `SidebarProjectsList` lists projects; today's tasks live in the right panel (`TodayTasksPanel`). Nav items support drag-to-reorder (Framer Motion `Reorder`). Width snaps to 220 / 240 / 320 / 520 px.

**Adaptive layout.** Independently of the content mode, the sidebar picks a *layout mode* from the app's width (`useAppViewportWidth` → `resolveSidebarLayoutMode` in `src/app/shell/sidebar/sidebarLayout.ts`), surfaced as `data-sidebar-layout`:

| Layout mode | App width | Behavior |
|---|---|---|
| `expanded` | ≥ 900 px | Normal sidebar; user controls open state and width (capped at 38% of the window) |
| `rail` | 680–900 px | Icon-only strip (68 px): no labels, no inline task list, tooltips on hover |
| `overlay` | < 680 px | Collapses out of the layout; opening floats it over a scrim, and content keeps the full width |

Thresholds carry ±24 px hysteresis so dragging the window edge doesn't flicker between modes. Auto-collapsing is layered *on top of* the persisted `sidebar.open` preference — `manualOpen` is what gets saved, `overlayOpen` is transient — so shrinking the window never rewrites what the user chose.

### Rust ↔ Frontend bridge (`src-tauri/src/main.rs`)

The Rust shell builds the native macOS menu and emits Tauri events to the frontend:
- `"navigate"` → caught by `useMenuNavigation` hook, calls `navigate()`
- `"create-task"` → caught by `useCreateTaskAction` hook, opens task creator popup
- `"menu-zoom"` → caught by `useAppZoom` hook, adjusts CSS zoom level

### Key domain concepts

- **Blocks** — named time ranges (e.g., "Morning", "Deep Work") stored as `BlockConfig[]` in settings. Tasks have an optional `block` field. The home screen shows tasks scoped to the current active block.
- **Categories** — `CategoryConfig[]` in settings; tasks have an optional `category` string matching a config name.
- **ICS import** — tasks with `kind: "ics"` are imported calendar events; they carry an `icsUid` for dedup and are non-draggable.
- **Recurrence** — tasks carry a `TaskRecurrence` object; `advanceRecurrenceDate` in `src/features/tasks/lib/taskDates.ts` handles the next-date logic.

### Utility conventions

- A feature's `lib/` holds its non-UI helpers (date math, sorting, filtering)
- `src/types/index.ts` — all shared TypeScript types; import via `@/types`
- `src/ui/` — low-level presentational primitives (e.g., `BottomSheet`, `Button`)
- `tailwind-merge` (`twMerge`) is the standard for conditional class merging

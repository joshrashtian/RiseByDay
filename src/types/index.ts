// ---------------------------------------------------------------------------
// RiseByDay – shared type definitions
// Copy this file into any project that needs access to the RiseByDay domain
// model. Every declaration is a pure TypeScript type (no runtime, no React).
// ---------------------------------------------------------------------------

// ── Tasks ─────────────────────────────────────────────────────────────────

export type TaskPriority = "low" | "medium" | "high";
export type TaskKind =
  "task" | "event" | "reminder" | "habit" | "class" | "ics" | "canvas-ics";

export type RecurrenceFrequency = "daily" | "weekly" | "monthly";
export type RecurrenceWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type TaskRecurrence = {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays?: RecurrenceWeekday[];
  untilDate?: Date;
};

/** Set on `canvas-ics` tasks by the Canvas feed import; refreshed on every sync. */
export type CanvasTaskMetadata = {
  /** Course name from the trailing `[...]` of the event title. */
  course?: string;
  /** Canvas course id from the event URL (`/courses/<id>/…`). Stable across
   * terms, unlike the name — the future `course_id` column backfills from it. */
  courseId?: string;
  /** Link to the assignment in Canvas; always https. */
  assignmentUrl?: string;
};

/** Which `.ics` file an imported event came from, so one can be removed alone. */
export type IcsTaskSource = {
  file: string;
  /** The calendar's own name inside the file. */
  calendar?: string;
};

export type TaskMetadata = {
  class?: {
    location?: string;
    grade?: string;
  };
  canvas?: CanvasTaskMetadata;
  ics?: IcsTaskSource;
};

export type Task = {
  id: string;
  kind: TaskKind;
  title: string;
  done: boolean;
  createdAt: Date;
  updatedAt: Date;
  dueDate?: Date;
  endDate?: Date;
  priority?: TaskPriority;
  block?: string;
  category?: string;
  description?: string;
  tags?: string[];
  notes?: string;
  metadata?: TaskMetadata;
  classLocation?: string;
  classGrade?: string;
  critical?: boolean;
  recurrence?: TaskRecurrence;
  lastCompletedAt?: Date;
  recurringSourceId?: string;
  /** Stable UID from an imported `.ics` event — used for dedup on re-import. */
  icsUid?: string;
  /**
   * Set on subtasks: the id of the task this one is nested under. The pointer
   * lives on the child (not as a list on the parent) so attaching a subtask is
   * a write to one row, matching `tasks.parent_id` column-for-column.
   */
  parentId?: string;
  /** The project this task lives in (`tasks.project_id`). Subtasks carry
   * their parent's project so project members can see them too. */
  projectId?: string;
  /** Who created it (`tasks.user_id`). Set on tasks that came from the
   * server; absent on tasks created here and not pulled back yet, which are
   * always this user's. Anyone else's id means a collaborator's task in a
   * shared project. */
  createdBy?: string;
};

export type ImportIcsTaskPayload = {
  title: string;
  dueDate: Date;
  endDate?: Date;
  category?: string;
  classLocation?: string;
  description?: string;
  icsUid: string;
};

export type ImportCanvasTaskPayload = {
  icsUid: string;
  title: string;
  dueDate: Date;
  endDate?: Date;
  description?: string;
  canvas: CanvasTaskMetadata;
};

/** What a Google import actually asked for; nothing outside it is removed. */
export type GoogleFetchScope = {
  calendarIds: string[];
  timeMin: Date;
  timeMax: Date;
};

export type CanvasImportResult = {
  added: number;
  updated: number;
  removed: number;
};

export type AddTaskPayload = {
  kind?: TaskKind;
  title: string;
  dueDate?: Date;
  endDate?: Date;
  priority?: TaskPriority;
  critical?: boolean;
  block?: string;
  context?: string;
  category?: string;
  description?: string;
  notes?: string;
  metadata?: TaskMetadata;
  classLocation?: string;
  classGrade?: string;
  tags?: string[];
  recurrence?: TaskRecurrence;
  projectId?: string;
};

export type UpdateTaskPayload = {
  kind?: TaskKind;
  title: string;
  dueDate?: Date;
  endDate?: Date;
  priority?: TaskPriority;
  critical?: boolean;
  block?: string;
  category?: string;
  description?: string;
  notes?: string;
  metadata?: TaskMetadata;
  classLocation?: string;
  classGrade?: string;
  tags?: string[];
  recurrence?: TaskRecurrence;
};

// ── Projects ──────────────────────────────────────────────────────────────

/**
 * A goal with an end, grouping the tasks that get you there. Unlike a
 * category (an ongoing area like "School"), a project shows progress and can
 * be finished. Mirrors `public.projects`; `color` and `archived` live in its
 * `settings` jsonb.
 */
/** Your access to a shared project. Mirrors `public.project_role`. */
export type ProjectRole = "owner" | "editor" | "viewer";

export type Project = {
  id: string;
  name: string;
  color?: string;
  /** Icon id from CATEGORY_ICON_OPTIONS. */
  icon?: string;
  /** Cover image as a JPEG data URL, already cropped to the banner's 5:2. */
  headerImage?: string;
  deadline?: Date;
  /** Finished or shelved: hidden from the sidebar, kept on the overview. */
  archived?: boolean;
  /** Set on course projects: the Canvas course id its assignments carry in
   * `metadata.canvas.courseId`. Created by the Canvas sync when course
   * projects are turned on. */
  courseId?: string;
  /** This user's role, from `project_members`. Absent on projects that have
   * never synced, which are always the user's own (treat as owner). */
  role?: ProjectRole;
  createdAt: Date;
  updatedAt: Date;
};

// ── Blocks ────────────────────────────────────────────────────────────────

export type BlockConfig = {
  name: string;
  startMinutes: number;
  endMinutes: number;
  /** Hex color (e.g. "#ee6c2b") used for the dial arc, legend, and row accent. */
  color?: string;
  /** Icon id from CATEGORY_ICON_OPTIONS. */
  icon?: string;
};

// ── Categories ────────────────────────────────────────────────────────────

export type CategoryConfig = {
  name: string;
  color: string;
  icon?: string;
};

// ── Calendar ──────────────────────────────────────────────────────────────

export type CalendarTaskRow = {
  task: Task;
  displayDueDate: Date;
  rowKey: string;
};

// ── Toolkit ───────────────────────────────────────────────────────────────

export type ToolkitPanel = {
  id: string;
  label: string;
  description: string;
  route: string;
};

// ── Weather ───────────────────────────────────────────────────────────────

export type ManualWeatherCoords = { lat: number; lon: number };

export type WeatherState =
  | { status: "loading" }
  | { status: "ok"; tempF: number; code: number }
  | { status: "error" };

// ── Calendar integrations ─────────────────────────────────────────────────

export type CalendarProvider = "google";

export type ConnectedCalendar = {
  id: string;
  provider: CalendarProvider;
  name: string;
  color?: string;
  enabled: boolean;
};

export type GoogleTokens = {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
  scope: string;
};

// ── Home ─────────────────────────────────────────────────────────────────

export type DayFocusMode = "current-block" | "all-day";

export type AudioPrefs = {
  soundEnabled: boolean;
  volume: number;
  /** Sound for checking off a task. */
  taskClickSoundId: string;
  /** Sound for un-checking a completed task. */
  taskUncheckSoundId: string;
  /** Sound for creating a task. */
  taskCreateSoundId: string;
};

export type CustomSound = {
  id: string;
  name: string;
  /**
   * Playable URL. For folder-backed sounds this is a runtime blob URL and is
   * not persisted; it's empty until the sounds folder has been read.
   */
  dataUrl: string;
  mimeType: string;
  /** Set when the sound lives in the sounds folder (desktop app). */
  fileName?: string;
};

// ── Spotify ───────────────────────────────────────────────────────────────

/**
 * One finished listen. `playedAt` is Spotify's own `played_at` timestamp and is
 * the dedupe key for the local history log — Spotify has no API for querying
 * history by date, so the log is accumulated by polling rather than fetched.
 */
export type SpotifyPlay = {
  playedAt: string;
  trackId: string;
  title: string;
  artists: string;
  album: string;
  albumArtUrl?: string;
  durationMs: number;
  trackUrl?: string;
};

export type SpotifyNowPlaying = {
  trackId: string;
  title: string;
  artists: string;
  album: string;
  albumArtUrl?: string;
  durationMs: number;
  progressMs: number;
  isPlaying: boolean;
  trackUrl?: string;

};

export type SpotifyAccount = {
  id: string;
  displayName?: string;
};

export type SpotifyTokens = {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
  scope: string;
};

// ── Color themes ────────────────────────────────────────────────────────────
// The shape of a theme JSON file (see `src/features/themes/presets/`). Values must be hex,
// rgb()/rgba() or hsl()/hsla() so the same file can drive a React Native
// client — no CSS variables, gradients or url().

export type ColorThemeToken =
  | "canvas" | "surface" | "raised" | "sunken"
  | "ink" | "muted" | "faint"
  | "line" | "line-strong"
  | "accent" | "accent-hover" | "accent-soft" | "accent-ink"
  | "secondary" | "secondary-soft"
  | "danger" | "danger-soft" | "success" | "success-soft" | "warn" | "warn-soft"
  | "overlay";

/** Per-surface overrides. Each defaults to a base token in App.css. */
export type ColorThemeComponentToken =
  | "sidebar-bg" | "sidebar-ink" | "sidebar-ink-active"
  | "sidebar-item-hover" | "sidebar-item-active" | "sidebar-line"
  | "input-bg" | "input-line" | "input-focus"
  | "card-bg" | "card-line"
  | "popover-bg";

export type ColorThemeAppearance = "light" | "dark" | "both";

export type ColorThemeFile = {
  schemaVersion: 1;
  id: string;
  name: string;
  author?: string;
  version?: string;
  description?: string;
  appearance: ColorThemeAppearance;
  /** Theme id that supplies any token this file leaves out. */
  extends?: string;
  colors: {
    light?: Partial<Record<ColorThemeToken, string>>;
    dark?: Partial<Record<ColorThemeToken, string>>;
  };
  components?: {
    light?: Partial<Record<ColorThemeComponentToken, string>>;
    dark?: Partial<Record<ColorThemeComponentToken, string>>;
  };
  categoryPalette?: string[];
};

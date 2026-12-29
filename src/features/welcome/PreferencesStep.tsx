import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import {
  MOTION_LEVELS,
  useSettingsStore,
  type MotionLevel,
} from "@/features/settings/settingsStore";
import type { ThemePreference } from "@/features/themes/appTheme";
import { BUILT_IN_COLOR_THEMES, resolveColorTheme } from "@/features/themes/colorThemes";
import { markMotionChosenInWelcome } from "@/features/welcome/welcome";
import { ThemePreview } from "@/features/settings/components/ColorThemePicker";

/**
 * Welcome-flow preferences. Every control writes straight to settingsStore,
 * so changes preview live here and reach the (hidden) main window through
 * the store's storage-event rehydrate.
 */
const THEMES: { id: ThemePreference; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

const MOTION_LABELS: Record<MotionLevel, string> = {
  none: "None",
  minimal: "Minimal",
  full: "Animated",
};

export function PreferencesStep() {
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const colorTheme = useSettingsStore((s) => s.colorTheme);
  const setColorTheme = useSettingsStore((s) => s.setColorTheme);
  const motionLevel = useSettingsStore((s) => s.motionLevel);
  const setMotionLevel = useSettingsStore((s) => s.setMotionLevel);
  const soundEnabled = useSettingsStore((s) => s.audioPrefs.soundEnabled);
  const setAudioPrefs = useSettingsStore((s) => s.setAudioPrefs);

  // Which half of each theme preview to show: the appearance just picked.
  const previewMode =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  return (
    <div className="flex flex-col gap-5">
      <Row label="Appearance">
        <Segmented
          options={THEMES.map((t) => ({ id: t.id, label: t.label }))}
          value={theme}
          onChange={setTheme}
        />
      </Row>

      <Row label="Color theme">
        <div className="flex flex-wrap gap-2">
          {BUILT_IN_COLOR_THEMES.map((t) => {
            const selected = colorTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setColorTheme(t.id)}
                aria-pressed={selected}
                title={t.name}
                className={twMerge(
                  "flex flex-col items-center gap-1 rounded-lg p-1 transition-all",
                  selected ? "bg-accent-soft" : "opacity-70 hover:opacity-100",
                )}
              >
                <ThemePreview
                  theme={resolveColorTheme(t.id, [])}
                  mode={previewMode}
                />
                <span className="text-[11px] font-semibold">{t.name}</span>
              </button>
            );
          })}
        </div>
      </Row>

      <Row label="Animations">
        <Segmented
          options={MOTION_LEVELS.map((level) => ({
            id: level,
            label: MOTION_LABELS[level],
          }))}
          value={motionLevel}
          onChange={(level) => {
            markMotionChosenInWelcome();
            setMotionLevel(level);
          }}
        />
      </Row>

      <Row label="Sounds">
        <Segmented
          options={[
            { id: "on", label: "On" },
            { id: "off", label: "Off" },
          ]}
          value={soundEnabled ? "on" : "off"}
          onChange={(v) =>
            setAudioPrefs((prev) => ({ ...prev, soundEnabled: v === "on" }))
          }
        />
      </Row>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </span>
      {children}
    </div>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex rounded-lg bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={twMerge(
            "flex-1 rounded-md px-3 py-1.5 text-sm transition-colors",
            value === o.id ? "bg-accent-soft font-semibold" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

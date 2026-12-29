import { useId } from "react";
import { IoFlashOutline } from "react-icons/io5";
import Container from "@/features/settings/components/Container";
import SettingsHeader from "@/features/settings/components/Header";
import { useSettingsStore, type FeatureToggles } from "@/features/settings/settingsStore";

type FeatureRow = {
  key: keyof FeatureToggles;
  title: string;
  description: string;
};

const FEATURE_ROWS: FeatureRow[] = [
  {
    key: "homeScreen",
    title: "Home screen",
    description:
      "The clock and current-block view. Turning this off hides it from the sidebar and opens Tasks instead. Your home style settings are kept.",
  },
  {
    key: "quickTaskShortcut",
    title: "Quick task from anywhere",
    description:
      "Press ⌥R in any app to open the quick-task bar. Turn this off to free up the shortcut.",
  },
  {
    key: "weather",
    title: "Weather",
    description:
      "Current temperature next to the date on Home. Turning this off also stops the location lookup and forecast request.",
  },
];

function FeatureToggleRow({ row }: { row: FeatureRow }) {
  const labelId = useId();
  const enabled = useSettingsStore((s) => s.features[row.key]);
  const setFeatures = useSettingsStore((s) => s.setFeatures);

  return (
    <div className="flex items-start justify-between gap-4 px-4 py-4">
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-medium text-ink">
          {row.title}
        </p>
        <p className="mt-0.5 text-xs text-muted">{row.description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby={labelId}
        onClick={() => setFeatures({ [row.key]: !enabled })}
        className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
          enabled ? "bg-accent" : "bg-line-strong"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            enabled ? "translate-x-4.5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

export function FeaturesSection() {
  return (
    <div className="space-y-5">
      <SettingsHeader>
        <div>
          <SettingsHeader.Title>Features</SettingsHeader.Title>
          <SettingsHeader.Subtitle>
            Turn parts of RiseByDay on or off to fit how you work.
          </SettingsHeader.Subtitle>
        </div>
      </SettingsHeader>

      <Container>
        <Container.Header icon={<IoFlashOutline />} heading="App features" />
        <Container.Body className="divide-y divide-line/30 p-0">
          {FEATURE_ROWS.map((row) => (
            <FeatureToggleRow key={row.key} row={row} />
          ))}
        </Container.Body>
      </Container>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import ReactCodeMirror, { EditorView } from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { IoFolderOpenOutline, IoLockClosedOutline } from "react-icons/io5";
import { isTauri } from "@/lib/tauriEnv";
import { useIntegrationsConfigStore } from "@/features/integrations/integrationsConfigStore";
import Container from "@/features/settings/components/Container";

/** Same flush chrome as the task JSON popup. */
const editorChrome = EditorView.theme({
  "&": { fontSize: "12.5px", backgroundColor: "transparent" },
  ".cm-scroller": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  ".cm-gutters": { backgroundColor: "transparent", border: "none" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
});

function parseError(text: string): string | null {
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return "The top level must be a JSON object ({ … }).";
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid JSON";
  }
}

/** Raw editor for integrations.json, for keys that have no form field yet or
 * for pasting a whole config from another machine. */
export function IntegrationsConfigEditor() {
  const text = useIntegrationsConfigStore((s) => s.text);
  const path = useIntegrationsConfigStore((s) => s.path);
  const fileError = useIntegrationsConfigStore((s) => s.parseError);
  const saveText = useIntegrationsConfigStore((s) => s.saveText);
  const revealFile = useIntegrationsConfigStore((s) => s.revealFile);

  const [draft, setDraft] = useState(text);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Follow the file (it reloads on focus) until the user starts editing.
  useEffect(() => {
    if (!dirty) setDraft(text);
  }, [text, dirty]);

  const draftError = useMemo(() => parseError(draft), [draft]);
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  const save = async () => {
    setSaveError(null);
    try {
      await saveText(draft);
      setDirty(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1600);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save.");
    }
  };

  const revert = () => {
    setDraft(text);
    setDirty(false);
    setSaveError(null);
  };

  return (
    <Container>
      <Container.Header icon={<IoLockClosedOutline />} heading="Local keys" />
      <Container.Body className="space-y-3 px-4 py-4">
        <p className="text-sm text-muted">
          API keys and client IDs live in <code className="font-mono">integrations.json</code>{" "}
          on this computer. They're never synced or uploaded, and nothing is
          built into the app: every person uses their own.
        </p>
        {path ? (
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-sunken px-3 py-2 font-mono text-xs text-muted">
              {path}
            </code>
            {isTauri() ? (
              <button
                type="button"
                onClick={() => void revealFile()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
              >
                <IoFolderOpenOutline className="h-3.5 w-3.5" aria-hidden />
                Show in Finder
              </button>
            ) : null}
          </div>
        ) : null}
        {fileError && !dirty ? (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            The file on disk isn't valid JSON ({fileError}). Integrations keep
            using the last good version until it's fixed.
          </p>
        ) : null}
        <div
          className={`overflow-hidden rounded-xl border bg-surface transition-colors ${
            draftError ? "border-red-400/60" : "border-line"
          }`}
        >
          <ReactCodeMirror
            value={draft}
            onChange={(value) => {
              setDraft(value);
              setDirty(true);
            }}
            height="14rem"
            theme={isDark ? "dark" : "light"}
            extensions={[json(), editorChrome]}
            basicSetup={{ foldGutter: false, highlightActiveLine: false }}
          />
        </div>
        <p
          className={`text-xs ${
            draftError || saveError ? "text-red-600 dark:text-red-300" : "text-muted"
          }`}
        >
          {saveError ?? (draftError ? `Invalid JSON: ${draftError}` : "Valid JSON")}
        </p>
      </Container.Body>
      <Container.Footer>
        <button
          type="button"
          onClick={revert}
          disabled={!dirty}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink disabled:opacity-40"
        >
          Revert
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || Boolean(draftError)}
          className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-surface transition-opacity disabled:opacity-40"
        >
          {saved ? "Saved!" : "Save"}
        </button>
      </Container.Footer>
    </Container>
  );
}

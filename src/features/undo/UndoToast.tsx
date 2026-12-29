import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IoArrowUndo, IoClose } from "react-icons/io5";
import { undo, useUndoStore } from "@/features/undo/undoStore";

const VISIBLE_MS = 5000;

/** Short status line for undo: "Deleted “HW 5” · Undo", "Undid …". */
export function UndoToast() {
  const notice = useUndoStore((s) => s.notice);
  const dismiss = useUndoStore((s) => s.dismissNotice);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismiss, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);

  const isMac =
    typeof navigator !== "undefined" && /mac/i.test(navigator.platform);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-24 z-80 flex justify-center px-4"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {notice ? (
          <motion.div
            key={notice.id}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-full border border-line bg-surface/95 py-2 pl-4 pr-2 text-sm text-ink shadow-lg backdrop-blur"
          >
            <span className="min-w-0 truncate">{notice.message}</span>
            {notice.canUndo ? (
              <button
                type="button"
                onClick={() => undo()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-accent-soft hover:text-accent"
              >
                <IoArrowUndo className="h-3.5 w-3.5" aria-hidden />
                Undo
                <kbd className="font-sans text-[10px] font-medium text-faint">
                  {isMac ? "⌘Z" : "Ctrl+Z"}
                </kbd>
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-faint transition-colors hover:bg-sunken hover:text-ink"
            >
              <IoClose className="h-3.5 w-3.5" aria-hidden />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

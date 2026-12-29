import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

export type PopupApi = {
  open: (content: ReactNode) => void;
  close: () => void;
  isOpen: boolean;
  /** Full-screen mode for the current popup. Resets to false on every open/close. */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
};

const PopupContext = createContext<PopupApi | null>(null);

/** Dialog element ref for anchoring overlays (select menus, etc.) inside popups. */
export const PopupDialogRefContext =
  createContext<RefObject<HTMLDivElement | null> | null>(null);

export function usePopupDialogRef(): RefObject<HTMLDivElement | null> | null {
  return useContext(PopupDialogRefContext);
}

export function usePopup(): PopupApi {
  const ctx = useContext(PopupContext);
  if (!ctx) {
    throw new Error("usePopup must be used within PopupProvider");
  }
  return ctx;
}

export function usePopupOptional(): PopupApi | null {
  return useContext(PopupContext);
}

export default function PopupProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<ReactNode>(null);
  const [expanded, setExpanded] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setContent(null);
    setExpanded(false);
  }, []);
  const open = useCallback((node: ReactNode) => {
    setContent(node);
    setExpanded(false);
  }, []);

  const api = useMemo(
    () => ({
      open,
      close,
      isOpen: content !== null,
      expanded,
      setExpanded,
    }),
    [open, close, content, expanded],
  );

  useEffect(() => {
    if (!content) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [content, close]);

  useEffect(() => {
    if (!content) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [content]);

  const portal =
    typeof document !== "undefined" &&
    createPortal(
      <AnimatePresence>
        {content ? (
          <motion.div
            key="popup-root"
            role="presentation"
            className={`fixed inset-0 z-70 flex justify-center ${
              expanded
                ? "items-stretch p-3 pt-10 sm:p-4 sm:pt-10"
                : "items-end sm:items-center sm:p-6"
            }`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.button
              type="button"
              aria-label="Close"
              className="absolute inset-0 bg-overlay backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            />
            <PopupDialogRefContext.Provider value={dialogRef}>
              <motion.div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                layout
                drag={!expanded}
                dragMomentum={false}
                data-popup-dialog
                data-expanded={expanded || undefined}
                className={`relative z-10 flex w-full flex-col ${
                  expanded
                    ? "h-full max-w-none rounded-3xl"
                    : "max-h-[min(90dvh,calc(100dvh-2rem))] max-w-lg rounded-t-3xl sm:rounded-3xl"
                } overflow-hidden border border-line/70 bg-surface/95 shadow-[0_-8px_48px_rgba(15,15,15,0.18)] ring-1 ring-line/5 backdrop-blur-xl dark:shadow-[0_-12px_56px_rgba(0,0,0,0.55)] sm:shadow-[0_24px_64px_rgba(15,15,15,0.2)]`}
                initial={{ opacity: 0 }}
                // Snap back from any drag offset when going full screen.
                animate={expanded ? { opacity: 1, x: 0, y: 0 } : { opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, layout: { duration: 0.25, ease: [0.32, 0.72, 0, 1] } }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
                  {content}
                </div>
              </motion.div>
            </PopupDialogRefContext.Provider>
          </motion.div>
        ) : null}
      </AnimatePresence>,
      document.body,
    );

  return (
    <PopupContext.Provider value={api}>
      {children}
      {portal}
    </PopupContext.Provider>
  );
}

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { twMerge } from "tailwind-merge";
import { SignInForm } from "@/features/auth/SignInForm";
import { useAuthStore } from "@/features/auth/authStore";
import {
  finishWelcome,
  getStorageMode,
  setStorageMode,
  type StorageMode,
} from "@/features/welcome/welcome";
import { IoArrowForwardOutline } from "react-icons/io5";
import { useAppTheme } from "@/features/themes/useAppTheme";
import { PreferencesStep } from "./PreferencesStep";


type Step = "intro" | "mode" | "sign-in" | "preferences";

export default function WelcomeScreen() {
  // The main App (which normally applies theme + color theme) isn't mounted
  // in this window, so apply them here for the preferences step's live preview.
  useAppTheme();
  const [step, setStep] = useState<Step>("intro");
  const [mode, setMode] = useState<StorageMode>(getStorageMode() ?? "cloud");
  const signedIn = useAuthStore((s) => s.status === "signedIn");

  const confirmMode = () => {
    setStorageMode(mode);
    if (mode === "cloud" && !signedIn) setStep("sign-in");
    else setStep("preferences");
  };
  // Back from preferences skips sign-in if it's already done.
  const backFromPreferences = () =>
    setStep(mode === "cloud" && !signedIn ? "sign-in" : "mode");

  return (
    <div className="flex h-full w-full flex-col bg-sunken/60">

      <div data-tauri-drag-region className="h-8 shrink-0" />

      {/* Scrolls when a step is taller than the window; m-auto keeps short steps centered. */}
      <div className="relative flex min-h-0 flex-1 overflow-y-auto px-10 pb-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="m-auto w-full max-w-md"
          >
            {step === "intro" && (
              <div className="flex flex-col transition-all items-center gap-6 text-center">
                <h1 className="text-3xl font-display"> RiseByDay</h1>
                <p className="opacity-70">Plan your day in blocks.</p>
                <button
                  className="rounded-2xl w-fit group bg-surface  duration-500 font-light flex flex-row items-center transition-all gap-4 px-4 py-2 "
                  onClick={() => setStep("mode")}
                >
                  Let's Setup <IoArrowForwardOutline className="group-hover:-rotate-405 ease-in-out rotate-0 transition-all duration-300" />
                </button>
              </div>
            )}

            {step === "mode" && (
              <div className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">First, would you like to use the online features?</h2>
                <p className="font-mono text-sm">Sync, Friends, Online Integrations</p>
                <ModeOption
                  selected={mode === "cloud"}
                  onSelect={() => setMode("cloud")}
                  title="Sync with an account"
                  description="Your tasks follow you across devices."
                />
                <ModeOption
                  selected={mode === "local"}
                  onSelect={() => setMode("local")}
                  title="For Here, Please"
                  description="No account. You can turn on sync later."
                />
                <div className="flex justify-between pt-2">
                  <button className="opacity-60" onClick={() => setStep("intro")}>
                    Back
                  </button>
                  <button
                    className="rounded-lg bg-surface px-4 py-2 border border-line"
                    onClick={confirmMode}
                  >
                    Continue
                  </button>
                </div>
              </div>
            )}

            {step === "sign-in" && (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl ">
                  <SignInForm onSuccess={() => setStep("preferences")} />
                </div>
                <button className="self-start opacity-60" onClick={() => setStep("mode")}>
                  Back
                </button>
              </div>
            )}

            {step === "preferences" && (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Make it yours</h2>
                  <p className="text-sm opacity-70">You can change any of this later in Settings.</p>
                </div>
                <PreferencesStep />
                <div className="flex justify-between pt-2">
                  <button className="opacity-60" onClick={backFromPreferences}>
                    Back
                  </button>
                  <button
                    className="rounded-lg bg-surface px-4 py-2 border border-line"
                    onClick={() => void finishWelcome()}
                  >
                    Finish
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ModeOption({
  selected,
  onSelect,
  title,
  description,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      onClick={onSelect}
      className={twMerge(
        "rounded-xl border border-line bg-surface p-4 text-left transition-opacity",
        selected ? "opacity-100 ring-2 ring-current" : "opacity-60",
      )}
    >
      <div className="font-medium">{title}</div>
      <div className="text-sm opacity-70">{description}</div>
    </button>
  );
}

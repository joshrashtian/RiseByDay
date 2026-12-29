import { useLayoutEffect, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { useSettingsStore } from "@/features/settings/settingsStore";
import { hasChosenMotionInWelcome, isWelcomeWindow } from "@/features/welcome/welcome";

/**
 * Applies the Appearance → Animations setting.
 *
 * - full:    everything animates, unless macOS Reduce Motion is on.
 * - minimal: Framer Motion keeps fades but drops transform/layout movement.
 * - none:    Framer Motion jumps straight to the end state, and plain CSS
 *            transitions/keyframes are cut by the `data-motion` rule in App.css.
 */
export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const savedMotionLevel = useSettingsStore((s) => s.motionLevel);
  // The welcome window runs before setup, so it ignores the in-app setting
  // (only macOS Reduce Motion applies, via reducedMotion="user" below) until
  // the user picks a level in its preferences step.
  const motionLevel =
    isWelcomeWindow && !hasChosenMotionInWelcome() ? "full" : savedMotionLevel;

  useLayoutEffect(() => {
    document.documentElement.dataset.motion = motionLevel;
  }, [motionLevel]);

  return (
    <MotionConfig
      reducedMotion={motionLevel === "full" ? "user" : "always"}
      skipAnimations={motionLevel === "none"}
    >
      {children}
    </MotionConfig>
  );
}

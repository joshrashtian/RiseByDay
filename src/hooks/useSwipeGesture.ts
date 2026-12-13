import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

type SwipeDirection = "left" | "right";

type SwipeGestureOptions = {
  direction: SwipeDirection;
  /** Horizontal travel, in px, before the swipe fires. */
  threshold: number;
  onSwipe: () => void;
  /** Fires on a press-and-release that barely moved. */
  onTap?: () => void;
  disabled?: boolean;
  /** Skip presses that land on buttons, links and fields. Default true. */
  ignoreInteractive?: boolean;
};

// Swipes that start on these are left alone: the element owns the gesture.
const IGNORED_TARGETS =
  'button, a, input, textarea, select, [contenteditable="true"], [draggable="true"], [role="slider"], [data-no-swipe]';

// Movement under this is still treated as a click, and doesn't decide an axis.
const SLOP = 8;

/**
 * A horizontal swipe that only counts while the primary button is held.
 *
 * The gesture is cancelled the moment the button is released anywhere in the
 * window (not just over the element), when the pointer goes mostly vertical,
 * or when a move arrives with no button pressed — so a hover after a missed
 * pointerup can never trigger it.
 */
export function useSwipeGesture({
  direction,
  threshold,
  onSwipe,
  onTap,
  disabled = false,
  ignoreInteractive = true,
}: SwipeGestureOptions) {
  const startRef = useRef<{ x: number; y: number; id: number } | null>(null);

  const reset = useCallback(() => {
    startRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener("pointerup", reset);
    window.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("pointerup", reset);
      window.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
    };
  }, [reset]);

  useEffect(() => {
    if (disabled) reset();
  }, [disabled, reset]);

  const travel = (event: ReactPointerEvent) => {
    const start = startRef.current;
    if (!start) return null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    return { along: direction === "right" ? dx : -dx, dx, dy };
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (disabled || event.button !== 0) return;
    if (
      ignoreInteractive &&
      event.target instanceof Element &&
      event.target.closest(IGNORED_TARGETS)
    )
      return;
    startRef.current = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
    };
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const start = startRef.current;
    if (!start || event.pointerId !== start.id) return;
    if ((event.buttons & 1) === 0) return reset();
    const t = travel(event);
    if (!t) return;
    // Mostly vertical: a scroll or a reorder, not a swipe.
    if (Math.abs(t.dy) > SLOP && Math.abs(t.dy) > Math.abs(t.dx)) {
      return reset();
    }
    if (t.along >= threshold) {
      reset();
      onSwipe();
    }
  };

  const onPointerUp = (event: ReactPointerEvent) => {
    const t = travel(event);
    reset();
    if (!t) return;
    if (Math.abs(t.dx) < SLOP && Math.abs(t.dy) < SLOP) onTap?.();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: reset,
  };
}

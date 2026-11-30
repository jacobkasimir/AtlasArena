// Motion helpers for the desktop UI. Every animation respects the OS setting and Settings → Reduce motion.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { prefersReducedMotion, usePrefs } from "../prefs";

function subscribeMotionQuery(listener: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener?.("change", listener);
  return () => media.removeEventListener?.("change", listener);
}

function osReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/** True when the player (Settings) or the operating system asked for less motion. Re-renders on change. */
export function useReducedMotion(): boolean {
  const prefs = usePrefs();
  const os = useSyncExternalStore(subscribeMotionQuery, osReducedMotion, () => false);
  return prefs.reduceMotion || os;
}

/**
 * Counts from `from` to `value` once (ease-out). Returns the final value immediately under reduced motion,
 * so screen readers and reduced-motion players never see intermediate numbers.
 */
export function useCountUp(value: number, { from = 0, durationMs = 900, delayMs = 0 }: { from?: number; durationMs?: number; delayMs?: number } = {}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(() => (reduced || prefersReducedMotion() ? value : from));
  const frame = useRef(0);
  useEffect(() => {
    if (reduced || durationMs <= 0 || typeof window.requestAnimationFrame !== "function") {
      setShown(value);
      return;
    }
    let start = 0;
    const step = (time: number) => {
      if (!start) start = time + delayMs;
      const t = Math.min(1, Math.max(0, (time - start) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(from + (value - from) * eased);
      if (t < 1) frame.current = window.requestAnimationFrame(step);
    };
    frame.current = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame.current);
  }, [value, from, durationMs, delayMs, reduced]);
  return shown;
}

// Countdown bar for timed rounds. The server owns the deadline: pass msLeft computed from it.
// Respects Settings → Timer display "calm" (numbers only near the end) and gives one haptic tick at the warning.
import { useEffect, useRef } from "react";
import { Icon } from "../icons";
import { CALM_QUESTION_MS, haptic, showCountdown, usePrefs } from "../prefs";
import { formatDuration, percentOf } from "./game-meta";

export type TimerBarProps = {
  msLeft: number;
  totalMs: number;
  /** Warning state (colour + icon + text) from this many ms left. Default 10 s. */
  warnAtMs?: number;
  /** In calm mode the countdown only appears in the last `calmFromMs`. Default CALM_QUESTION_MS (10 s). */
  calmFromMs?: number;
  /** false = always show the countdown, ignoring the calm preference. Default true. */
  calm?: boolean;
  label?: string;
  /** Haptic tick when the warning starts. Default true. */
  feedback?: boolean;
};

export function TimerBar({
  msLeft,
  totalMs,
  warnAtMs = 10_000,
  calmFromMs = CALM_QUESTION_MS,
  calm = true,
  label = "Time left",
  feedback = true,
}: TimerBarProps) {
  const prefs = usePrefs();
  const left = Math.max(0, msLeft);
  const warn = left <= warnAtMs;
  const visible = !calm || showCountdown(prefs, left, calmFromMs);
  const warned = useRef(warn);
  useEffect(() => {
    if (feedback && warn && !warned.current && left > 0) haptic("tap");
    warned.current = warn;
  }, [warn, left, feedback]);

  if (!visible)
    return (
      <div className="ui-timer is-calm" role="timer" aria-label={`${label}: timed round`}>
        <Icon name="timer" size={16} />
        <span>Timed</span>
      </div>
    );
  const seconds = Math.ceil(left / 1000);
  // Count down in whole seconds rounded up (5:00 until a full second has passed), like the "Ns" form below.
  const text = left >= 60_000 ? formatDuration(seconds * 1000) : `${seconds}s`;
  return (
    <div className="ui-timer" data-warn={warn || undefined} role="timer" aria-label={`${label}: ${seconds} seconds`}>
      <span className="ui-timer-text" aria-hidden="true">
        <Icon name={warn ? "warning" : "timer"} size={16} />
        <span className="ui-timer-label">{label}</span>
        <strong className="num">{text}</strong>
      </span>
      <span className="ui-timer-track" aria-hidden="true">
        <span className="ui-timer-fill" style={{ width: `${percentOf(left, Math.max(1, totalMs))}%` }} />
      </span>
    </div>
  );
}

// Flame + streak count. Pops whenever the streak grows past the threshold; text carries the value.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";

export type StreakBadgeProps = {
  streak: number;
  /** Hidden below this value. Default 3 (in-round streaks); use 1 for daily streaks. */
  min?: number;
  /** Visible text. Default "{n} in a row". */
  text?: (streak: number) => string;
  /** Best streak, read out to screen readers. */
  best?: number;
  className?: string;
};

export function StreakBadge({ streak, min = 3, text = (n) => `${n} in a row`, best, className = "" }: StreakBadgeProps) {
  const [pop, setPop] = useState(0);
  const last = useRef(streak);
  useEffect(() => {
    if (streak > last.current && streak >= min) setPop((value) => value + 1);
    last.current = streak;
  }, [streak, min]);
  if (streak < min) return null;
  return (
    <span key={pop} className={`streak-badge ui-streak ${pop ? "is-pop" : ""} ${className}`.replace(/\s+/g, " ").trim()} role="status" aria-live="polite">
      <Icon name="flame" size={15} /> <span className="num">{text(streak)}</span>
      {typeof best === "number" && <span className="sr-only">, best {best}</span>}
    </span>
  );
}

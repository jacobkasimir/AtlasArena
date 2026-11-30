// Level badge and XP bar. Level maths comes from src/progression.ts (levels get harder level by level),
// never from a hard-coded "500 XP per level" rule. XP itself always comes from the server (or demo engine).
import { useId, type CSSProperties } from "react";
import { Icon } from "../icons";
import { levelFor, levelProgress, xpForLevel } from "../progression";
import { useCountUp } from "./motion";
import { percentOf } from "./game-meta";

export { levelFor, levelProgress, xpForLevel };
export type LevelProgress = ReturnType<typeof levelProgress>;

/** Percentage of the current level that is done (0–100). */
export function levelPercent(progress: LevelProgress): number {
  return percentOf(progress.xpIntoLevel, progress.xpForLevel);
}

export type LevelBadgeProps = {
  /** Total XP from the server; the badge ring shows progress inside the current level. */
  xp: number;
  size?: "sm" | "md" | "lg";
  /** Visible "Level n" caption next to the badge. Default false (badge only). */
  showCaption?: boolean;
  className?: string;
};

export function LevelBadge({ xp, size = "md", showCaption = false, className = "" }: LevelBadgeProps) {
  const progress = levelProgress(xp);
  const percent = levelPercent(progress);
  return (
    <span className={`ui-level ui-level-${size} ${className}`.trim()}>
      <span
        className="ui-level-ring"
        style={{ "--ui-level-pct": `${percent}%` } as CSSProperties}
        role="img"
        aria-label={`Level ${progress.level}, ${progress.xpToNext.toLocaleString("en-US")} XP to level ${progress.level + 1}`}
      >
        <span className="ui-level-number num" aria-hidden="true">
          {progress.level}
        </span>
      </span>
      {showCaption && (
        <span className="ui-level-caption" aria-hidden="true">
          Level {progress.level}
        </span>
      )}
    </span>
  );
}

export type XpBarProps = {
  /** Total XP after this round, from the server. */
  xp: number;
  /** XP this round gave (server value). When given, the bar fills from the old to the new total. */
  gained?: number | null;
  /** Heading text above the bar. Default "XP earned" when `gained` is given, else "Level progress". */
  label?: string;
  className?: string;
};

export function XpBar({ xp, gained, label, className = "" }: XpBarProps) {
  const id = useId();
  const after = levelProgress(Math.max(0, xp));
  const hasGain = typeof gained === "number" && gained > 0;
  const before = levelProgress(Math.max(0, xp - (hasGain ? (gained as number) : 0)));
  const levelUp = hasGain && after.level > before.level;
  const endPercent = levelPercent(after);
  const startPercent = !hasGain || levelUp ? (hasGain ? 0 : endPercent) : levelPercent(before);
  const shown = useCountUp(endPercent, { from: startPercent, durationMs: 1100, delayMs: 250 });
  const heading = label ?? (typeof gained === "number" ? "XP earned" : "Level progress");
  return (
    <div className={`ui-xp ${className}`.trim()} data-level-up={levelUp || undefined}>
      <div className="ui-xp-line">
        <span id={id} className="ui-xp-heading">
          {heading}
          {typeof gained === "number" && <strong className="num"> +{gained.toLocaleString("en-US")} XP</strong>}
        </span>
        <span className="ui-xp-next num">
          Level {after.level} · {after.xpToNext.toLocaleString("en-US")} XP to level {after.level + 1}
        </span>
      </div>
      <div
        className="ui-xp-track"
        role="progressbar"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={after.xpForLevel}
        aria-valuenow={after.xpIntoLevel}
        aria-valuetext={`${after.xpIntoLevel.toLocaleString("en-US")} of ${after.xpForLevel.toLocaleString("en-US")} XP in level ${after.level}`}
      >
        <span className="ui-xp-fill" style={{ width: `${shown}%` }} />
      </div>
      {levelUp && (
        <p className="ui-level-up" role="status">
          <Icon name="sparkles" size={18} /> Level up! You reached level {after.level}.
        </p>
      )}
    </div>
  );
}

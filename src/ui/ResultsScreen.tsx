// Shared results screen: medal tier, count-up score, correct / incorrect / accuracy / time, personal-best
// comparison, practice badge, XP (only when the server returned it), review (mistakes first) and actions.
import { ReactNode, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Icon, IconTile, games } from "../icons";
import { cue } from "../sound";
import { formatDuration, gameLabels, GameKey, percentOf } from "./game-meta";
import { XpBar } from "./Level";
import { useCountUp } from "./motion";
import { StatGrid, StatTileProps } from "./Stat";

export type MedalTier = "gold" | "silver" | "bronze" | "none";

/** Medal from accuracy: gold ≥ 90 %, silver ≥ 70 %, bronze ≥ 50 %, otherwise none (same as the phone app). */
export function medalTier(correct: number, total: number): MedalTier {
  if (!(total > 0)) return "none";
  const ratio = correct / total;
  if (ratio >= 0.9) return "gold";
  if (ratio >= 0.7) return "silver";
  if (ratio >= 0.5) return "bronze";
  return "none";
}
const tierNames: Record<MedalTier, string> = { gold: "Gold", silver: "Silver", bronze: "Bronze", none: "No medal yet" };

export type ResultsScreenProps = {
  game: GameKey;
  /** h1 text. Default "<Game> results". */
  title?: string;
  /** One short line under the title, e.g. "Great round!". */
  headline?: ReactNode;
  score: number;
  scoreLabel?: string;
  correct: number;
  total: number;
  /** Default total − correct − skipped. */
  incorrect?: number;
  skipped?: number;
  /** Label of the incorrect tile. Default "Incorrect"; null hides the tile (games without wrong answers). */
  incorrectLabel?: string | null;
  /** Label of the skipped tile, e.g. "Missed" (Recall) or "Unsolved" (Elimination). Default "Skipped" (shown only when
   * skipped > 0); with a custom label the tile is always shown. */
  skippedLabel?: string;
  timeMs?: number | null;
  /** false = practice / random sample / unranked: shows the practice badge, never a best. */
  ranked: boolean;
  unrankedLabel?: string;
  newBest?: boolean;
  previousBest?: number | null;
  /** XP from the server for this round. Omit for games that award no XP. */
  xpGained?: number | null;
  /** Player's XP total after the round (server); needed for the level bar. */
  xpTotal?: number | null;
  /** Extra tiles (hints used, lives left…). */
  extra?: StatTileProps[];
  /** Usually a <ReviewList> (mistakes first). */
  review?: ReactNode;
  onPlayAgain?: () => void;
  playAgainTo?: string;
  playAgainLabel?: string;
  playAgainBusy?: boolean;
  /** Link to Review my mistakes (online only – omit in the demo). */
  reviewMistakesTo?: string;
  /** More actions (links / buttons) after Play again. */
  secondary?: ReactNode;
  /** Extra content inside the hero (top five, badges). */
  children?: ReactNode;
  /** Sound + haptic once on first show. Default true. */
  feedback?: boolean;
};

export function ResultsScreen({
  game,
  title,
  headline,
  score,
  scoreLabel = "Points",
  correct,
  total,
  incorrect,
  skipped = 0,
  incorrectLabel = "Incorrect",
  skippedLabel,
  timeMs,
  ranked,
  unrankedLabel = "Practice · not ranked",
  newBest = false,
  previousBest,
  xpGained,
  xpTotal,
  extra = [],
  review,
  onPlayAgain,
  playAgainTo,
  playAgainLabel = "Play again",
  playAgainBusy = false,
  reviewMistakesTo,
  secondary,
  children,
  feedback = true,
}: ResultsScreenProps) {
  const tier = medalTier(correct, total);
  const wrong = incorrect ?? Math.max(0, total - correct - skipped);
  const best = ranked && newBest;
  const shown = useCountUp(score, { durationMs: 900 });
  const fired = useRef(false);
  useEffect(() => {
    if (!feedback || fired.current) return;
    fired.current = true;
    cue("complete");
  }, [feedback]);

  const tiles: StatTileProps[] = [
    { label: "Correct", value: correct, icon: "checkCircle", tone: "review" },
    ...(incorrectLabel === null ? [] : [{ label: incorrectLabel, value: wrong, icon: "xCircle" as const, tone: "flags" as const }]),
    ...(skipped > 0 || skippedLabel ? [{ label: skippedLabel ?? "Skipped", value: skipped, icon: "skip" as const }] : []),
    ...(typeof timeMs === "number" ? [{ label: "Time", value: formatDuration(timeMs), icon: "timer" as const }] : []),
    ...extra,
  ];
  const meta = games[game];

  return (
    <div className={`ui-results tone-${meta.tone}`} data-tier={tier}>
      <section className="ui-results-hero" aria-labelledby="ui-results-title">
        <div className="ui-results-grid">
          <div className="ui-results-intro">
            <div className="ui-results-top">
              <IconTile name={meta.icon} tone={meta.tone} size="lg" />
            </div>
            <h1 id="ui-results-title" className="ui-results-title" tabIndex={-1}>
              {title ?? `${gameLabels[game]} results`}
            </h1>
            {headline && <p className="ui-results-headline">{headline}</p>}
            <p className="ui-results-score">
              <span className="ui-results-score-value num" aria-hidden="true">
                {Math.round(shown).toLocaleString("en-US")}
              </span>
              <span className="sr-only">
                {scoreLabel}: {score.toLocaleString("en-US")}
              </span>
              <span className="ui-results-score-label" aria-hidden="true">
                {scoreLabel}
              </span>
            </p>
            {best && (
              <p className="ui-ribbon">
                <Icon name="crown" size={18} /> New personal best
                {typeof previousBest === "number" && (
                  <span className="ui-ribbon-sub"> (was {previousBest.toLocaleString("en-US")})</span>
                )}
              </p>
            )}
            {ranked && !best && typeof previousBest === "number" && (
              <p className="ui-pb-line">
                <Icon name="medal" size={16} /> Personal best:{" "}
                <strong className="num">{previousBest.toLocaleString("en-US")}</strong>
                {score < previousBest && (
                  <span className="muted"> · {(previousBest - score).toLocaleString("en-US")} to beat it</span>
                )}
              </p>
            )}
            {!ranked && (
              <p className="ui-practice-badge">
                <Icon name="practice" size={16} /> {unrankedLabel}
              </p>
            )}
          </div>
          <div className="ui-results-side">
            <AccuracyRing correct={correct} total={total} tier={tier} />
            <span className="ui-medal" data-tier={tier}>
              <Icon name={tier === "gold" ? "trophy" : tier === "none" ? "target" : "medal"} size={20} />
              {tierNames[tier]}
            </span>
          </div>
        </div>
        <StatGrid tiles={tiles} label="Round statistics" className="ui-results-stats" />
        {typeof xpGained === "number" &&
          (typeof xpTotal === "number" ? (
            <XpBar xp={xpTotal} gained={xpGained} />
          ) : (
            <p className="ui-xp-line">
              <span className="ui-xp-heading">
                XP earned <strong className="num">+{xpGained.toLocaleString("en-US")} XP</strong>
              </span>
            </p>
          ))}
        {children}
        <div className="ui-results-actions">
          {playAgainTo ? (
            <Link className="primary btn-lg" to={playAgainTo}>
              <Icon name="refresh" size={18} /> {playAgainLabel}
            </Link>
          ) : onPlayAgain ? (
            <button type="button" className="primary btn-lg" onClick={onPlayAgain} disabled={playAgainBusy}>
              {playAgainBusy ? <span className="loading-indicator" aria-hidden="true" /> : <Icon name="refresh" size={18} />}
              {playAgainBusy ? "Starting…" : playAgainLabel}
            </button>
          ) : null}
          {reviewMistakesTo && wrong + skipped > 0 && (
            <Link className="secondary" to={reviewMistakesTo}>
              <Icon name="review" size={18} /> Review my mistakes
            </Link>
          )}
          {secondary}
        </div>
      </section>
      {review}
    </div>
  );
}

/** Accuracy as a ring: share of correct answers, coloured by medal tier, with the count underneath. */
export function AccuracyRing({ correct, total, tier }: { correct: number; total: number; tier: MedalTier }) {
  const percent = percentOf(correct, total);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  return (
    <figure className="ui-ring" data-tier={tier}>
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle className="ui-ring-track" cx="60" cy="60" r={radius} />
        <circle
          className="ui-ring-fill"
          cx="60"
          cy="60"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
        />
      </svg>
      <figcaption className="ui-ring-label">
        <span className="ui-ring-value num">{percent}%</span>
        <span className="ui-ring-sub">
          <span className="num">{correct}</span> of <span className="num">{total}</span> right
        </span>
        <span className="sr-only"> accuracy</span>
      </figcaption>
    </figure>
  );
}

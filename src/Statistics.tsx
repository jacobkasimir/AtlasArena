// Statistics (/statistics): level and XP, quiz totals and bests, per-game statistics, personal bests,
// countries discovered, the daily streak and "How XP works" (id "xp-rules").
// Every number comes from the server (or the device-local demo engine): arena_dashboard, arena_game_stats,
// arena_personal_bests, arena_discovered and arena_daily_status. Level maths and the XP rules come from
// src/progression.ts, which is pinned to the SQL by progression.test.ts.
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, DEMO_UNAVAILABLE } from "./api";
import { useLoad } from "./components";
import { DISCOVERED_DEFINITION, type Discovered, type DiscoveredSource } from "./discovered";
import type { DailyStatus, Dashboard, Mode } from "./domain";
import { BestsList, formatClock, gameNames, type GameId, type GameStats, type PersonalBest } from "./game-setup";
import { IconTile, games as gameIcons } from "./icons";
import { prefersReducedMotion } from "./prefs";
import {
  FIRST_LEVEL_XP, LEVEL_XP_GROWTH, MAX_LEVEL, REPEAT_RULE, XP_RULES, applyRepeatRule, dailyBonusXp,
  eliminationRoundXp, flagsRoundXp, levelProgress, levelTable, quizRoundXp, recallRoundXp, totalXpForLevel,
  type XpSource,
} from "./progression";
import { accuracy, modeNames } from "./quiz-meta";
import { Chips } from "./setup-ui";
import { ErrorState, LevelBadge, ProgressBar, Skeleton, StatGrid, StatTile, StatusMessage, XpBar } from "./ui";

const n = (value: number) => Math.max(0, value).toLocaleString("en-US");

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const perGame: { id: GameId & keyof typeof gameIcons; to: string; unit: string }[] = [
  { id: "flags", to: "/flags", unit: "different flags recognised" },
  { id: "capitals", to: "/capitals", unit: "different countries answered right" },
  { id: "recall", to: "/recall", unit: "different places named" },
];

const emptyStat = { rounds: 0, correct: 0, answered: 0, timeMs: 0, lastPlayedAt: null, places: 0 };

type Daily = { kind: "status"; status: DailyStatus } | { kind: "online-only" } | null;

export type StatisticsData = {
  dashboard: Dashboard;
  stats: GameStats;
  bests: PersonalBest[];
  /** null when the server could not provide it: the section is hidden. */
  discovered: Discovered | null;
  daily: Daily;
};

export async function loadStatistics(): Promise<StatisticsData> {
  const [dashboard, stats, bests, discovered, daily] = await Promise.all([
    api.dashboard(),
    api.gameStats(),
    api.personalBests(),
    api.discovered().catch(() => null),
    api
      .dailyStatus()
      .then((status): Daily => (status ? { kind: "status", status } : null))
      .catch((error: Error): Daily => (String(error?.message ?? "").startsWith(DEMO_UNAVAILABLE) ? { kind: "online-only" } : null)),
  ]);
  const read = (game: GameId) => ({ ...emptyStat, ...(stats && typeof stats === "object" ? stats[game] : null) });
  return {
    dashboard,
    stats: { flags: read("flags"), capitals: read("capitals"), recall: read("recall") },
    bests: Array.isArray(bests) ? bests : [],
    discovered: discovered && typeof discovered.total === "number" ? discovered : null,
    daily,
  };
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

function LevelPanel({ xp }: { xp: number }) {
  const progress = levelProgress(xp);
  return (
    <section className="progress-panel progress-level" aria-labelledby="stats-level-title">
      <div className="progress-level-head">
        <LevelBadge xp={xp} size="lg" />
        <div>
          <p className="eyebrow">Level and XP</p>
          <h2 id="stats-level-title" className="progress-h2">
            Level {progress.level}
          </h2>
          <p className="muted text-sm">
            {progress.isMaxLevel
              ? "You reached the highest level."
              : `${n(progress.xpToNext)} XP to level ${progress.level + 1}`}
          </p>
        </div>
      </div>
      <XpBar xp={xp} />
      <StatGrid
        label="Level and XP"
        tiles={[
          { label: "Total XP", value: n(xp), icon: "sparkles" },
          { label: "This level", value: `${n(progress.xpIntoLevel)} / ${n(progress.xpForLevel)}`, icon: "trending" },
          { label: "Next level at", value: progress.isMaxLevel ? null : `${n(progress.totalForNext)} XP`, icon: "target" },
        ]}
      />
      <p className="text-sm">
        <Link className="text-link" to="/statistics#xp-rules">How XP works</Link>
      </p>
    </section>
  );
}

function DailyPanel({ daily }: { daily: Daily }) {
  if (!daily) return null;
  return (
    <section className="progress-panel tone-daily" aria-labelledby="stats-daily-title">
      <div className="progress-panel-head">
        <IconTile name="flame" tone="daily" size="sm" />
        <h2 id="stats-daily-title" className="progress-h2">
          Daily streak
        </h2>
      </div>
      {daily.kind === "online-only" ? (
        <p className="muted">The daily challenge and its streak need an online account. They aren't part of the local demo.</p>
      ) : (
        <>
          <StatGrid
            label="Daily streak"
            tiles={[
              { label: "Current streak", value: `${n(daily.status.streak.current)} ${daily.status.streak.current === 1 ? "day" : "days"}`, icon: "flame", tone: "daily" },
              { label: "Best streak", value: `${n(daily.status.streak.best)} ${daily.status.streak.best === 1 ? "day" : "days"}`, icon: "trophy", tone: "daily" },
            ]}
          />
          <p className="muted text-sm">
            {daily.status.state === "completed" ? "Today's challenge is done." : "Play today's challenge to keep your streak going."}{" "}
            <Link to="/challenges">Challenges</Link>
          </p>
        </>
      )}
    </section>
  );
}

const quizModes: Mode[] = ["classic", "timed", "endless"];

function QuizPanel({ dashboard }: { dashboard: Dashboard }) {
  const totals = dashboard.totals ?? { games: 0, correct: 0, incorrect: 0 };
  const best = dashboard.best ?? {};
  return (
    <section className="progress-panel tone-quiz" aria-labelledby="stats-quiz-title">
      <div className="progress-panel-head">
        <IconTile name="quiz" tone="quiz" size="sm" />
        <h2 id="stats-quiz-title" className="progress-h2">
          Quiz
        </h2>
        <Link className="text-link progress-head-link" to="/quiz">
          Play →
        </Link>
      </div>
      <StatGrid
        label="Quiz totals"
        tiles={[
          { label: "Games finished", value: n(totals.games), icon: "gamepad", tone: "quiz" },
          {
            label: "Accuracy",
            value: totals.correct + totals.incorrect ? accuracy(totals.correct, totals.incorrect) : null,
            icon: "target",
            tone: "quiz",
            hint: `${n(totals.correct)} right · ${n(totals.incorrect)} wrong`,
          },
        ]}
      />
      <h3 className="progress-h3">Best scores</h3>
      <StatGrid
        label="Quiz best scores"
        tiles={quizModes.map((mode) => ({
          label: modeNames[mode],
          value: typeof best[mode] === "number" ? n(best[mode] as number) : null,
          icon: mode === "timed" ? "timer" : mode === "endless" ? "infinity" : "quiz",
          tone: "quiz",
        }))}
      />
    </section>
  );
}

function GamePanels({ data }: { data: StatisticsData }) {
  const totalTime = perGame.reduce((sum, game) => sum + data.stats[game.id].timeMs, 0);
  return (
    <section className="progress-section" aria-labelledby="stats-games-title">
      <div className="progress-section-head">
        <h2 id="stats-games-title" className="progress-h2">
          Flags, Capitals and Recall
        </h2>
        <span className="muted text-sm">
          Time played: <strong className="num">{formatClock(totalTime)}</strong>
        </span>
      </div>
      <div className="progress-games">
        {perGame.map((game) => {
          const stat = data.stats[game.id];
          const rate = stat.answered ? `${Math.round((stat.correct / stat.answered) * 100)}%` : null;
          const bests = data.bests.filter((best) => best.game === game.id).length;
          return (
            <article key={game.id} className={`progress-panel progress-game tone-${gameIcons[game.id].tone}`} aria-labelledby={`stats-${game.id}`}>
              <div className="progress-panel-head">
                <IconTile name={gameIcons[game.id].icon} tone={gameIcons[game.id].tone} size="sm" />
                <h3 id={`stats-${game.id}`} className="progress-h3">
                  {gameNames[game.id]}
                </h3>
                <Link className="text-link progress-head-link" to={game.to} aria-label={`Play ${gameNames[game.id]}`}>
                  Play →
                </Link>
              </div>
              <StatGrid label={`${gameNames[game.id]} statistics`}>
                <StatTile label="Rounds finished" value={n(stat.rounds)} />
                <StatTile label={game.id === "recall" ? "Found" : "Accuracy"} value={rate} />
                <StatTile label="Time played" value={formatClock(stat.timeMs)} />
                <StatTile label="Personal bests" value={n(bests)} />
              </StatGrid>
              <p className="muted text-sm">
                <strong className="num progress-strong">{n(stat.places)}</strong> {game.unit}
                {stat.lastPlayedAt ? ` · last played ${new Date(stat.lastPlayedAt).toLocaleDateString("en-GB")}` : ""}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function BestsPanel({ bests }: { bests: PersonalBest[] }) {
  const [game, setGame] = useState<GameId | null>(null);
  const shown = bests.filter((best) => !game || best.game === game);
  return (
    <section className="progress-panel" aria-labelledby="stats-bests-title">
      <div className="progress-section-head">
        <h2 id="stats-bests-title" className="progress-h2">
          Personal bests
        </h2>
        <Chips
          label="Show bests for"
          value={game}
          onChange={setGame}
          options={[
            { value: null, label: "All games", count: bests.length },
            ...perGame.map((item) => ({
              value: item.id,
              label: gameNames[item.id],
              count: bests.filter((best) => best.game === item.id).length,
            })),
          ]}
        />
      </div>
      {shown.length ? (
        <BestsList bests={shown} showGame={!game} />
      ) : (
        <p className="muted mt-3">No personal bests yet – play a whole set (not a random pick) to record one.</p>
      )}
      <p className="muted text-sm mt-3">
        One best per setup: game, direction, catalog, region, difficulty, time limit and survival. Ties go to the faster
        round.
      </p>
    </section>
  );
}

const discoveredSources: { id: DiscoveredSource; label: string }[] = [
  { id: "quiz", label: "Quiz" },
  { id: "flags", label: "Flags" },
  { id: "capitals", label: "Capitals" },
  { id: "recall", label: "Recall" },
];

function DiscoveredPanel({ discovered }: { discovered: Discovered | null }) {
  if (!discovered) return null;
  return (
    <section className="progress-panel tone-explorer" aria-labelledby="stats-discovered-title">
      <div className="progress-panel-head">
        <IconTile name="globe" tone="explorer" size="sm" />
        <h2 id="stats-discovered-title" className="progress-h2">
          Countries discovered
        </h2>
        <Link className="text-link progress-head-link" to="/explorer">
          Explorer →
        </Link>
      </div>
      <p className="progress-big num">
        {n(discovered.total)}
        <span> places</span>
      </p>
      <p className="muted text-sm">{DISCOVERED_DEFINITION}</p>
      <ul className="progress-sources" aria-label="Discovered by game">
        {discoveredSources.map((source) => (
          <li key={source.id}>
            <ProgressBar
              value={discovered.bySource?.[source.id] ?? 0}
              max={Math.max(discovered.total, 1)}
              label={source.label}
              valueText={`${n(discovered.bySource?.[source.id] ?? 0)} places`}
              size="sm"
            />
          </li>
        ))}
      </ul>
      <p className="muted text-sm">A place can count in several games.</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// How XP works
// ---------------------------------------------------------------------------

const sourceNames: Record<XpSource | "all", string> = {
  quiz: "Quiz",
  daily: "Daily challenge",
  flags: "Flags",
  capitals: "Capitals",
  recall: "Recall",
  elimination: "Category Elimination",
  all: "All games",
};
const sourceOrder: (XpSource | "all")[] = ["quiz", "daily", "flags", "capitals", "recall", "elimination", "all"];

/** Levels shown in the table: 1–10, every fifth up to 30, then 40, 50, 75 and the maximum. */
export const xpLevelRows = levelTable(MAX_LEVEL).filter(
  (row) => row.level <= 10 || (row.level <= 30 && row.level % 5 === 0) || [40, 50, 75, MAX_LEVEL].includes(row.level),
);

/** Worked examples, computed with the same functions the demo uses, so they always match XP_RULES. */
export function xpExamples(): { title: string; detail: string; xp: number }[] {
  const classic = quizRoundXp({ practice: false, answered: 10, correctByDifficulty: { medium: 7 }, bestStreak: 4 }).base;
  const expert = quizRoundXp({ practice: false, answered: 10, correctByDifficulty: { expert: 10 }, bestStreak: 10 }).base;
  const dailyQuiz = quizRoundXp({
    practice: false, answered: 10, correctByDifficulty: { easy: 3, medium: 3, hard: 2, expert: 2 }, bestStreak: 10,
  }).base;
  const bonus = dailyBonusXp(5).base;
  const flags = flagsRoundXp({ ranked: true, total: 50, correct: 47, correctWithoutHint: 45, hintsUsed: 2 }).base;
  const recall = recallRoundXp({ ranked: true, total: 54, found: 54 }).base;
  const elimination = eliminationRoundXp({ hinted: false, alreadyPaid: false, solvedSteps: 16, solvedAll: true, difficulty: "hard" }).base;
  const sample = flagsRoundXp({ ranked: false, total: 10, correct: 10, correctWithoutHint: 10, hintsUsed: 0 }).base;
  return [
    { title: "Classic quiz, medium, 7 of 10 right, best streak 4", detail: "7 × 3 for the answers + 5 for finishing", xp: classic },
    { title: "Classic quiz, expert, 10 of 10 right", detail: "10 × 5 + 5 for finishing + 2 for the streak + 10 for a perfect round", xp: expert },
    { title: "The same Classic set a 4th time that day", detail: `50% of ${classic} XP, rounded down`, xp: applyRepeatRule(classic, 3) },
    { title: "Daily challenge, 10 of 10 right, 5-day streak", detail: `${dailyQuiz} quiz XP + ${bonus} daily bonus (15 + 4 streak days × 2)`, xp: dailyQuiz + bonus },
    { title: "Flags, Europe whole set (50 flags), 47 right, 2 of them with a hint", detail: "45 flags without a hint × 1", xp: flags },
    { title: "Recall, all 54 African countries", detail: "54 places × 1 + 10 for the complete list", xp: recall },
    { title: "Category Elimination, hard puzzle solved without hints (16 clue steps)", detail: "16 × 1 + 20 for solving it, paid once", xp: elimination },
    { title: "Flags, 10 random flags", detail: "Random samples are practice", xp: sample },
  ];
}

export function HowXpWorks({ xp }: { xp?: number }) {
  const current = typeof xp === "number" ? levelProgress(xp).level : null;
  const repeat = XP_RULES.find((rule) => rule.id === "repeat");
  const unranked = XP_RULES.find((rule) => rule.id === "unranked");
  const practice = XP_RULES.find((rule) => rule.id === "quiz.practice");
  return (
    <section id="xp-rules" className="progress-panel progress-xp-rules" aria-labelledby="xp-rules-title" tabIndex={-1}>
      <p className="eyebrow">Progression</p>
      <h2 id="xp-rules-title" className="progress-h2">
        How XP works
      </h2>
      <p className="muted">
        You earn XP for finishing rounds. The server works out every amount when a round ends, so what you see here is
        exactly what you get. More XP means a higher level – and each level takes a little longer than the one before.
      </p>

      <div className="progress-xp-grid">
        <div>
          <h3 className="progress-h3">Levels</h3>
          <p className="text-sm">
            Level 1 to 2 needs <strong className="num">{FIRST_LEVEL_XP} XP</strong>. Every further level needs{" "}
            <strong className="num">{LEVEL_XP_GROWTH} XP</strong> more than the one before. The highest level is{" "}
            {MAX_LEVEL} ({n(totalXpForLevel(MAX_LEVEL))} XP in total).
          </p>
          <div className="progress-table-wrap">
            <table className="progress-table">
              <caption className="sr-only">XP needed per level</caption>
              <thead>
                <tr>
                  <th scope="col">Level</th>
                  <th scope="col" className="is-num">XP for this level</th>
                  <th scope="col" className="is-num">Total XP to reach it</th>
                </tr>
              </thead>
              <tbody>
                {xpLevelRows.map((row) => (
                  <tr key={row.level} className={row.level === current ? "is-current" : undefined}>
                    <th scope="row">
                      {row.level}
                      {row.level === current && <span className="progress-you"> (you)</span>}
                    </th>
                    <td className="is-num num">{row.step ? n(row.step) : "—"}</td>
                    <td className="is-num num">{n(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 className="progress-h3">Repeating a set</h3>
          {repeat && <p className="text-sm">{repeat.condition}</p>}
          <div className="progress-table-wrap">
            <table className="progress-table">
              <caption className="sr-only">XP share by round of the same set on one day</caption>
              <thead>
                <tr>
                  <th scope="col">Round of the same set today</th>
                  <th scope="col" className="is-num">XP</th>
                </tr>
              </thead>
              <tbody>
                {REPEAT_RULE.map((step) => (
                  <tr key={step.fromRound}>
                    <th scope="row">
                      {step.toRound ? `Rounds ${step.fromRound}–${step.toRound}` : `Round ${step.fromRound} and later`}
                    </th>
                    <td className="is-num num">{step.percent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted text-sm">
            Daily challenge bonus and Category Elimination are not reduced. Playing a different set always earns full XP.
          </p>

          <h3 className="progress-h3">No XP for practice</h3>
          <ul className="progress-zero text-sm">
            {[practice, unranked].map((rule) =>
              rule ? (
                <li key={rule.id}>
                  <Icon0 /> {rule.condition}
                </li>
              ) : null,
            )}
            <li>
              <Icon0 /> Practise as much as you like – it helps you learn, it just doesn't change your level.
            </li>
          </ul>
        </div>
      </div>

      <h3 className="progress-h3">Ways to earn XP</h3>
      <div className="progress-table-wrap">
        <table className="progress-table progress-rules-table">
          <caption className="sr-only">Every way to earn XP</caption>
          <thead>
            <tr>
              <th scope="col">Game</th>
              <th scope="col">Rule</th>
              <th scope="col" className="is-num">XP</th>
              <th scope="col">When it applies</th>
            </tr>
          </thead>
          {sourceOrder.map((source) => {
            const group = XP_RULES.filter((rule) => rule.source === source);
            if (!group.length) return null;
            return (
              <tbody key={source}>
                {group.map((rule, index) => (
                  <tr key={rule.id} data-rule={rule.id}>
                    {index === 0 && (
                      <th scope="rowgroup" rowSpan={group.length}>
                        {sourceNames[source]}
                      </th>
                    )}
                    <td>{rule.label}</td>
                    <td className="is-num num progress-amount">{rule.amount}</td>
                    <td className="muted">{rule.condition}</td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>

      <h3 className="progress-h3">Examples</h3>
      <ul className="progress-examples">
        {xpExamples().map((example) => (
          <li key={example.title}>
            <span>
              <strong>{example.title}</strong>
              <span className="muted text-sm">{example.detail}</span>
            </span>
            <strong className="num progress-amount">{example.xp} XP</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Icon0() {
  return (
    <span className="progress-zero-mark num" aria-hidden="true">
      0
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page body
// ---------------------------------------------------------------------------

export function Statistics() {
  const { data, error, reload } = useLoad(loadStatistics);
  const { hash } = useLocation();
  const loaded = Boolean(data);
  useEffect(() => {
    if (hash !== "#xp-rules") return;
    const target = document.getElementById("xp-rules");
    if (!target) return;
    target.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }, [hash, loaded]);

  return (
    <div className="progress-stats">
      {error ? (
        <ErrorState title="Couldn't load your statistics" message={error} retry={reload} />
      ) : !data ? (
        <div className="progress-panel">
          <Skeleton lines={5} label="Loading your statistics…" />
        </div>
      ) : (
        <>
          <div className="progress-top">
            <LevelPanel xp={data.dashboard.profile?.xp ?? 0} />
            <DailyPanel daily={data.daily} />
          </div>
          <div className="progress-two">
            <QuizPanel dashboard={data.dashboard} />
            <DiscoveredPanel discovered={data.discovered} />
          </div>
          <GamePanels data={data} />
          <BestsPanel bests={data.bests} />
          {data.daily?.kind === "online-only" && (
            <StatusMessage>You're in the local demo: statistics are kept in this browser only.</StatusMessage>
          )}
        </>
      )}
      <HowXpWorks xp={data?.dashboard.profile?.xp} />
    </div>
  );
}

// Home dashboard: hero (greeting, level, daily streak, Play now / Continue), progress overview, game modes,
// unfinished rounds, today's challenges and the latest personal bests. Every number comes from the server or
// the demo engines; tiles whose source is unavailable are hidden instead of showing invented values.
import { useRef, useState, type RefObject } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { api, isDemo } from "./api";
import { useLoad } from "./components";
import type { Achievement, CapitalSetup, DailyStatus, Dashboard, EliminationPuzzle, FlagsSetup, ReviewSummary } from "./domain";
import type { Discovered } from "./discovered";
import { DISCOVERED_DEFINITION } from "./discovered";
import type { RecallSetup } from "./recall-domain";
import { BestsList, describeSetup, regionLabel, type GameStats, type PersonalBest } from "./game-setup";
import { modeNames } from "./quiz-meta";
import { AchievementsCard, DailyCard, ReviewCard } from "./Today";
import LeaderboardDialog from "./Leaderboard";
import { ModeCards, ModeCardsSkeleton, validDiscovered, validStats } from "./Games";
import { Icon, IconTile, games } from "./icons";
import { playNowPath } from "./ui/nav";
import {
  ErrorState,
  LevelBadge,
  ProgressBar,
  Skeleton,
  StatGrid,
  StreakBadge,
  XpBar,
  gameLabels,
  type GameKey,
  type StatTileProps,
} from "./ui";
import "./styles/home.css";

export type HubData = {
  quiz: Dashboard;
  flags: FlagsSetup | null;
  capitals: CapitalSetup | null;
  recall: RecallSetup | null;
  bests: PersonalBest[] | null;
  stats: GameStats | null;
  daily: DailyStatus | null;
  review: ReviewSummary | null;
  achievements: Achievement[] | null;
  elimination: EliminationPuzzle[] | null;
  discovered: Discovered | null;
};

export type ContinueItem = {
  id: string;
  game: GameKey;
  title: string;
  detail: string;
  to: string;
  done: number;
  /** 0 when the round has no fixed length (quiz). */
  total: number;
  /** When the round started; null for Elimination (always live, see continueItems). */
  startedAt: string | null;
};

async function loadHub(): Promise<HubData> {
  const optional = <T,>(promise: Promise<T>) => promise.catch(() => null);
  const [quiz, flags, capitals, recall, bests, stats, daily, review, achievements, elimination, discovered] = await Promise.all([
    api.dashboard(),
    optional(api.flagsSetup()),
    optional(api.capitalsSetup()),
    optional(api.recallSetup()),
    optional(api.personalBests()),
    optional(api.gameStats()),
    optional(api.dailyStatus()),
    optional(api.reviewSummary()),
    optional(api.achievements()),
    optional(api.elimCatalog()),
    optional(api.discovered()),
  ]);
  const withSessions = <T extends { activeSessions?: unknown }>(value: T | null) =>
    value && Array.isArray(value.activeSessions) ? value : null;
  return {
    quiz,
    flags: withSessions(flags),
    capitals: withSessions(capitals),
    recall: recall && Array.isArray(recall.catalog) && recall.recalled ? withSessions(recall) : null,
    bests: Array.isArray(bests) ? bests : null,
    stats: validStats(stats),
    daily: daily && typeof daily === "object" && "streak" in daily && Array.isArray(daily.top) ? daily : null,
    review: review && typeof review === "object" && "open" in review && review.byKind ? review : null,
    achievements: Array.isArray(achievements) ? achievements : null,
    elimination: Array.isArray(elimination) ? elimination : null,
    discovered: validDiscovered(discovered),
  };
}

const difficultyName = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Every unfinished round, most recent first. Active Elimination rounds come first: the server only reports a
 * round whose deadline has not passed, so it started minutes ago and its clock is running.
 */
export function continueItems(data: Pick<HubData, "quiz" | "flags" | "capitals" | "recall" | "elimination">): ContinueItem[] {
  const items: ContinueItem[] = [];
  for (const s of data.quiz.sessions.filter((item) => item.status === "awaiting_answer" || item.status === "showing_feedback"))
    items.push({
      id: s.id, game: "quiz", title: modeNames[s.mode], detail: `${difficultyName(s.difficulty)} · ${s.score} pts`,
      to: `/play/${s.id}`, done: s.correct + s.incorrect, total: 0, startedAt: s.createdAt,
    });
  for (const s of data.flags?.activeSessions ?? [])
    items.push({
      id: s.id, game: "flags", title: s.direction === "country_to_flag" ? "Country → Flag" : "Flag → Country",
      detail: describeSetup({ scope: s.scope ?? "all", region: s.region, pool: s.poolTier, picks: s.selectedCount, size: s.sampleSize, limit: s.timeLimitSeconds ?? null, survival: s.survival })
        + (s.paused ? " · paused" : ""),
      to: `/flags/session/${s.id}`, done: s.answered, total: s.total, startedAt: s.createdAt,
    });
  for (const s of data.capitals?.activeSessions ?? [])
    items.push({
      id: s.id, game: "capitals", title: s.direction === "country_to_capital" ? "Country → Capital" : "Capital → Country",
      detail: describeSetup({ scope: s.scope ?? "all", region: s.region, pool: s.poolMode, picks: s.selectedCount, size: s.sampleSize, limit: s.timeLimitSeconds ?? null, survival: s.survival }),
      to: `/capitals/session/${s.id}`, done: s.answered, total: s.total, startedAt: s.createdAt,
    });
  for (const s of data.recall?.activeSessions ?? [])
    items.push({
      id: s.id, game: "recall", title: s.kind === "countries" ? "Name the countries" : "Name the capitals",
      detail: `${s.scope === "un" ? "UN member states" : "All countries & territories"} · ${regionLabel(s.region)}`,
      to: `/recall/play/${s.id}`, done: s.found, total: s.total, startedAt: s.createdAt,
    });
  for (const p of data.elimination ?? [])
    if (p.activeId)
      items.push({
        id: p.activeId, game: "elimination", title: `${difficultyName(p.difficulty)} puzzle #${p.number}`,
        detail: "Timed – the clock keeps running", to: `/elimination/play/${p.activeId}`, done: 0, total: 0, startedAt: null,
      });
  const time = (item: ContinueItem) => (item.startedAt === null ? Number.POSITIVE_INFINITY : Date.parse(item.startedAt) || 0);
  return items.sort((a, b) => time(b) - time(a));
}

/** Progress overview tiles. A tile is left out when its source is unavailable (demo, offline or failing). */
export function overviewTiles(data: Pick<HubData, "quiz" | "stats" | "daily" | "discovered" | "elimination">): StatTileProps[] {
  const { totals } = data.quiz;
  const per = data.stats ? [data.stats.flags, data.stats.capitals, data.stats.recall] : [];
  const elimPlays = data.elimination?.reduce((sum, puzzle) => sum + puzzle.plays, 0) ?? 0;
  const played = totals.games + per.reduce((sum, stat) => sum + stat.rounds, 0) + elimPlays;
  const correct = totals.correct + per.reduce((sum, stat) => sum + stat.correct, 0);
  const answered = totals.correct + totals.incorrect + per.reduce((sum, stat) => sum + stat.answered, 0);
  const sources = ["Quiz", ...(data.stats ? ["Flags", "Capitals", "Recall"] : []), ...(data.elimination ? ["Elimination"] : [])];
  const tiles: StatTileProps[] = [
    { label: "Games played", value: played.toLocaleString("en-US"), icon: "gamepad", tone: "quiz", hint: sources.join(" · ") },
    { label: "Correct answers", value: correct.toLocaleString("en-US"), icon: "checkCircle", tone: "review" },
    { label: "Accuracy", value: answered > 0 ? `${Math.round((correct / answered) * 100)}%` : null, icon: "target", tone: "recall" },
  ];
  if (data.daily)
    tiles.push({ label: "Daily streak", value: `${data.daily.streak.current} ${data.daily.streak.current === 1 ? "day" : "days"}`, icon: "flame", tone: "daily", hint: `Best ${data.daily.streak.best}` });
  tiles.push({ label: "Total XP", value: data.quiz.profile.xp.toLocaleString("en-US"), icon: "zap", tone: "awards" });
  if (data.discovered)
    tiles.push({ label: "Countries discovered", value: data.discovered.total.toLocaleString("en-US"), icon: "explorer", tone: "explorer", hint: "Answered correctly at least once" });
  return tiles;
}

function greeting(data: HubData) {
  const name = data.quiz.profile.username;
  const anyPlay = data.quiz.totals.games > 0 || (data.stats && (data.stats.flags.rounds || data.stats.capitals.rounds || data.stats.recall.rounds));
  return anyPlay ? `Welcome back, ${name}.` : `Welcome, ${name}.`;
}

function Hero({ data, current, onLeaderboard, leaderboardRef, error, retry }: {
  data: HubData | undefined; current: ContinueItem | undefined; onLeaderboard: () => void; leaderboardRef: RefObject<HTMLButtonElement>;
  error?: string; retry?: () => void;
}) {
  // The h1 stays the same element while loading, so the focus the layout puts on it survives the data arriving.
  const xp = data?.quiz.profile.xp ?? 0;
  const playNow = playNowPath();
  return (
    <section className={`home-hero${data ? " map-grid" : ""}`} aria-labelledby="home-title">
      <div className="home-hero-main">
        <p className="eyebrow">Atlas Arena</p>
        <h1 id="home-title" tabIndex={-1} className="home-hero-title">
          {data ? greeting(data) : "Home"}
        </h1>
        {!data ? (
          error ? (
            <ErrorState title="Your dashboard could not be loaded" message={error} retry={retry} />
          ) : (
            <Skeleton lines={3} label="Loading your progress…" />
          )
        ) : (
          <>
            <p className="home-hero-intro">
              Learn the world through play: quiz questions, flags, capitals, recall and clue puzzles – then explore every
              country in the atlas. Your progress is saved after every round.
            </p>
            <div className="home-hero-actions">
              {current ? (
                <>
                  <Link className={`primary btn-xl btn-tone tone-${games[current.game].tone}`} to={current.to}>
                    <Icon name="play" size={20} /> Continue {gameLabels[current.game]}
                  </Link>
                  <Link className="secondary btn-xl" to={playNow}>
                    Play now
                  </Link>
                </>
              ) : (
                <Link className="primary btn-xl" to={playNow}>
                  <Icon name="play" size={20} /> Play now
                </Link>
              )}
            </div>
            {current && (
              <p className="home-hero-resume">
                <span className="sr-only">Unfinished round: </span>
                {current.title} · {current.detail}
              </p>
            )}
          </>
        )}
      </div>
      {data && (
        <aside className="home-hero-side" aria-label="Your level">
          <div className="home-hero-level">
            <LevelBadge xp={xp} size="lg" />
            <div className="home-hero-level-text">
              <strong className="num">{xp.toLocaleString("en-US")} XP</strong>
              <span className="muted">Total experience</span>
            </div>
            {data.daily && data.daily.streak.current > 0 && (
              <StreakBadge streak={data.daily.streak.current} min={1} text={(n) => `${n}-day streak`} best={data.daily.streak.best} />
            )}
          </div>
          <XpBar xp={xp} />
          <button ref={leaderboardRef} type="button" className="secondary home-hero-board" onClick={onLeaderboard}>
            <Icon name="podium" size={16} /> Leaderboard
          </button>
        </aside>
      )}
    </section>
  );
}

function ContinueList({ items }: { items: ContinueItem[] }) {
  return (
    <section className="home-section" aria-labelledby="home-continue">
      <div className="home-section-head">
        <h2 id="home-continue" className="home-section-title">Continue playing</h2>
      </div>
      <ul className="home-continue">
        {items.slice(0, 6).map((item) => (
          <li key={`${item.game}-${item.id}`}>
            <Link to={item.to} className={`home-continue-link tone-${games[item.game].tone}`}>
              <IconTile name={games[item.game].icon} tone={games[item.game].tone} />
              <span className="home-continue-body">
                <span className="home-continue-game">{gameLabels[item.game]}</span>
                <strong>{item.title}</strong>
                <span className="muted">{item.detail}</span>
                {item.total > 0 ? (
                  <ProgressBar value={item.done} max={item.total} label={`${item.title} progress`} valueText={`${item.done} of ${item.total}`} hideLabel showValue={false} size="sm" variant="tone" />
                ) : item.game === "quiz" ? (
                  <span className="home-continue-count num">{item.done} answered</span>
                ) : null}
              </span>
              {item.total > 0 && <span className="home-continue-count num" aria-hidden="true">{item.done}/{item.total}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {items.length > 6 && <p className="muted text-sm">+{items.length - 6} more – open a game to see all of its rounds.</p>}
    </section>
  );
}

export default function Hub() {
  const location = useLocation();
  const { data, error, reload } = useLoad(loadHub);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const leaderboardButtonRef = useRef<HTMLButtonElement>(null);

  // Old links (results pages, bookmarks) pointed the quiz setup at /home?mode=…
  const legacy = new URLSearchParams(location.search);
  if (legacy.has("mode") || legacy.has("country") || legacy.has("difficulty"))
    return <Navigate to={`/quiz${location.search}${location.hash}`} replace />;

  if (!data)
    return (
      <div className="home-page">
        <Hero data={undefined} current={undefined} onLeaderboard={() => {}} leaderboardRef={leaderboardButtonRef} error={error} retry={reload} />
        {!error && <ModeCardsSkeleton count={3} />}
      </div>
    );

  const items = continueItems(data);
  const latestBests = data.bests ? [...data.bests].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 4) : [];

  return (
    <div className="home-page">
      <Hero data={data} current={items[0]} onLeaderboard={() => setLeaderboardOpen(true)} leaderboardRef={leaderboardButtonRef} />

      <section className="home-section" aria-labelledby="home-progress">
        <div className="home-section-head">
          <h2 id="home-progress" className="home-section-title">Your progress</h2>
          <Link className="text-link" to="/statistics">All statistics →</Link>
        </div>
        <StatGrid tiles={overviewTiles(data)} label="Progress overview" className="home-overview" />
        {data.discovered && <p className="home-footnote">Countries discovered: {DISCOVERED_DEFINITION}</p>}
      </section>

      {items.length > 0 && <ContinueList items={items} />}

      <section className="home-section" aria-labelledby="home-today">
        <div className="home-section-head">
          <h2 id="home-today" className="home-section-title">Today</h2>
          <Link className="text-link" to="/challenges">All challenges →</Link>
        </div>
        <div className="home-today">
          <DailyCard status={data.daily} />
          <ReviewCard summary={data.review} />
          <AchievementsCard achievements={data.achievements} />
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-games">
        <div className="home-section-head">
          <h2 id="home-games" className="home-section-title">Games</h2>
          <Link className="text-link" to="/games">All modes →</Link>
        </div>
        <ModeCards data={data} />
      </section>

      {latestBests.length > 0 && (
        <section className="home-section" aria-labelledby="home-bests">
          <div className="home-section-head">
            <h2 id="home-bests" className="home-section-title">Latest personal bests</h2>
            <Link className="text-link" to="/statistics">All statistics →</Link>
          </div>
          <div className="home-panel">
            <BestsList bests={latestBests} showGame />
          </div>
        </section>
      )}

      {isDemo && <p className="home-footnote">Demo mode: progress is kept in this browser only. Daily challenge, Review and Achievements need an online account.</p>}

      {leaderboardOpen && (
        <LeaderboardDialog
          onClose={() => {
            setLeaderboardOpen(false);
            leaderboardButtonRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

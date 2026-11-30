// Challenges page (/challenges): daily challenge, review my mistakes, the next Elimination puzzle and the
// leaderboard (all time / this week). Daily, Review and Elimination are online-only; the demo says so.
import { useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, isDemo } from "./api";
import { useLoad } from "./components";
import type { DailyStatus, EliminationPuzzle, LeaderboardPeriod, ReviewSummary } from "./domain";
import { Icon, IconTile, games } from "./icons";
import { LeaderboardBody, periodNote } from "./Leaderboard";
import { DailyCard, ONLINE_ONLY_TEXT, ReviewCard } from "./Today";
import { ErrorState, Skeleton, StatGrid, formatDuration } from "./ui";
import "./styles/home.css";

type ChallengeData = { daily: DailyStatus | null; review: ReviewSummary | null; elimination: EliminationPuzzle[] | null };

async function loadChallenges(): Promise<ChallengeData> {
  const optional = <T,>(promise: Promise<T>) => promise.catch(() => null);
  const [daily, review, elimination] = await Promise.all([
    optional(api.dailyStatus()),
    optional(api.reviewSummary()),
    optional(api.elimCatalog()),
  ]);
  return {
    daily: daily && typeof daily === "object" && "streak" in daily && Array.isArray(daily.top) ? daily : null,
    review: review && typeof review === "object" && "open" in review ? review : null,
    elimination: Array.isArray(elimination) ? elimination : null,
  };
}

const periods: { id: LeaderboardPeriod; label: string }[] = [
  { id: "all", label: "All time" },
  { id: "week", label: "This week" },
];

export type NextPuzzle = { puzzle: EliminationPuzzle; reason: "active" | "new" | "unsolved" };

/**
 * The puzzle to suggest next (catalog order: easy → hard, then number): a running round first, then the first
 * puzzle never finished, then the first one not yet solved completely without hints. Null when all are solved.
 */
export function nextPuzzle(puzzles: EliminationPuzzle[]): NextPuzzle | null {
  const active = puzzles.find((puzzle) => puzzle.activeId);
  if (active) return { puzzle: active, reason: "active" };
  const fresh = puzzles.find((puzzle) => puzzle.plays === 0);
  if (fresh) return { puzzle: fresh, reason: "new" };
  const unsolved = puzzles.find((puzzle) => !puzzle.best || puzzle.best.solved < puzzle.total);
  return unsolved ? { puzzle: unsolved, reason: "unsolved" } : null;
}

const difficultyName = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function EliminationCard({ puzzles }: { puzzles: EliminationPuzzle[] | null }) {
  const id = useId();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const next = puzzles ? nextPuzzle(puzzles) : null;
  const solved = puzzles?.filter((puzzle) => puzzle.best && puzzle.best.solved === puzzle.total).length ?? 0;

  async function start(puzzle: EliminationPuzzle) {
    if (puzzle.activeId) return navigate(`/elimination/play/${puzzle.activeId}`);
    setBusy(true);
    setMessage("");
    try {
      const view = await api.elimStart(puzzle.id, crypto.randomUUID());
      navigate(`/elimination/play/${view.id}`);
    } catch (cause) {
      setMessage((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <article className="home-card tone-elimination" aria-labelledby={id}>
      <header className="home-card-head">
        <IconTile name={games.elimination.icon} tone={games.elimination.tone} size="lg" />
        <div className="home-card-titles">
          {next && <p className="home-card-kicker">{next.reason === "active" ? "In progress" : next.reason === "new" ? "Next new puzzle" : "Not solved yet"}</p>}
          <h2 id={id} className="home-card-title">Elimination puzzle</h2>
          <p className="home-card-text">Four chains of clues. Name places that fit every clue until one is left.</p>
        </div>
      </header>
      {!puzzles ? (
        <p className="home-card-note">{isDemo ? ONLINE_ONLY_TEXT : "Puzzles could not be loaded right now."}</p>
      ) : !next ? (
        <>
          <p className="home-card-note">You solved all {puzzles.length} puzzles without hints. Replay one to beat your time.</p>
          <div className="home-card-actions">
            <Link className="secondary" to="/elimination">Open puzzles</Link>
          </div>
        </>
      ) : (
        <>
          <StatGrid
            label="Next puzzle"
            className="home-card-stats"
            tiles={[
              { label: "Puzzle", value: `${difficultyName(next.puzzle.difficulty)} #${next.puzzle.number}` },
              { label: "Time limit", value: formatDuration(next.puzzle.timeLimitSeconds * 1000) },
              { label: "Solved", value: `${solved}/${puzzles.length}` },
            ]}
          />
          <div className="home-card-actions">
            <button type="button" className="primary btn-lg btn-tone" disabled={busy} onClick={() => void start(next.puzzle)}>
              <Icon name="play" size={18} />{" "}
              {busy ? "Starting…" : next.reason === "active" ? `Continue puzzle #${next.puzzle.number}` : `Play puzzle #${next.puzzle.number}`}
            </button>
            <Link className="text-link" to="/elimination">All puzzles →</Link>
          </div>
          {next.reason !== "active" && <p className="home-card-note">The clock starts as soon as you press Play.</p>}
        </>
      )}
      {message && <p className="error text-sm" role="alert">{message}</p>}
    </article>
  );
}

export default function Challenges() {
  const today = useLoad(loadChallenges);
  const [period, setPeriod] = useState<LeaderboardPeriod>("all");
  const board = useLoad(() => api.leaderboard(period), period);
  return (
    <div className="home-page challenges-page">
      <header className="ui-page-head">
        <p className="eyebrow">Challenges</p>
        <h1 className="heading" tabIndex={-1}>
          Today's challenges
        </h1>
        <p className="muted max-w-2xl">One daily challenge for everyone, your own mistakes to fix, a clue puzzle to crack and the global leaderboard.</p>
      </header>
      {today.error ? (
        <ErrorState title="Challenges could not be loaded" message={today.error} retry={today.reload} />
      ) : !today.data ? (
        <div className="home-today">
          {[0, 1, 2].map((index) => (
            <div key={index} className="home-skeleton-card" aria-hidden={index > 0 || undefined}>
              <Skeleton lines={4} label="Loading challenges…" />
            </div>
          ))}
        </div>
      ) : (
        <div className="home-today">
          <DailyCard status={today.data.daily} headingLevel={2} />
          <ReviewCard summary={today.data.review} headingLevel={2} />
          <EliminationCard puzzles={today.data.elimination} />
        </div>
      )}
      <section className="home-section" aria-labelledby="challenges-leaderboard">
        <div className="home-section-head">
          <h2 id="challenges-leaderboard" className="home-section-title">
            Leaderboard
          </h2>
          <div className="ui-segment" role="group" aria-label="Time period">
            {periods.map((item) => (
              <button key={item.id} type="button" aria-pressed={period === item.id} onClick={() => setPeriod(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <p className="muted text-sm">{periodNote(period)}</p>
        <div className="home-panel home-board-panel">
          {board.error ? (
            <ErrorState title="The leaderboard could not be loaded" message={board.error} retry={board.reload} />
          ) : !board.data ? (
            <Skeleton lines={6} label="Loading the leaderboard…" />
          ) : (
            <LeaderboardBody board={board.data} />
          )}
        </div>
      </section>
    </div>
  );
}

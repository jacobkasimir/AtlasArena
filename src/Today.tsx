// Cards for the daily challenge, the mistake review and achievements (Home and /challenges).
// All three are online-only: in the demo the loaders return null and the cards explain why.
import { useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "./api";
import type { Achievement, DailyStatus, ReviewSummary } from "./domain";
import { avatars } from "./domain";
import { Meter } from "./setup-ui";
import { Icon, IconTile, games } from "./icons";
import { Badge } from "./Achievements";
import { StatGrid, StreakBadge, type StatTileProps } from "./ui";
import "./styles/home.css";

export const ONLINE_ONLY_TEXT = "Available with an online account – not in the local demo.";

type HeadingLevel = 2 | 3;

function CardHead({ id, game, title, text, level, kicker, aside }: {
  id: string; game: "daily" | "review" | "achievements"; title: string; text: string; level: HeadingLevel; kicker?: string; aside?: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <header className="home-card-head">
      <IconTile name={games[game].icon} tone={games[game].tone} size="lg" />
      <div className="home-card-titles">
        {kicker && <p className="home-card-kicker">{kicker}</p>}
        <Heading id={id} className="home-card-title">{title}</Heading>
        <p className="home-card-text">{text}</p>
      </div>
      {aside}
    </header>
  );
}

function dayLabel(day: string) {
  const date = new Date(`${day}T12:00:00`);
  return Number.isNaN(date.getTime()) ? "Today" : `Today · ${date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`;
}

/** XP tiles of a finished daily challenge – only the amounts the server reported. */
export function dailyXpTiles(status: DailyStatus): StatTileProps[] {
  const xp = status.xp;
  if (!xp) return [];
  const tiles: StatTileProps[] = [];
  if (typeof xp.quiz === "number") tiles.push({ label: "Quiz XP", value: `+${xp.quiz.toLocaleString("en-US")}` });
  if (typeof xp.bonus === "number" && xp.bonus > 0) tiles.push({ label: "Daily bonus", value: `+${xp.bonus.toLocaleString("en-US")} XP` });
  return tiles;
}

/** The bonus the server says finishing today's challenge pays (hidden when it reports none). */
function BonusNote({ status }: { status: DailyStatus }) {
  const bonus = status.xp?.bonusIfCompleted;
  if (typeof bonus !== "number" || bonus <= 0) return null;
  return (
    <p className="home-card-bonus">
      <Icon name="zap" size={16} /> <strong className="num">+{bonus.toLocaleString("en-US")} XP</strong> daily bonus when you finish
    </p>
  );
}

export function DailyCard({ status, headingLevel = 3 }: { status: DailyStatus | null; headingLevel?: HeadingLevel }) {
  const navigate = useNavigate();
  const id = useId();
  const boardId = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showBoard, setShowBoard] = useState(false);
  async function start() {
    setBusy(true);
    setMessage("");
    try {
      const view = await api.dailyStart();
      navigate(`/play/${view.id}`);
    } catch (cause) {
      const text = (cause as Error).message;
      setMessage(text.includes("DAILY_NOT_ENOUGH") ? "Not enough published questions for today's challenge yet." : text);
      setBusy(false);
    }
  }
  const done = status?.state === "completed";
  const playing = status && status.sessionId && !done && status.state !== "abandoned";
  const streak = status ? (
    <span className="home-card-streak" title={`Best streak: ${status.streak.best} days`}>
      {status.streak.current > 0 ? (
        <StreakBadge streak={status.streak.current} min={1} text={(n) => `${n}-day streak`} best={status.streak.best} />
      ) : (
        <span className="home-card-streak-empty">No streak yet</span>
      )}
      {status.streak.best > 0 && <small>Best {status.streak.best}</small>}
    </span>
  ) : null;
  return (
    <article className="home-card is-daily tone-daily" aria-labelledby={id}>
      <CardHead
        id={id}
        game="daily"
        level={headingLevel}
        title="Daily challenge"
        kicker={status ? dayLabel(status.day) : undefined}
        text="10 questions – the same for everyone today. One try."
        aside={streak}
      />
      {!status ? (
        <p className="home-card-note">{ONLINE_ONLY_TEXT}</p>
      ) : !status.available ? (
        <p className="home-card-note">Not enough published questions for a daily challenge yet.</p>
      ) : done ? (
        <>
          <StatGrid
            label="Your daily result"
            className="home-card-stats"
            tiles={[
              { label: "Points", value: status.score?.toLocaleString("en-US") ?? null },
              { label: "Correct", value: status.correct === null ? null : `${status.correct}/10` },
              { label: "Rank", value: status.rank ? `#${status.rank}` : null, hint: `of ${status.players}` },
              ...dailyXpTiles(status),
            ]}
          />
          <button type="button" className="secondary" aria-expanded={showBoard} aria-controls={boardId} onClick={() => setShowBoard((open) => !open)}>
            <Icon name="podium" size={16} /> {showBoard ? "Hide" : "Show"} today's top 10
          </button>
          {showBoard && (
            <ol id={boardId} className="home-board" aria-label="Today's top 10">
              {status.top.map((row) => (
                <li key={row.rank} className={row.isYou ? "is-you" : undefined}>
                  <span className="home-board-rank num">#{row.rank}</span>
                  <span aria-hidden="true">{avatars[row.avatar] ?? "🌍"}</span>
                  <span className="home-board-name">{row.username}{row.isYou ? " (you)" : ""}</span>
                  <strong className="num">{row.score.toLocaleString("en-US")}</strong>
                </li>
              ))}
            </ol>
          )}
          <p className="home-card-note">Come back tomorrow for a new set{status.streak.current ? " and keep your streak going" : ""}.</p>
        </>
      ) : playing ? (
        <div className="home-card-actions">
          <Link className="primary btn-lg btn-tone" to={`/play/${status.sessionId}`}>
            <Icon name="play" size={18} /> Continue today's challenge
          </Link>
          <BonusNote status={status} />
        </div>
      ) : (
        <div className="home-card-actions">
          <button type="button" className="primary btn-lg btn-tone" disabled={busy} onClick={() => void start()}>
            <Icon name="play" size={18} /> {busy ? "Preparing…" : "Play today's challenge"}
          </button>
          <p className="home-card-note">
            {status.players ? `${status.players} ${status.players === 1 ? "player has" : "players have"} played today.` : "Be the first to play today."}
          </p>
          <BonusNote status={status} />
        </div>
      )}
      {message && <p className="error text-sm" role="alert">{message}</p>}
    </article>
  );
}

export function ReviewCard({ summary, headingLevel = 3 }: { summary: ReviewSummary | null; headingLevel?: HeadingLevel }) {
  const id = useId();
  return (
    <article className="home-card tone-review" aria-labelledby={id}>
      <CardHead id={id} game="review" level={headingLevel} title="Review my mistakes" text="Get them right once and they're cleared for good." />
      {!summary ? (
        <p className="home-card-note">{ONLINE_ONLY_TEXT}</p>
      ) : summary.open > 0 ? (
        <>
          <StatGrid
            label="Your mistakes"
            className="home-card-stats"
            tiles={[
              { label: "Open", value: summary.open.toLocaleString("en-US") },
              { label: "Cleared", value: summary.cleared.toLocaleString("en-US") },
            ]}
          />
          <div className="home-card-actions">
            <Link className="primary btn-tone" to="/review">
              {summary.activeId ? "Continue review →" : `Review ${Math.min(10, summary.open)} mistakes →`}
            </Link>
          </div>
        </>
      ) : (
        <p className="home-card-note">No open mistakes{summary.cleared ? ` – ${summary.cleared} cleared so far` : ""}. Play a round and come back.</p>
      )}
    </article>
  );
}

export function AchievementsCard({ achievements, headingLevel = 3 }: { achievements: Achievement[] | null; headingLevel?: HeadingLevel }) {
  const id = useId();
  const earned = achievements?.filter((item) => item.earned) ?? [];
  const next = (achievements ?? [])
    .filter((item) => !item.earned)
    .sort((a, b) => b.current / b.target - a.current / a.target)
    .slice(0, 2);
  return (
    <article className="home-card tone-awards" aria-labelledby={id}>
      <CardHead
        id={id}
        game="achievements"
        level={headingLevel}
        title="Achievements"
        text={achievements ? `${earned.length} of ${achievements.length} badges earned` : "Badges for milestones in every game."}
      />
      {!achievements ? (
        <p className="home-card-note">{ONLINE_ONLY_TEXT}</p>
      ) : (
        <>
          {earned.length > 0 && (
            <p className="home-badges" aria-label={`Earned badges: ${earned.map((item) => item.title).join(", ")}`}>
              {earned.slice(-8).map((item) => <Badge key={item.id} item={item} size="sm" />)}
              {earned.length > 8 && <span className="home-badges-more">+{earned.length - 8}</span>}
            </p>
          )}
          {next.map((item) => (
            <div key={item.id} className="home-next">
              <Badge item={item} size="sm" />
              <div>
                <strong>{item.title}</strong>
                <Meter done={item.current} total={item.target} label={`${item.current} of ${item.target}`} />
              </div>
              <small className="num">{item.current}/{item.target}</small>
            </div>
          ))}
          <Link className="text-link" to="/achievements">All badges →</Link>
        </>
      )}
    </article>
  );
}

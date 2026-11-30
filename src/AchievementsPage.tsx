// Achievements page (/achievements): every badge with tiers, progress, "Next up" and details.
// Online only: the demo explains why. Progress is counted on the server (arena_achievements).
import { Link } from "react-router-dom";
import { api, DEMO_UNAVAILABLE } from "./api";
import { AchievementsGrid } from "./Achievements";
import { useLoad } from "./components";
import { EmptyState, ErrorState, Skeleton } from "./ui";
import "./styles/progress.css";

export default function AchievementsPage() {
  const { data, error, reload } = useLoad(() => api.achievements());
  const onlineOnly = error.startsWith(DEMO_UNAVAILABLE);
  return (
    <div className="progress-page achievements-page">
      <header className="ui-page-head">
        <p className="eyebrow">Achievements</p>
        <h1 className="heading" tabIndex={-1}>
          Your badges
        </h1>
        <p className="muted max-w-2xl">
          Badges unlock in four tiers – bronze, silver, gold and platinum – as you play. Pick a badge to see what it
          takes.
        </p>
      </header>
      {onlineOnly ? (
        <EmptyState
          icon="lock"
          title="Achievements need an online account"
          action={
            <Link className="primary" to="/games">
              Play a game
            </Link>
          }
        >
          The local demo keeps progress in this browser only, so badges aren't awarded here. Sign in to collect them.
        </EmptyState>
      ) : error ? (
        <ErrorState title="Couldn't load your badges" message={error} retry={reload} />
      ) : !data ? (
        <Skeleton lines={6} label="Loading your badges…" />
      ) : (
        <AchievementsGrid achievements={Array.isArray(data) ? data : []} />
      )}
    </div>
  );
}

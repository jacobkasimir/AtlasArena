import { FormEvent, useRef, useState } from "react";
import { Icon } from "./icons";
import { Link, Navigate, useLocation, useOutletContext } from "react-router-dom";
import { api, isDemo } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import { avatarLabels, avatars, categories, countryFlagAvatarCount } from "./domain";
import { levelProgress } from "./progression";
import { accuracy, modeNames } from "./quiz-meta";
import { LevelBadge, XpBar } from "./ui";
import "./styles/progress.css";

import { AccountActions, GuestSessionRecovery, authMessage } from "./Auth";

/** Daily streak (online only) and leaderboard rank for the player card. Failures just hide the chips. */
async function loadStanding(): Promise<{ streak: number | null; rank: number | null; players: number }> {
  const [daily, board] = await Promise.all([
    isDemo ? Promise.resolve(null) : api.dailyStatus().catch(() => null),
    api.leaderboard("all").catch(() => null),
  ]);
  return {
    streak: daily ? daily.streak.current : null,
    rank: board?.currentRank ?? null,
    players: board?.totalPlayers ?? 0,
  };
}

function PlayerCard({ username, avatar, xp, games, correct, incorrect }: {
  username: string; avatar: number; xp: number; games: number; correct: number; incorrect: number;
}) {
  const standing = useLoad(loadStanding);
  const progress = levelProgress(xp);
  return (
    <section className="progress-player" aria-labelledby="player-card-title">
      <div className="progress-player-id">
        <span className="progress-player-avatar" aria-hidden="true">
          {avatars[avatar] ?? avatars[0]}
        </span>
        <div className="min-w-0">
          <p className="eyebrow">{isDemo ? "Local demo" : "Personal explorer"}</p>
          <h2 id="player-card-title" className="progress-player-name">
            {username}
          </h2>
          <p className="muted text-sm num">
            Level {progress.level} · {xp.toLocaleString("en-US")} XP
          </p>
        </div>
        <LevelBadge xp={xp} size="lg" />
      </div>
      <XpBar xp={xp} />
      <ul className="progress-player-chips" aria-label="Streak, rank and games">
        {!isDemo && (
          <li title="Days in a row with a finished daily challenge">
            <Icon name="flame" size={15} />
            {standing.data?.streak != null ? (
              <><strong className="num">{standing.data.streak}</strong> day streak</>
            ) : (
              "Daily streak —"
            )}
          </li>
        )}
        <li title="All-time XP ranking">
          <Icon name="podium" size={15} />
          {standing.data?.rank ? (
            <>Rank <strong className="num">#{standing.data.rank}</strong> of {standing.data.players.toLocaleString("en-US")}</>
          ) : standing.data ? (
            "Not ranked yet"
          ) : (
            "Rank —"
          )}
        </li>
        <li>
          <Icon name="gamepad" size={15} />
          <strong className="num">{games.toLocaleString("en-US")}</strong> quiz games · {accuracy(correct, incorrect)} accuracy
        </li>
      </ul>
      <nav className="progress-player-links" aria-label="Your progress">
        <Link className="secondary" to="/statistics">
          <Icon name="chart" size={16} /> Statistics
        </Link>
        <Link className="secondary" to="/achievements">
          <Icon name="medal" size={16} /> Achievements
        </Link>
        <Link className="text-link" to="/statistics#xp-rules">
          How XP works
        </Link>
      </nav>
    </section>
  );
}

export function AvatarPicker({ value }: { value: number }) {
  const initial = Number.isInteger(value) && value >= 0 && value < avatars.length ? value : 0;
  const [selected, setSelected] = useState(initial);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  function choose(index: number) {
    setSelected(index);
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  }
  return (
    <div className="avatar-picker">
      <input type="hidden" name="avatar" value={selected} />
      <button
        ref={triggerRef}
        type="button"
        className="avatar-picker-trigger"
        aria-expanded={open}
        aria-controls="avatar-picker-options"
        aria-label={`Choose avatar. Current selection: ${avatarLabels[selected]}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="avatar-picker-trigger-emoji" aria-hidden="true">
          {avatars[selected]}
        </span>
        <span className="avatar-picker-trigger-copy">
          <small>Selected avatar</small>
          <strong>{avatarLabels[selected]}</strong>
        </span>
        <span className="avatar-picker-trigger-count">{avatars.length} options</span>
        <span className={`avatar-picker-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="avatar-picker-panel">
          <p className="avatar-picker-panel-label">
            Choose an avatar <span>{countryFlagAvatarCount} country flags</span>
          </p>
          <div
            className="avatar-picker-grid"
            id="avatar-picker-options"
            role="radiogroup"
            aria-label="Choose an avatar"
          >
            {avatars.map((avatar, index) => (
              <label key={index} className="player-avatar-choice" title={avatarLabels[index]}>
                <input
                  type="radio"
                  name="avatar-picker-choice"
                  value={index}
                  checked={selected === index}
                  onChange={() => choose(index)}
                  aria-label={avatarLabels[index]}
                />
                <span aria-hidden="true">{avatar}</span>
                <span className="sr-only">{avatarLabels[index]}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
export function ProfilePage() {
  // "How XP works" moved to the statistics page; old links (/profile#xp-rules) keep working.
  const { hash } = useLocation();
  if (hash === "#xp-rules") return <Navigate to="/statistics#xp-rules" replace />;
  return <ProfileBody />;
}

function ProfileBody() {
  const { onProfileUpdated } = useOutletContext<{ onProfileUpdated: (username: string, avatar: number) => void }>();
  const [offset, setOffset] = useState(0);
  const { data, error, reload } = useLoad(() => api.dashboard(offset), offset);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  if (!data)
    return error ? (
      <>
        <ErrorBox message={error} retry={reload} />
        {error.includes("AUTH_REQUIRED") && <GuestSessionRecovery retry={reload} />}
      </>
    ) : (
      <Loading />
    );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(e.currentTarget);
    try {
      const username = String(form.get("username"));
      const avatar = Number(form.get("avatar"));
      await api.saveProfile({
        username,
        avatar,
        favorites: form.getAll("favorites").map(String),
      });
      onProfileUpdated(username, avatar);
      setMessage("Profile saved.");
      reload();
    } catch (e) {
      setMessage(authMessage((e as Error).message));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="profile-shell">
      <div className="page-intro">
        <div>
          <p className="eyebrow">YOUR ATLAS</p>
          <h1 tabIndex={-1} className="heading mt-2">
            Your explorer profile
          </h1>
        </div>
        <p className="muted">Your identity, level and recent quiz games.</p>
      </div>
      <div className="profile-layout mt-6">
        <form className="card profile-form space-y-5" onSubmit={save} key={data.profile.username}>
          <label>
            Username
            <input
              name="username"
              required
              minLength={2}
              maxLength={24}
              pattern="[A-Za-z0-9 _\-]+"
              defaultValue={data.profile.username}
            />
          </label>
          <fieldset>
            <legend className="mb-3">Choose an avatar</legend>
            <AvatarPicker value={data.profile.avatar} />
          </fieldset>
          <fieldset>
            <legend className="mb-3">Favorite topics</legend>
            <div className="player-favorite-grid">
              {categories.map((c) => (
                <label className="player-favorite-choice" key={c}>
                  <input
                    type="checkbox"
                    name="favorites"
                    value={c}
                    defaultChecked={data.profile.favorites.includes(c)}
                  />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="primary" disabled={saving}>
            Save profile
          </button>
          <p role="status">{message}</p>
        </form>
        <div className="card profile-summary">
          <PlayerCard
            username={data.profile.username}
            avatar={data.profile.avatar}
            xp={data.profile.xp}
            games={data.totals?.games ?? 0}
            correct={data.totals?.correct ?? 0}
            incorrect={data.totals?.incorrect ?? 0}
          />
          <h3 className="font-bold mt-6 mb-2">Favorite topics</h3>
          <div className="profile-favorite-tags">
            {data.profile.favorites.length ? (
              data.profile.favorites.map((category) => <span key={category}>{category}</span>)
            ) : (
              <span className="muted">No favorite topics selected</span>
            )}
          </div>
          {!isDemo && <AccountActions />}
          {data.profile.admin && (
            <Link className="secondary mt-3" to="/admin">
              Content administration
            </Link>
          )}
        </div>
      </div>
      <div className="section-heading mt-9 mb-4">
        <div>
          <p className="eyebrow">YOUR JOURNEY</p>
          <h2 className="text-2xl font-bold mt-2">Recent quiz games</h2>
        </div>
        <span className="muted text-sm">{data.sessions.length} recent</span>
      </div>
      {!data.sessions.length && (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            <Icon name="gamepad" size={30} />
          </span>
          <h3 className="font-bold mt-3">Your first run is waiting</h3>
          <p className="muted mt-2">Complete an adventure and your latest results will appear here.</p>
          <Link className="primary mt-4" to="/home">
            Choose a challenge
          </Link>
        </div>
      )}
      <div className="session-list grid gap-2">
        {data.sessions.map((s) => (
          <div key={s.id} className="card flex flex-wrap justify-between gap-3">
            <div>
              <strong>{modeNames[s.mode]}</strong>
              <p className="muted text-sm">
                {new Date(s.createdAt).toLocaleString()} · {s.status}
              </p>
            </div>
            <span>{s.score} points</span>
            {s.status !== "abandoned" && (
              <Link className="secondary" to={`/${s.status === "completed" ? "results" : "play"}/${s.id}`}>
                {s.status === "completed" ? "Review" : "Resume"}
              </Link>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-3 mt-4">
        <button className="secondary" disabled={offset === 0} onClick={() => setOffset((n) => Math.max(0, n - 20))}>
          Previous
        </button>
        <button className="secondary" disabled={data.sessions.length < 20} onClick={() => setOffset((n) => n + 20)}>
          Next
        </button>
      </div>
    </div>
  );
}

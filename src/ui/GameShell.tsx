// Page frame for every play screen: one header row (game, mode, difficulty, pause / exit), one status row
// (progress, score, streak, lives, timer), the stage and an optional sidebar. Sets tone-<game>.
// Pause is only shown when the game really supports it (onPause) – never fake a pause.
import { ReactNode } from "react";
import { Icon, IconTile, games } from "../icons";
import { gameLabels, GameKey } from "./game-meta";
import { ProgressBar } from "./ProgressBar";
import { StreakBadge } from "./StreakBadge";
import { TimerBar, TimerBarProps } from "./TimerBar";

export type GameShellProps = {
  game: GameKey;
  /** Mode name, e.g. "Classic quiz" or "Flag → Country". Rendered as the page h1 unless `titleLevel` is 2. */
  mode: string;
  difficulty?: string;
  progress?: { done: number; total: number; label?: string };
  score?: ReactNode;
  scoreLabel?: string;
  streak?: number;
  timer?: TimerBarProps;
  lives?: { left: number; max: number };
  onPause?: () => void;
  paused?: boolean;
  pauseLabel?: string;
  onExit?: () => void;
  exitLabel?: string;
  /** Extra header actions (hint, skip…). */
  actions?: ReactNode;
  /** 1 = the mode name is the page h1 (default); 2 = the stage provides the h1. */
  titleLevel?: 1 | 2;
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
};

export function GameShell({
  game,
  mode,
  difficulty,
  progress,
  score,
  scoreLabel = "Score",
  streak,
  timer,
  lives,
  onPause,
  paused = false,
  pauseLabel,
  onExit,
  exitLabel = "Exit",
  actions,
  titleLevel = 1,
  children,
  aside,
  className = "",
}: GameShellProps) {
  const meta = games[game];
  const Title = titleLevel === 1 ? "h1" : "h2";
  const hasStatus = progress || score !== undefined || streak !== undefined || lives || timer;
  return (
    <div className={`ui-shell tone-${meta.tone} ${aside ? "has-aside" : ""} ${className}`.replace(/\s+/g, " ").trim()} data-paused={paused || undefined}>
      <header className="ui-shell-header">
        <div className="ui-shell-id">
          <IconTile name={meta.icon} tone={meta.tone} size="md" />
          <div className="min-w-0">
            <p className="ui-shell-game">{gameLabels[game]}</p>
            <Title className="ui-shell-mode" tabIndex={titleLevel === 1 ? -1 : undefined}>
              {mode}
            </Title>
          </div>
          {difficulty && <span className="ui-chip-static">{difficulty}</span>}
        </div>
        <div className="ui-shell-actions">
          {actions}
          {onPause && (
            <button type="button" className="secondary ui-shell-button" onClick={onPause} aria-pressed={paused}>
              <Icon name={paused ? "play" : "pause"} size={18} />
              {pauseLabel ?? (paused ? "Resume" : "Pause")}
            </button>
          )}
          {onExit && (
            <button type="button" className="secondary ui-shell-button" onClick={onExit}>
              <Icon name="close" size={18} />
              {exitLabel}
            </button>
          )}
        </div>
      </header>
      {hasStatus && (
        <div className="ui-shell-status">
          {progress && (
            <ProgressBar
              className="ui-shell-progress"
              value={progress.done}
              max={progress.total}
              label={progress.label ?? "Progress"}
              valueText={`${progress.done} of ${progress.total}`}
              variant="tone"
            />
          )}
          {score !== undefined && (
            <p className="ui-shell-score">
              <span className="ui-shell-score-label">{scoreLabel}</span>
              <strong className="num">{score}</strong>
            </p>
          )}
          {streak !== undefined && <StreakBadge streak={streak} />}
          {lives && (
            <p className="ui-shell-lives" aria-label={`${lives.left} of ${lives.max} lives left`}>
              {Array.from({ length: lives.max }, (_, i) => (
                <span key={i} className={i < lives.left ? "is-on" : "is-lost"} aria-hidden="true">
                  <Icon name="heart" size={18} />
                </span>
              ))}
            </p>
          )}
          {timer && <TimerBar {...timer} />}
        </div>
      )}
      <div className="ui-shell-body">
        <div className="ui-shell-stage">{children}</div>
        {aside && <aside className="ui-shell-aside">{aside}</aside>}
      </div>
    </div>
  );
}

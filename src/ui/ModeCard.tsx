// Game mode card: tone strip, icon, title, tagline, how-to, stats and a prominent Play button.
// The card itself is not a link: Play is the primary action, `secondary` an optional details link.
import { ReactNode, useId } from "react";
import { Link } from "react-router-dom";
import { Icon, IconTile, games } from "../icons";
import { GameKey } from "./game-meta";
import { StatGrid, StatTileProps } from "./Stat";

export type ModeCardProps = {
  game: GameKey;
  title: string;
  tagline: ReactNode;
  /** One line: what you actually do in a round. */
  howTo?: ReactNode;
  stats?: StatTileProps[];
  /** Honest difficulty note, e.g. "Easy · Medium · Hard · Expert". */
  difficulty?: ReactNode;
  to: string;
  /** Visible button text; screen readers hear "{playLabel} {title}". Default "Play". */
  playLabel?: string;
  secondary?: { to: string; label: string };
  /** Short note, e.g. "Online only". */
  badge?: ReactNode;
  headingLevel?: 2 | 3;
  /** Extra content under the stats (mode chips…). */
  children?: ReactNode;
  className?: string;
};

export function ModeCard({
  game,
  title,
  tagline,
  howTo,
  stats,
  difficulty,
  to,
  playLabel = "Play",
  secondary,
  badge,
  headingLevel = 3,
  children,
  className = "",
}: ModeCardProps) {
  const id = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const meta = games[game];
  return (
    <article className={`ui-mode-card tone-${meta.tone} ${className}`.trim()} aria-labelledby={id}>
      <div className="ui-mode-top">
        <IconTile name={meta.icon} tone={meta.tone} size="lg" />
        {badge && <span className="ui-mode-badge">{badge}</span>}
      </div>
      <Heading id={id} className="ui-mode-title">
        {title}
      </Heading>
      <p className="ui-mode-tagline">{tagline}</p>
      {howTo && <p className="ui-mode-howto">{howTo}</p>}
      {difficulty && (
        <p className="ui-mode-difficulty">
          <Icon name="layers" size={15} /> {difficulty}
        </p>
      )}
      {stats && stats.length > 0 && <StatGrid tiles={stats} label={`${title} statistics`} className="ui-mode-stats" />}
      {children}
      <div className="ui-mode-actions">
        <Link className="primary btn-tone" to={to}>
          <Icon name="play" size={16} />
          {playLabel}
          <span className="sr-only"> {title}</span>
        </Link>
        {secondary && (
          <Link className="text-link ui-mode-secondary" to={secondary.to}>
            {secondary.label}
          </Link>
        )}
      </div>
    </article>
  );
}

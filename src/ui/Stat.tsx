// Stat tiles: one label, one value (tabular numbers), optional icon, tone and hint. Missing values show "—".
import { ReactNode } from "react";
import { Icon, type IconName, type Tone } from "../icons";

export type StatTileProps = {
  label: string;
  value: ReactNode | null | undefined;
  icon?: IconName;
  tone?: Tone;
  hint?: ReactNode;
};

export function StatTile({ label, value, icon, tone = "neutral", hint }: StatTileProps) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className={`ui-stat tone-${tone}`}>
      <dt className="ui-stat-label">
        {icon && <Icon name={icon} size={16} />}
        {label}
      </dt>
      <dd className="ui-stat-value num">{empty ? <><span aria-hidden="true">—</span><span className="sr-only">No data yet</span></> : value}</dd>
      {hint && <dd className="ui-stat-hint">{hint}</dd>}
    </div>
  );
}

/** A responsive grid of StatTiles (a description list). Pass `tiles` or StatTile children. */
export function StatGrid({ tiles, children, label, className = "" }: { tiles?: StatTileProps[]; children?: ReactNode; label?: string; className?: string }) {
  return (
    <dl className={`ui-stat-grid ${className}`.trim()} aria-label={label}>
      {tiles?.map((tile) => <StatTile key={tile.label} {...tile} />)}
      {children}
    </dl>
  );
}

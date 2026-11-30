// Achievement badges: tiered hexagon badges and the full achievements view (summary, "Next up", category and
// status filters, cards with progress and a detail dialog). Progress and "earned" always come from the server
// (arena_achievements); nothing here decides whether a badge is earned.
import { useMemo, useRef, useState } from "react";
import type { Achievement, AchievementCategory, AchievementTier } from "./domain";
import { Icon, iconNames, type IconName } from "./icons";
import { ProgressBar } from "./ui";
import { useModalDialog } from "./useDialog";

export const tierNames: Record<AchievementTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
};
export const tiers: AchievementTier[] = ["bronze", "silver", "gold", "platinum"];

export const achievementCategories: { id: AchievementCategory; label: string }[] = [
  { id: "quiz", label: "Quiz" },
  { id: "progress", label: "Level" },
  { id: "daily", label: "Daily challenge" },
  { id: "flags", label: "Flags" },
  { id: "capitals", label: "Capitals" },
  { id: "recall", label: "Recall" },
  { id: "review", label: "Review" },
];

const categoryLabel = (id: AchievementCategory) =>
  achievementCategories.find((category) => category.id === id)?.label ?? "Other";

const iconOf = (name: string): IconName => ((iconNames as string[]).includes(name) ? (name as IconName) : "star");
// Older servers sent no tier or category; treat those badges as bronze quiz badges.
export const tierOf = (item: Achievement): AchievementTier => (tiers.includes(item.tier) ? item.tier : "bronze");
const categoryOf = (item: Achievement): AchievementCategory => item.category ?? "quiz";

/** 0–100, rounded down so an unearned badge never looks complete. Earned badges are 100. */
export function achievementPercent(item: Achievement): number {
  if (item.earned) return 100;
  if (!(item.target > 0)) return 0;
  return Math.min(99, Math.floor((Math.max(0, item.current) / item.target) * 100));
}

/**
 * The unearned badges closest to completion: highest share done first, then the smaller remaining gap,
 * then the lower tier. Badges without any progress come last.
 */
export function nextUp(achievements: Achievement[], count = 3): Achievement[] {
  const remaining = (item: Achievement) => Math.max(0, item.target - item.current);
  return achievements
    .filter((item) => !item.earned)
    .sort(
      (a, b) =>
        achievementPercent(b) - achievementPercent(a) ||
        remaining(a) - remaining(b) ||
        tiers.indexOf(tierOf(a)) - tiers.indexOf(tierOf(b)),
    )
    .slice(0, count);
}

export function Badge({ item, size = "md" }: { item: Achievement; size?: "sm" | "md" | "lg" }) {
  const px = size === "lg" ? 30 : size === "sm" ? 15 : 22;
  return (
    <span
      className={`badge badge-${size} tier-${tierOf(item)}${item.earned ? " is-earned" : " is-locked"}`}
      title={`${item.title} · ${tierNames[tierOf(item)]}`}
      aria-hidden="true"
    >
      <span className="badge-inner">
        <Icon name={iconOf(item.icon)} size={px} />
      </span>
    </span>
  );
}

const count = (value: number) => Math.max(0, value).toLocaleString("en-US");

function AchievementProgress({ item }: { item: Achievement }) {
  if (item.earned) {
    return (
      <span className="progress-earned">
        <Icon name="checkCircle" size={15} /> Earned
      </span>
    );
  }
  return (
    <ProgressBar
      value={Math.min(item.current, item.target)}
      max={item.target}
      label={`${item.title} progress`}
      hideLabel
      size="sm"
      valueText={`${count(Math.min(item.current, item.target))} of ${count(item.target)}`}
    />
  );
}

/** One badge card; the whole card is a button that opens the detail dialog. */
function AchievementCard({ item, onOpen, compact = false }: { item: Achievement; onOpen: (item: Achievement) => void; compact?: boolean }) {
  const tier = tierOf(item);
  return (
    <button
      type="button"
      className={`progress-ach tier-${tier}${item.earned ? " is-earned" : " is-locked"}${compact ? " is-compact" : ""}`}
      onClick={() => onOpen(item)}
      aria-haspopup="dialog"
      aria-label={`${item.title}, ${tierNames[tier]}, ${item.earned ? "earned" : `${count(Math.min(item.current, item.target))} of ${count(item.target)}`}. Show details`}
    >
      <Badge item={item} size={compact ? "sm" : "md"} />
      <span className="progress-ach-body">
        <span className="progress-ach-head">
          <strong>{item.title}</strong>
          <span className="progress-tier-pill">{tierNames[tier]}</span>
        </span>
        {!compact && <span className="progress-ach-text">{item.description}</span>}
        <span className="progress-ach-meter" aria-hidden="true">
          {item.earned ? (
            <span className="progress-earned">
              <Icon name="checkCircle" size={14} /> Earned
            </span>
          ) : (
            <>
              <span className="progress-mini">
                <span style={{ width: `${achievementPercent(item)}%` }} />
              </span>
              <span className="num">
                {count(Math.min(item.current, item.target))} / {count(item.target)}
              </span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}

function AchievementDialog({ item, onClose }: { item: Achievement; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useModalDialog(true, ref, onClose, { initialFocus: ".progress-dialog-close" });
  const tier = tierOf(item);
  const left = Math.max(0, item.target - item.current);
  return (
    <div
      className="ui-dialog-backdrop progress-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="achievement-dialog-title"
        aria-describedby="achievement-dialog-text"
        className={`card ui-dialog progress-dialog tier-${tier}`}
      >
        <div className="progress-dialog-head">
          <Badge item={item} size="lg" />
          <div>
            <p className="eyebrow">
              {categoryLabel(categoryOf(item))} · {tierNames[tier]}
            </p>
            <h2 id="achievement-dialog-title">{item.title}</h2>
          </div>
        </div>
        <p id="achievement-dialog-text">{item.description}</p>
        <AchievementProgress item={item} />
        <p className="muted text-sm">
          {item.earned
            ? "You have earned this badge."
            : `${count(left)} to go. Progress is counted on the server when you finish a round.`}
        </p>
        <div className="ui-dialog-actions">
          <button type="button" className="secondary progress-dialog-close" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  );
}

type StatusFilter = "all" | "earned" | "open";

export function AchievementsGrid({ achievements }: { achievements: Achievement[] }) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState<AchievementCategory | "all">("all");
  const [open, setOpen] = useState<Achievement | null>(null);

  const earned = achievements.filter((item) => item.earned).length;
  const upcoming = useMemo(() => nextUp(achievements), [achievements]);
  const presentCategories = achievementCategories.filter((entry) =>
    achievements.some((item) => categoryOf(item) === entry.id),
  );
  const visible = achievements.filter(
    (item) =>
      (category === "all" || categoryOf(item) === category) &&
      (status === "all" || (status === "earned" ? item.earned : !item.earned)),
  );
  const groups = achievementCategories
    .map((entry) => ({ ...entry, items: visible.filter((item) => categoryOf(item) === entry.id) }))
    .filter((group) => group.items.length > 0);

  if (achievements.length === 0) {
    return <p className="muted">No badges are available yet.</p>;
  }

  return (
    <div className="progress-achievements">
      <section className="progress-panel progress-ach-summary" aria-label="Badge summary">
        <div className="progress-ach-total">
          <p className="progress-big num">
            {earned}
            <span> / {achievements.length}</span>
          </p>
          <p className="muted">badges earned</p>
          <ProgressBar
            value={earned}
            max={achievements.length}
            label="Badges earned"
            valueText={`${earned} of ${achievements.length} badges earned`}
          />
        </div>
        <ul className="progress-medals" aria-label="Badges by tier">
          {tiers.map((tier) => {
            const all = achievements.filter((item) => tierOf(item) === tier);
            const done = all.filter((item) => item.earned).length;
            return (
              <li key={tier} className={`progress-medal tier-${tier}${done > 0 ? " has-earned" : ""}`}>
                <span className="progress-medal-disc" aria-hidden="true">
                  <Icon name="medal" size={22} />
                </span>
                <span className="progress-medal-name">{tierNames[tier]}</span>
                <strong className="num">
                  {done}/{all.length}
                </strong>
              </li>
            );
          })}
        </ul>
      </section>

      {upcoming.length > 0 && (
        <section className="progress-section" aria-labelledby="next-up-title">
          <h2 id="next-up-title" className="progress-h2">
            Next up
          </h2>
          <p className="muted text-sm">The badges you are closest to.</p>
          <ul className="progress-next">
            {upcoming.map((item) => (
              <li key={item.id}>
                <AchievementCard item={item} onOpen={setOpen} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="progress-section" aria-labelledby="all-badges-title">
        <h2 id="all-badges-title" className="progress-h2">
          All badges
        </h2>
        <div className="progress-filters">
          <div className="chips" role="group" aria-label="Category">
            <button type="button" className="chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>
              All categories <span>{achievements.length}</span>
            </button>
            {presentCategories.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="chip"
                aria-pressed={category === entry.id}
                onClick={() => setCategory(entry.id)}
              >
                {entry.label} <span>{achievements.filter((item) => categoryOf(item) === entry.id).length}</span>
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Show badges">
            {(
              [
                ["all", "All"],
                ["earned", "Earned"],
                ["open", "Still to earn"],
              ] as [StatusFilter, string][]
            ).map(([id, label]) => (
              <button key={id} type="button" className="chip" aria-pressed={status === id} onClick={() => setStatus(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" role="status">
          {visible.length} badges shown
        </p>
        {groups.length === 0 && (
          <p className="muted mt-4">
            {status === "earned" ? "No badges here yet – finish a game to earn your first." : "Every badge here is earned. Impressive!"}
          </p>
        )}
        {groups.map((group) => (
          <section key={group.id} className="progress-ach-group" aria-label={group.label}>
            <h3>
              {group.label}
              <span className="num">
                {group.items.filter((item) => item.earned).length}/{group.items.length}
              </span>
            </h3>
            <ul className="progress-ach-grid">
              {group.items.map((item) => (
                <li key={item.id}>
                  <AchievementCard item={item} onOpen={setOpen} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>

      {open && <AchievementDialog item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

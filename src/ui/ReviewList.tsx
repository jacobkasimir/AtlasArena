// Results review: mistakes first, filter "Missed / All". Each row shows the prompt, the player's answer and
// the right answer, with icon + word (never colour alone).
import { ReactNode, useId, useMemo, useState } from "react";
import { Icon } from "../icons";

export type ReviewItem = {
  id: string;
  prompt: ReactNode;
  /** "correct" | "incorrect" | "skipped". */
  outcome: "correct" | "incorrect" | "skipped";
  yourAnswer?: ReactNode;
  correctAnswer?: ReactNode;
  /** Explanation, source link, admin actions… */
  detail?: ReactNode;
  /** Flag image or icon at the start of the row. */
  media?: ReactNode;
};

export type ReviewListProps = {
  items: ReviewItem[];
  title?: string;
  /** Initial filter; "missed" falls back to "all" when nothing was missed. Default "missed". */
  initialFilter?: "missed" | "all";
  className?: string;
};

const outcomeWord = { correct: "Correct", incorrect: "Missed", skipped: "Skipped" } as const;

/** Mistakes (incorrect, then skipped) before correct answers; stable inside each group. */
export function sortMistakesFirst<T extends { outcome: ReviewItem["outcome"] }>(items: T[]): T[] {
  const rank = { incorrect: 0, skipped: 1, correct: 2 } as const;
  return items.map((item, i) => ({ item, i })).sort((a, b) => rank[a.item.outcome] - rank[b.item.outcome] || a.i - b.i).map(({ item }) => item);
}

export function ReviewList({ items, title = "Your answer review", initialFilter = "missed", className = "" }: ReviewListProps) {
  const headingId = useId();
  const missed = items.filter((item) => item.outcome !== "correct").length;
  const [filter, setFilter] = useState<"missed" | "all">(initialFilter === "missed" && missed > 0 ? "missed" : "all");
  const shown = useMemo(() => {
    const sorted = sortMistakesFirst(items);
    return filter === "missed" ? sorted.filter((item) => item.outcome !== "correct") : sorted;
  }, [items, filter]);
  return (
    <section className={`ui-review ${className}`.trim()} aria-labelledby={headingId}>
      <div className="ui-review-head">
        <h2 id={headingId} className="ui-review-title">
          {title}
        </h2>
        <div className="ui-segment" role="group" aria-label="Show answers">
          <button type="button" aria-pressed={filter === "missed"} disabled={missed === 0} onClick={() => setFilter("missed")}>
            Missed <span className="num">{missed}</span>
          </button>
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All <span className="num">{items.length}</span>
          </button>
        </div>
      </div>
      {missed === 0 && items.length > 0 && (
        <p className="ui-review-perfect">
          <Icon name="sparkles" size={18} /> No mistakes – every answer was right.
        </p>
      )}
      <ol className="ui-review-list">
        {shown.map((item) => (
          <li key={item.id} className="ui-review-row" data-outcome={item.outcome}>
            <span className="ui-review-mark">
              <Icon name={item.outcome === "correct" ? "checkCircle" : item.outcome === "skipped" ? "skip" : "xCircle"} size={20} />
              <span className="ui-review-word">{outcomeWord[item.outcome]}</span>
            </span>
            {item.media && <span className="ui-review-media">{item.media}</span>}
            <div className="ui-review-body">
              <p className="ui-review-prompt">{item.prompt}</p>
              {item.outcome !== "correct" && item.yourAnswer !== undefined && (
                <p className="ui-review-yours">Your answer: {item.yourAnswer}</p>
              )}
              {item.correctAnswer !== undefined && (
                <p className="ui-review-right">
                  Correct answer: <strong>{item.correctAnswer}</strong>
                </p>
              )}
              {item.detail && <div className="ui-review-detail">{item.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

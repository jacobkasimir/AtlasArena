// Results review: mistakes first, filter "Missed / All", and a round strip (one dot per question, in play order)
// that jumps to an answer. A mistake shows "Your answer" next to "Correct answer", then "Why" (the explanation)
// and links to learn more. Correct answers are compact. State is always icon + word, never colour alone.
import { ReactNode, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { AnswerLink } from "../answer-links";
import { Icon, type IconName } from "../icons";

export type ReviewItem = {
  id: string;
  prompt: ReactNode;
  /** "correct" | "incorrect" | "skipped". */
  outcome: "correct" | "incorrect" | "skipped";
  yourAnswer?: ReactNode;
  correctAnswer?: ReactNode;
  /** "Why" text under the answers. */
  explanation?: ReactNode;
  /** Atlas / learn more / source links for the right answer. */
  links?: AnswerLink[];
  /** Small facts in the card header, e.g. "+120 pts · 3.4 s". */
  meta?: ReactNode;
  /** Anything else (admin actions…). */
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
const outcomeIcon: Record<ReviewItem["outcome"], IconName> = { correct: "checkCircle", incorrect: "xCircle", skipped: "skip" };
const linkIcon: Record<AnswerLink["kind"], IconName> = { atlas: "map", learn: "book", source: "info" };

/** Mistakes (incorrect, then skipped) before correct answers; stable inside each group. */
export function sortMistakesFirst<T extends { outcome: ReviewItem["outcome"] }>(items: T[]): T[] {
  const rank = { incorrect: 0, skipped: 1, correct: 2 } as const;
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rank[a.item.outcome] - rank[b.item.outcome] || a.i - b.i)
    .map(({ item }) => item);
}

/** One link chip; internal routes stay in the app, external ones open a new tab. */
export function AnswerLinkChip({ link, className = "ui-link-chip" }: { link: AnswerLink; className?: string }) {
  const content = (
    <>
      <Icon name={linkIcon[link.kind]} size={16} />
      <span>{link.label}</span>
      {link.external && (
        <>
          <span aria-hidden="true" className="ui-link-chip-out">
            ↗
          </span>
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      )}
    </>
  );
  return link.external ? (
    <a className={className} href={link.href} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  ) : (
    <Link className={className} to={link.href}>
      {content}
    </Link>
  );
}

export function ReviewList({ items, title = "Your answer review", initialFilter = "missed", className = "" }: ReviewListProps) {
  const headingId = useId();
  const rowPrefix = useId();
  const missed = items.filter((item) => item.outcome !== "correct").length;
  const [filter, setFilter] = useState<"missed" | "all">(initialFilter === "missed" && missed > 0 ? "missed" : "all");
  const shown = useMemo(() => {
    const sorted = sortMistakesFirst(items);
    return filter === "missed" ? sorted.filter((item) => item.outcome !== "correct") : sorted;
  }, [items, filter]);
  const rowId = (index: number) => `${rowPrefix}-${index}`;

  function jumpTo(index: number) {
    const item = items[index];
    if (filter === "missed" && item.outcome === "correct") setFilter("all");
    // After a filter change the row renders on the next frame.
    window.requestAnimationFrame(() => {
      const row = document.getElementById(rowId(index));
      row?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      row?.focus({ preventScroll: true });
    });
  }

  return (
    <section className={`ui-review ${className}`.trim()} aria-labelledby={headingId}>
      <div className="ui-review-head">
        <div className="ui-review-heading">
          <h2 id={headingId} className="ui-review-title">
            {title}
          </h2>
          {items.length > 0 && (
            <p className="ui-review-sub">
              {missed > 0 ? (
                <>
                  <strong className="num">{missed}</strong> to learn from ·{" "}
                </>
              ) : null}
              <span className="num">{items.length - missed}</span> correct
            </p>
          )}
        </div>
        <div className="ui-segment" role="group" aria-label="Show answers">
          <button type="button" aria-pressed={filter === "missed"} disabled={missed === 0} onClick={() => setFilter("missed")}>
            Missed <span className="num">{missed}</span>
          </button>
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All <span className="num">{items.length}</span>
          </button>
        </div>
      </div>

      {items.length > 1 && (
        <div className="ui-review-strip" role="group" aria-label="Jump to an answer">
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className="ui-review-dot num"
              data-outcome={item.outcome}
              onClick={() => jumpTo(index)}
              aria-label={`Question ${index + 1}: ${outcomeWord[item.outcome]}`}
              title={`Question ${index + 1}: ${outcomeWord[item.outcome]}`}
            >
              <span aria-hidden="true">{index + 1}</span>
            </button>
          ))}
        </div>
      )}

      {missed === 0 && items.length > 0 && (
        <p className="ui-review-perfect">
          <Icon name="sparkles" size={18} /> No mistakes – every answer was right.
        </p>
      )}

      <ol className="ui-review-list">
        {shown.map((item) => {
          const index = items.indexOf(item);
          const wrong = item.outcome !== "correct";
          return (
            <li key={item.id} id={rowId(index)} tabIndex={-1} className="ui-review-row" data-outcome={item.outcome}>
              <div className="ui-review-top">
                <span className="ui-review-mark">
                  <Icon name={outcomeIcon[item.outcome]} size={16} />
                  <span className="ui-review-word">{outcomeWord[item.outcome]}</span>
                </span>
                {item.meta && <span className="ui-review-meta">{item.meta}</span>}
              </div>
              <div className="ui-review-main">
                {item.media && <span className="ui-review-media">{item.media}</span>}
                <p className="ui-review-prompt">{item.prompt}</p>
              </div>

              {wrong && (item.yourAnswer !== undefined || item.correctAnswer !== undefined) ? (
                <div className="ui-review-compare">
                  {item.yourAnswer !== undefined && (
                    <p className="ui-review-answer is-yours">
                      <span className="ui-review-answer-label">
                        <Icon name="xCircle" size={15} /> Your answer
                      </span>
                      <span className="ui-review-answer-value">{item.yourAnswer}</span>
                    </p>
                  )}
                  {item.correctAnswer !== undefined && (
                    <p className="ui-review-answer is-right">
                      <span className="ui-review-answer-label">
                        <Icon name="checkCircle" size={15} /> Correct answer
                      </span>
                      <strong className="ui-review-answer-value">{item.correctAnswer}</strong>
                    </p>
                  )}
                </div>
              ) : (
                item.correctAnswer !== undefined && (
                  <p className="ui-review-right">
                    <span className="sr-only">Correct answer: </span>
                    <Icon name="checkCircle" size={16} />
                    <strong>{item.correctAnswer}</strong>
                  </p>
                )
              )}

              {wrong ? (
                <ReviewExtras item={item} />
              ) : (
                Boolean(item.explanation || item.links?.length) && (
                  <details className="ui-review-more">
                    <summary>Explanation and links</summary>
                    <ReviewExtras item={item} />
                  </details>
                )
              )}
              {item.detail && <div className="ui-review-detail">{item.detail}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ReviewExtras({ item }: { item: ReviewItem }) {
  return (
    <>
      {item.explanation && (
        <div className="ui-review-why">
          <span className="ui-review-why-label">Why</span>
          <div>{item.explanation}</div>
        </div>
      )}
      {item.links && item.links.length > 0 && (
        <p className="ui-review-links">
          {item.links.map((link) => (
            <AnswerLinkChip key={link.kind} link={link} />
          ))}
        </p>
      )}
    </>
  );
}

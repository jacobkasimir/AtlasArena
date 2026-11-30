// Instant feedback after an answer: outcome (icon + word + colour), points, the right answer and the
// player's answer, an explanation slot and the Next action. Announced politely.
import { ReactNode } from "react";
import { Icon, type IconName } from "../icons";

export type FeedbackOutcome = "correct" | "incorrect" | "skipped" | "partial";

export type FeedbackBannerProps = {
  outcome: FeedbackOutcome;
  /** Defaults: Correct · Not quite · Skipped · Almost. */
  title?: ReactNode;
  points?: number | null;
  correctAnswer?: ReactNode;
  /** Shown for incorrect / partial outcomes. */
  yourAnswer?: ReactNode;
  /** Explanation, source link, hints. */
  children?: ReactNode;
  /** Next button / auto-continue bar. Rendered outside the live region so it is not re-announced. */
  action?: ReactNode;
  className?: string;
};

const looks: Record<FeedbackOutcome, { title: string; icon: IconName }> = {
  correct: { title: "Correct", icon: "checkCircle" },
  incorrect: { title: "Not quite", icon: "xCircle" },
  skipped: { title: "Skipped", icon: "skip" },
  partial: { title: "Almost", icon: "info" },
};

export function FeedbackBanner({ outcome, title, points, correctAnswer, yourAnswer, children, action, className = "" }: FeedbackBannerProps) {
  const look = looks[outcome];
  return (
    <section className={`ui-feedback ${className}`.trim()} data-outcome={outcome}>
      <div role="status" aria-live="polite" aria-atomic="true">
        <p className="ui-feedback-title">
          <Icon name={look.icon} size={22} />
          <span>{title ?? look.title}</span>
          {typeof points === "number" && <span className="ui-feedback-points num">+{points} points</span>}
        </p>
        {correctAnswer !== undefined && correctAnswer !== null && (
          <p className="ui-feedback-answer">
            Correct answer: <strong>{correctAnswer}</strong>
          </p>
        )}
        {outcome !== "correct" && yourAnswer !== undefined && yourAnswer !== null && (
          <p className="ui-feedback-yours">Your answer: {yourAnswer}</p>
        )}
        {children && <div className="ui-feedback-body">{children}</div>}
      </div>
      {action && <div className="ui-feedback-action">{action}</div>}
    </section>
  );
}

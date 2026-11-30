// Multiple-choice answer button. State is shown by colour AND icon AND a word, never colour alone.
// Keeps the `answer` class that tests and existing styles rely on.
import { ReactNode } from "react";
import { Icon, type IconName } from "../icons";

export type AnswerState = "idle" | "selected" | "correct" | "wrong" | "missed";

export type AnswerCardProps = {
  /** 0-based position; drives the default keycap (index + 1). */
  index: number;
  /** Visible answer text (may be empty when `children` is a flag image; then give `ariaLabel`). */
  label: ReactNode;
  state?: AnswerState;
  /** Keycap text, default `index + 1`. Pass null to hide it. */
  keycap?: string | null;
  onSelect: (index: number) => void;
  disabled?: boolean;
  /** True for the answer the player picked; drives aria-pressed. Defaults to state "selected" / "wrong". */
  chosen?: boolean;
  ariaLabel?: string;
  describedBy?: string;
  className?: string;
  children?: ReactNode;
};

const stateText: Partial<Record<AnswerState, { word: string; icon: IconName }>> = {
  correct: { word: "Correct", icon: "checkCircle" },
  wrong: { word: "Your answer", icon: "xCircle" },
  missed: { word: "Correct answer", icon: "checkCircle" },
};

export function AnswerCard({
  index,
  label,
  state = "idle",
  keycap,
  onSelect,
  disabled = false,
  chosen,
  ariaLabel,
  describedBy,
  className = "",
  children,
}: AnswerCardProps) {
  const cap = keycap === undefined ? String(index + 1) : keycap;
  const status = stateText[state];
  const pressed = chosen ?? (state === "selected" || state === "wrong");
  const stateClass = state === "correct" || state === "missed" ? "is-correct" : state === "wrong" ? "is-wrong" : "";
  return (
    <button
      type="button"
      className={`answer ui-answer ${stateClass} ${className}`.replace(/\s+/g, " ").trim()}
      data-state={state}
      aria-pressed={pressed}
      aria-label={ariaLabel ? (status ? `${ariaLabel}, ${status.word}` : ariaLabel) : undefined}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onSelect(index)}
    >
      {cap !== null && (
        <span className="keycap" aria-hidden="true">
          {cap}
        </span>
      )}
      {children && <span className="ui-answer-media">{children}</span>}
      <span className="ui-answer-label">{label}</span>
      {status && (
        <span className="ui-answer-state">
          <Icon name={status.icon} size={18} />
          <span>{status.word}</span>
        </span>
      )}
    </button>
  );
}

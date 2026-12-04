import { ReactNode } from "react";
import { feel } from "./feel";

/**
 * idle: not answered yet · selected: chosen, waiting for the server · correct: chosen and right ·
 * wrong: chosen and wrong · missed: the right answer the player did not choose (shown after a wrong answer).
 * The server decides correctness; screens only map its response to these states.
 */
export type AnswerState = "idle" | "selected" | "correct" | "wrong" | "missed";

const stateText: Record<AnswerState, string> = {
  idle: "",
  selected: "Checking your answer",
  correct: "Correct",
  wrong: "Your answer, wrong",
  missed: "Correct answer",
};

/**
 * Big tap target for a multiple-choice answer (≥ 64 px, no swipe), with a chunky pressed state.
 * State is shown by colour and border (missed: dashed), without a tick or label inside the box: the feedback panel
 * below the answers says what happened in words. Correct pops, wrong shakes (not under reduced motion).
 * Pressing gives a light "select" haptic; the screen fires correct/wrong once the server answered.
 */
export function AnswerButton({
  state = "idle",
  onSelect,
  disabled,
  detail,
  children,
}: {
  /** 0-based position in the list (kept for callers; phones answer by tapping, so no key badge is shown). */
  index: number;
  state?: AnswerState;
  onSelect: () => void;
  disabled?: boolean;
  /** Optional second line (e.g. the region), shown smaller. */
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="ph-answer"
      data-state={state}
      onClick={() => {
        feel("select");
        onSelect();
      }}
      disabled={disabled || state !== "idle"}
    >
      <span className="ph-answer-label">
        {children}
        {detail && <small className="ph-answer-detail">{detail}</small>}
      </span>
      {state === "selected" && <span className="ph-spinner ph-answer-spinner" aria-hidden="true" />}
      {state !== "idle" && <span className="sr-only">, {stateText[state]}</span>}
    </button>
  );
}

/** Lays out AnswerButtons as a vertical list (default, best for long names) or a 2 × 2 grid (short labels, flags). */
export function AnswerList({
  layout = "list",
  label,
  children,
}: {
  layout?: "list" | "grid";
  /** e.g. "Answers"; names the group for screen readers. */
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={`ph-answers${layout === "grid" ? " is-grid" : ""}`} role="group" aria-label={label}>
      {children}
    </div>
  );
}

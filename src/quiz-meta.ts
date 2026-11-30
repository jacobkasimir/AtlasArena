import type { IconName } from "./icons";
import type { Mode } from "./domain";

export const modeNames: Record<Mode, string> = {
  classic: "Classic Quiz",
  practice: "Practice",
  timed: "Timed Challenge",
  endless: "Endless",
};

export const modeDescriptions: Record<Mode, string> = {
  classic: "Ten questions, four options. Chase a new personal best.",
  practice: "Take your time and learn from every answer. No XP pressure.",
  timed: "One minute on the clock. How far can you get?",
  endless: "Three lives. Every five correct answers unlock a tougher tier.",
};

/** Titles of the mode cards on the quiz setup screen (Endless is the survival mode). */
export const modeCardTitles: Record<Mode, string> = {
  classic: "Classic",
  practice: "Practice",
  timed: "Timed",
  endless: "Endless · survival, 3 lives",
};

/** Short facts per mode card: what a round is made of (server rules in arena_start / arena_answer). */
export const modeFacts: Record<Mode, string[]> = {
  classic: ["10 questions", "Ranked"],
  practice: ["Your pace", "Not ranked"],
  timed: ["60 seconds", "Ranked"],
  endless: ["3 lives", "Tier up every 5"],
};

export const modeIcons: Record<Mode, IconName> = { classic: "target", practice: "practice", timed: "timer", endless: "infinity" };

export function accuracy(correct: number, incorrect: number) {
  return correct + incorrect ? `${Math.round((100 * correct) / (correct + incorrect))}%` : "—";
}

/** "Easy" for "easy". */
export function difficultyLabel(value: string) {
  return value ? value[0].toUpperCase() + value.slice(1) : value;
}

/** Average response time as "2.4s", or "—" when nothing was answered. */
export function averageSeconds(averageMs: number, answered: number) {
  return answered > 0 ? `${(averageMs / 1000).toFixed(1)}s` : "—";
}

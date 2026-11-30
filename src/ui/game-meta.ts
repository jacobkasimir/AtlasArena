// Display names for every game key in the icons `games` map, shared by the desktop UI components.
import { games } from "../icons";

export type GameKey = keyof typeof games;

export const gameLabels: Record<GameKey, string> = {
  quiz: "Quiz",
  flags: "Flags",
  capitals: "Capitals",
  recall: "Recall",
  explorer: "Explorer",
  elimination: "Elimination",
  daily: "Daily challenge",
  review: "Review",
  achievements: "Achievements",
};

/** "1:05" for 65 000 ms, "0:09" for 9 000 ms, "1:02:03" past an hour. Whole seconds are cut off (not rounded), like
 * every in-game clock and the personal-best times, so a results tile never shows a different time than the text. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** Whole-number percentage, 0 for empty totals. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((Math.max(0, part) / total) * 100) : 0;
}

// Progression rules (XP rules version 2): the level curve and every way to earn XP.
//
// The server is authoritative: Postgres awards XP (private.award_xp and the completion functions in
// supabase/migrations/20261126150000_progression_xp.sql) and computes levels with private.level_for_xp().
// This module mirrors the same numbers so the app can draw level bars, explain the rules (XP_RULES) and run the
// device-local demo. The SQL constants are pinned to these by src/progression.test.ts, and the backend test
// compares arena_xp_rules() with levelTable().
import type { Difficulty } from "./domain";

export const XP_RULES_VERSION = 2;

// ---------------------------------------------------------------------------
// Level curve
// ---------------------------------------------------------------------------

/** Highest level. Reaching it needs totalXpForLevel(MAX_LEVEL) = 198,990 XP. */
export const MAX_LEVEL = 100;
/** XP needed to go from level 1 to level 2 (about two quiz rounds). */
export const FIRST_LEVEL_XP = 50;
/** Every further level needs this much more XP than the one before. */
export const LEVEL_XP_GROWTH = 40;

const whole = (value: number) => (Number.isFinite(value) ? Math.floor(value) : 0);
const clampLevel = (level: number) => Math.min(MAX_LEVEL, Math.max(1, whole(level)));

/** XP needed to go from level `n` to `n + 1`: 50, 90, 130, … (40n + 10). 0 at the maximum level. */
export function xpForLevel(n: number): number {
  const level = clampLevel(n);
  if (level >= MAX_LEVEL) return 0;
  return FIRST_LEVEL_XP + LEVEL_XP_GROWTH * (level - 1);
}

/** Total XP needed to reach `level` from zero: (L − 1)·50 + 40·(L − 1)(L − 2)/2 = 10·(L − 1)(2L + 1). */
export function totalXpForLevel(level: number): number {
  const target = clampLevel(level);
  return (target - 1) * FIRST_LEVEL_XP + (LEVEL_XP_GROWTH * (target - 1) * (target - 2)) / 2;
}

/** Level for a total XP amount (1 … MAX_LEVEL). Negative or invalid XP counts as 0. */
export function levelFor(xp: number): number {
  const total = Math.max(0, whole(xp));
  let level = 1;
  while (level < MAX_LEVEL && totalXpForLevel(level + 1) <= total) level++;
  return level;
}

export type LevelProgress = {
  level: number;
  /** XP earned since reaching the current level. */
  xpIntoLevel: number;
  /** XP the current level needs in total (0 at the maximum level). */
  xpForLevel: number;
  /** XP still missing for the next level (0 at the maximum level). */
  xpToNext: number;
  /** Total XP at which the next level is reached (equals the level's own total at the maximum level). */
  totalForNext: number;
  /** 0–100, rounded down so a bar never looks full before the level-up. */
  percent: number;
  isMaxLevel: boolean;
};

export function levelProgress(xp: number): LevelProgress {
  const total = Math.max(0, whole(xp));
  const level = levelFor(total);
  const start = totalXpForLevel(level);
  const step = xpForLevel(level);
  const isMaxLevel = level >= MAX_LEVEL;
  const xpIntoLevel = total - start;
  return {
    level,
    xpIntoLevel,
    xpForLevel: step,
    xpToNext: isMaxLevel ? 0 : start + step - total,
    totalForNext: isMaxLevel ? start : start + step,
    percent: isMaxLevel ? 100 : Math.floor((xpIntoLevel / step) * 100),
    isMaxLevel,
  };
}

/** Rows for a level table: level, XP for that level and total XP to reach it. */
export function levelTable(upTo = MAX_LEVEL) {
  return Array.from({ length: clampLevel(upTo) }, (_, index) => {
    const level = index + 1;
    return { level, step: xpForLevel(level), total: totalXpForLevel(level) };
  });
}

// ---------------------------------------------------------------------------
// XP amounts
// ---------------------------------------------------------------------------

export const QUIZ_CORRECT_XP: Record<Difficulty, number> = { easy: 2, medium: 3, hard: 4, expert: 5 };
export const QUIZ_ROUND_XP = 5;
/** +1 XP for every 5 correct answers in a row (best streak of the round), at most +5. */
export const QUIZ_STREAK_STEP = 5;
export const QUIZ_STREAK_MAX_XP = 5;
export const QUIZ_PERFECT_XP = 10;
/** A perfect round (and a perfect set elsewhere) needs at least this many questions or places. */
export const PERFECT_MIN = 10;

export const FLAGS_CORRECT_XP = 1;
export const CAPITALS_CORRECT_XP = 2;
export const RECALL_FOUND_XP = 1;
/** Every entry right (Flags: also without hints) in a set of at least PERFECT_MIN. */
export const SET_PERFECT_XP = 10;

export const ELIMINATION_STEP_XP = 1;
export const ELIMINATION_SOLVED_XP: Record<"easy" | "medium" | "hard", number> = { easy: 10, medium: 15, hard: 20 };

export const DAILY_COMPLETE_XP = 15;
export const DAILY_STREAK_STEP_XP = 2;
export const DAILY_STREAK_MAX_XP = 20;

/** Share of a round's XP by how many XP-earning rounds of the same set were played earlier that UTC day. */
export const REPEAT_RULE = [
  { fromRound: 1, toRound: 3, percent: 100 },
  { fromRound: 4, toRound: 6, percent: 50 },
  { fromRound: 7, toRound: null, percent: 25 },
] as const;

export type XpSource = "quiz" | "daily" | "flags" | "capitals" | "recall" | "elimination";
export type XpRuleId =
  | "quiz.correct" | "quiz.round" | "quiz.streak" | "quiz.perfect" | "quiz.practice"
  | "daily.complete" | "daily.streak"
  | "flags.correct" | "flags.perfect" | "capitals.correct" | "capitals.perfect"
  | "recall.found" | "recall.perfect"
  | "elimination.step" | "elimination.solved"
  | "repeat" | "unranked";

/** One line of a round's XP, as the server stores it in xp_events.details.items. */
export type XpItem = { rule: XpRuleId; xp: number; count?: number };

/** What the server returns with a finished round: the XP it awarded and how. */
export type XpDetail = {
  xp: number;
  base: number;
  repeatPercent: number;
  roundsToday: number;
  rulesVersion: number;
  items: XpItem[];
  streak?: number;
  day?: string;
};
/** Keyed by source, e.g. { quiz: …, daily: … } for a daily challenge. */
export type XpDetails = Partial<Record<XpSource, XpDetail>>;

export type XpRule = {
  id: XpRuleId;
  source: XpSource | "all";
  /** Short label for the explanation page. */
  label: string;
  /** Amount as shown to players, e.g. "+3 XP" or "50%". */
  amount: string;
  /** When it applies, in one plain sentence. */
  condition: string;
};

/** Every way to earn XP, in the order the explanation page should show them. */
export const XP_RULES: readonly XpRule[] = [
  { id: "quiz.correct", source: "quiz", label: "Correct answer", amount: "+2 / +3 / +4 / +5 XP",
    condition: "Per correct answer in Classic, Timed and Endless: +2 easy, +3 medium, +4 hard, +5 expert (the question's own difficulty)." },
  { id: "quiz.round", source: "quiz", label: "Finished round", amount: "+5 XP",
    condition: "For finishing a quiz round with at least one correct answer." },
  { id: "quiz.streak", source: "quiz", label: "Answer streak", amount: "+1 XP per 5 in a row (max +5)",
    condition: "Your longest run of correct answers in the round: +1 XP for every 5 in a row, at most +5." },
  { id: "quiz.perfect", source: "quiz", label: "Perfect round", amount: "+10 XP",
    condition: "Every answer correct in a round of at least 10 questions." },
  { id: "quiz.practice", source: "quiz", label: "Practice", amount: "0 XP",
    condition: "Practice rounds never earn XP." },
  { id: "daily.complete", source: "daily", label: "Daily challenge", amount: "+15 XP",
    condition: "Once per day for finishing the daily challenge, on top of its normal quiz XP." },
  { id: "daily.streak", source: "daily", label: "Daily streak", amount: "+2 XP per streak day (max +20)",
    condition: "+2 XP for every day of your daily streak after the first, at most +20 (from an 11-day streak)." },
  { id: "flags.correct", source: "flags", label: "Flag", amount: "+1 XP",
    condition: "Per flag you get right without a hint, in a ranked round (whole set, survival or timed)." },
  { id: "flags.perfect", source: "flags", label: "Perfect set", amount: "+10 XP",
    condition: "Every flag right without hints in a set of at least 10." },
  { id: "capitals.correct", source: "capitals", label: "Capital", amount: "+2 XP",
    condition: "Per answer you type correctly in a ranked Capitals round." },
  { id: "capitals.perfect", source: "capitals", label: "Perfect set", amount: "+10 XP",
    condition: "Every answer right in a set of at least 10." },
  { id: "recall.found", source: "recall", label: "Recalled place", amount: "+1 XP",
    condition: "Per place you name in a ranked Recall round, also when you give up or time runs out." },
  { id: "recall.perfect", source: "recall", label: "Complete list", amount: "+10 XP",
    condition: "Every place of a list of at least 10 named." },
  { id: "elimination.step", source: "elimination", label: "Solved clue", amount: "+1 XP",
    condition: "Per solved clue step in a Category Elimination round without hints." },
  { id: "elimination.solved", source: "elimination", label: "Solved puzzle", amount: "+10 / +15 / +20 XP",
    condition: "For solving the whole puzzle: +10 easy, +15 medium, +20 hard. Each puzzle pays XP only once – for the first round without hints that earns XP." },
  { id: "repeat", source: "all", label: "Repeating a set", amount: "100% → 50% → 25%",
    condition: "Quiz, Flags, Capitals and Recall: the first 3 XP-earning rounds of the same set on a day (UTC) earn full XP, the 4th–6th half, every further one a quarter (rounded down)." },
  { id: "unranked", source: "all", label: "Practice and hints", amount: "0 XP",
    condition: "Random samples, practice rounds, hinted Elimination rounds and abandoned rounds earn no XP." },
];

export type XpRoundResult = { base: number; items: XpItem[] };

const result = (items: XpItem[]): XpRoundResult => {
  const kept = items.filter((item) => item.xp > 0);
  return { base: kept.reduce((sum, item) => sum + item.xp, 0), items: kept };
};

/** Quiz round XP before the repeat rule. `correctByDifficulty` counts correct answers by question difficulty. */
export function quizRoundXp(round: {
  practice: boolean; answered: number; correctByDifficulty: Partial<Record<Difficulty, number>>; bestStreak: number;
}): XpRoundResult {
  if (round.practice || round.answered <= 0) return { base: 0, items: [] };
  const counts = round.correctByDifficulty;
  const correct = (Object.keys(QUIZ_CORRECT_XP) as Difficulty[]).reduce((sum, key) => sum + Math.max(0, counts[key] ?? 0), 0);
  const correctXp = (Object.keys(QUIZ_CORRECT_XP) as Difficulty[])
    .reduce((sum, key) => sum + Math.max(0, counts[key] ?? 0) * QUIZ_CORRECT_XP[key], 0);
  return result([
    { rule: "quiz.correct", xp: correctXp, count: correct },
    { rule: "quiz.round", xp: correct > 0 ? QUIZ_ROUND_XP : 0 },
    { rule: "quiz.streak", xp: Math.min(QUIZ_STREAK_MAX_XP, Math.floor(Math.max(0, round.bestStreak) / QUIZ_STREAK_STEP)) },
    { rule: "quiz.perfect", xp: round.answered >= PERFECT_MIN && correct === round.answered ? QUIZ_PERFECT_XP : 0 },
  ]);
}

/** Flags round XP. `correctWithoutHint` counts flags answered right without a region hint. */
export function flagsRoundXp(round: { ranked: boolean; total: number; correct: number; correctWithoutHint: number; hintsUsed: number }): XpRoundResult {
  if (!round.ranked) return { base: 0, items: [] };
  const perfect = round.total >= PERFECT_MIN && round.correct === round.total && round.hintsUsed === 0;
  return result([
    { rule: "flags.correct", xp: round.correctWithoutHint * FLAGS_CORRECT_XP, count: round.correctWithoutHint },
    { rule: "flags.perfect", xp: perfect ? SET_PERFECT_XP : 0 },
  ]);
}

export function capitalsRoundXp(round: { ranked: boolean; total: number; correct: number }): XpRoundResult {
  if (!round.ranked) return { base: 0, items: [] };
  return result([
    { rule: "capitals.correct", xp: round.correct * CAPITALS_CORRECT_XP, count: round.correct },
    { rule: "capitals.perfect", xp: round.total >= PERFECT_MIN && round.correct === round.total ? SET_PERFECT_XP : 0 },
  ]);
}

export function recallRoundXp(round: { ranked: boolean; total: number; found: number }): XpRoundResult {
  if (!round.ranked) return { base: 0, items: [] };
  return result([
    { rule: "recall.found", xp: round.found * RECALL_FOUND_XP, count: round.found },
    { rule: "recall.perfect", xp: round.total >= PERFECT_MIN && round.found === round.total ? SET_PERFECT_XP : 0 },
  ]);
}

/** `alreadyPaid`: this puzzle has earned XP before (it pays only once). */
export function eliminationRoundXp(round: {
  hinted: boolean; alreadyPaid: boolean; solvedSteps: number; solvedAll: boolean; difficulty: "easy" | "medium" | "hard";
}): XpRoundResult {
  if (round.hinted || round.alreadyPaid) return { base: 0, items: [] };
  return result([
    { rule: "elimination.step", xp: round.solvedSteps * ELIMINATION_STEP_XP, count: round.solvedSteps },
    { rule: "elimination.solved", xp: round.solvedAll ? ELIMINATION_SOLVED_XP[round.difficulty] : 0 },
  ]);
}

/** Daily challenge bonus for a daily streak of `streak` days (today included). */
export function dailyBonusXp(streak: number): XpRoundResult {
  const days = Math.max(1, whole(streak));
  return {
    base: DAILY_COMPLETE_XP + Math.min(DAILY_STREAK_MAX_XP, DAILY_STREAK_STEP_XP * (days - 1)),
    items: [
      { rule: "daily.complete", xp: DAILY_COMPLETE_XP },
      ...(days > 1 ? [{ rule: "daily.streak" as const, xp: Math.min(DAILY_STREAK_MAX_XP, DAILY_STREAK_STEP_XP * (days - 1)), count: days }] : []),
    ],
  };
}

/** Percent of XP for a round when `roundsToday` XP-earning rounds of the same set were played earlier that day. */
export function repeatPercent(roundsToday: number): number {
  const prior = Math.max(0, whole(roundsToday));
  return prior < 3 ? 100 : prior < 6 ? 50 : 25;
}

/** XP actually awarded: the base reduced by the repeat rule, rounded down. */
export function applyRepeatRule(base: number, roundsToday: number): number {
  return Math.floor((Math.max(0, whole(base)) * repeatPercent(roundsToday)) / 100);
}

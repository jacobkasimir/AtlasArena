import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FIRST_LEVEL_XP, LEVEL_XP_GROWTH, MAX_LEVEL, XP_RULES, applyRepeatRule, capitalsRoundXp, dailyBonusXp, eliminationRoundXp,
  flagsRoundXp, levelFor, levelProgress, levelTable, quizRoundXp, recallRoundXp, repeatPercent, totalXpForLevel, xpForLevel,
} from "./progression";

const migration = () =>
  readFileSync(resolve(process.cwd(), "supabase/migrations/20261126150000_progression_xp.sql"), "utf8");

describe("level curve", () => {
  it("matches the documented table", () => {
    expect(levelTable(6)).toEqual([
      { level: 1, step: 50, total: 0 },
      { level: 2, step: 90, total: 50 },
      { level: 3, step: 130, total: 140 },
      { level: 4, step: 170, total: 270 },
      { level: 5, step: 210, total: 440 },
      { level: 6, step: 250, total: 650 },
    ]);
    expect(totalXpForLevel(10)).toBe(1890);
    expect(totalXpForLevel(25)).toBe(12240);
    expect(totalXpForLevel(50)).toBe(49490);
    expect(totalXpForLevel(MAX_LEVEL)).toBe(198990);
  });

  it("uses the closed form 10·(L − 1)(2L + 1) for every level", () => {
    for (let level = 1; level <= MAX_LEVEL; level++) expect(totalXpForLevel(level)).toBe(10 * (level - 1) * (2 * level + 1));
  });

  it("gets strictly harder level by level", () => {
    for (let level = 1; level < MAX_LEVEL - 1; level++) {
      expect(xpForLevel(level + 1)).toBeGreaterThan(xpForLevel(level));
      expect(totalXpForLevel(level + 1)).toBeGreaterThan(totalXpForLevel(level));
    }
    expect(xpForLevel(MAX_LEVEL)).toBe(0);
  });

  it("round-trips between XP totals and levels", () => {
    for (let level = 1; level <= MAX_LEVEL; level++) {
      const start = totalXpForLevel(level);
      expect(levelFor(start)).toBe(level);
      if (level > 1) expect(levelFor(start - 1)).toBe(level - 1);
      if (level < MAX_LEVEL) expect(levelFor(start + xpForLevel(level) - 1)).toBe(level);
    }
    expect(levelFor(10_000_000)).toBe(MAX_LEVEL);
  });

  it("treats invalid XP as zero", () => {
    expect(levelFor(-20)).toBe(1);
    expect(levelFor(Number.NaN)).toBe(1);
    expect(levelProgress(Number.NaN)).toMatchObject({ level: 1, xpIntoLevel: 0, xpToNext: 50 });
  });

  it("reports progress inside a level", () => {
    expect(levelProgress(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForLevel: 50, xpToNext: 50, totalForNext: 50, percent: 0, isMaxLevel: false });
    expect(levelProgress(1730)).toEqual({ level: 9, xpIntoLevel: 210, xpForLevel: 370, xpToNext: 160, totalForNext: 1890, percent: 56, isMaxLevel: false });
    expect(levelProgress(198990)).toMatchObject({ level: 100, xpToNext: 0, percent: 100, isMaxLevel: true });
    for (const xp of [0, 49, 50, 139, 140, 5000, 123456]) {
      const progress = levelProgress(xp);
      expect(progress.xpIntoLevel + progress.xpToNext).toBe(progress.xpForLevel);
      expect(progress.totalForNext - progress.xpToNext).toBe(xp);
    }
  });

  it("is pinned to the SQL curve in the migration", () => {
    const sql = migration();
    const step = sql.match(/create or replace function private\.xp_level_step[\s\S]*?when coalesce\(p_level, 1\) >= (\d+) then 0\s+else (\d+) \* greatest\(coalesce\(p_level, 1\), 1\) \+ (-?\d+)/);
    expect(step).not.toBeNull();
    const [, cap, growth, offset] = step!.map(Number);
    expect(cap).toBe(MAX_LEVEL);
    expect(growth).toBe(LEVEL_XP_GROWTH);
    // 40·n + 10 is FIRST_LEVEL_XP + LEVEL_XP_GROWTH·(n − 1).
    expect(growth + offset).toBe(FIRST_LEVEL_XP);
    const levels = sql.match(/create or replace function private\.level_for_xp[\s\S]*?generate_series\(1, (\d+)\)/);
    expect(Number(levels![1])).toBe(MAX_LEVEL - 1);
  });

  it("pins the SQL repeat rule and daily bonus", () => {
    const sql = migration();
    expect(sql).toMatch(/when coalesce\(p_prior, 0\) < 3 then 100 when p_prior < 6 then 50 else 25 end/);
    expect(sql).toMatch(/select 15 \+ least\(20, 2 \* greatest\(coalesce\(p_streak, 1\) - 1, 0\)\)/);
    expect([0, 2, 3, 5, 6, 40].map(repeatPercent)).toEqual([100, 100, 50, 50, 25, 25]);
  });
});

describe("XP rules", () => {
  it("rewards a typical medium quiz round with about 25 XP (level 2 after two rounds)", () => {
    const round = quizRoundXp({ practice: false, answered: 10, correctByDifficulty: { medium: 7 }, bestStreak: 4 });
    expect(round).toEqual({ base: 26, items: [{ rule: "quiz.correct", xp: 21, count: 7 }, { rule: "quiz.round", xp: 5 }] });
    expect(levelFor(2 * round.base)).toBe(2);
  });

  it("caps the streak bonus and pays the perfect bonus only for 10+ correct answers", () => {
    expect(quizRoundXp({ practice: false, answered: 10, correctByDifficulty: { expert: 10 }, bestStreak: 10 }).base).toBe(50 + 5 + 2 + 10);
    expect(quizRoundXp({ practice: false, answered: 40, correctByDifficulty: { hard: 40 }, bestStreak: 40 }).items)
      .toContainEqual({ rule: "quiz.streak", xp: 5 });
    expect(quizRoundXp({ practice: false, answered: 5, correctByDifficulty: { easy: 5 }, bestStreak: 5 }).base).toBe(10 + 5 + 1);
    expect(quizRoundXp({ practice: false, answered: 4, correctByDifficulty: {}, bestStreak: 0 }).base).toBe(0);
    expect(quizRoundXp({ practice: true, answered: 10, correctByDifficulty: { expert: 10 }, bestStreak: 10 }).base).toBe(0);
  });

  it("scores Flags, Capitals and Recall ranked rounds only", () => {
    expect(flagsRoundXp({ ranked: true, total: 12, correct: 12, correctWithoutHint: 12, hintsUsed: 0 }).base).toBe(22);
    expect(flagsRoundXp({ ranked: true, total: 12, correct: 12, correctWithoutHint: 10, hintsUsed: 2 }).base).toBe(10);
    expect(flagsRoundXp({ ranked: false, total: 10, correct: 10, correctWithoutHint: 10, hintsUsed: 0 }).base).toBe(0);
    expect(capitalsRoundXp({ ranked: true, total: 9, correct: 9 }).base).toBe(18);
    expect(capitalsRoundXp({ ranked: true, total: 10, correct: 10 }).base).toBe(30);
    expect(recallRoundXp({ ranked: true, total: 54, found: 54 }).base).toBe(64);
    expect(recallRoundXp({ ranked: false, total: 54, found: 54 }).base).toBe(0);
  });

  it("pays an Elimination puzzle once and never for hinted rounds", () => {
    expect(eliminationRoundXp({ hinted: false, alreadyPaid: false, solvedSteps: 16, solvedAll: true, difficulty: "hard" }).base).toBe(36);
    expect(eliminationRoundXp({ hinted: true, alreadyPaid: false, solvedSteps: 16, solvedAll: true, difficulty: "hard" }).base).toBe(0);
    expect(eliminationRoundXp({ hinted: false, alreadyPaid: true, solvedSteps: 16, solvedAll: true, difficulty: "easy" }).base).toBe(0);
  });

  it("grows the daily bonus with the streak up to +35", () => {
    expect([1, 2, 5, 11, 30].map((streak) => dailyBonusXp(streak).base)).toEqual([15, 17, 23, 35, 35]);
    expect(dailyBonusXp(1).items).toEqual([{ rule: "daily.complete", xp: 15 }]);
  });

  it("reduces repeated rounds of the same set", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9].map((prior) => applyRepeatRule(26, prior))).toEqual([26, 26, 26, 13, 13, 13, 6, 6]);
  });

  it("explains every rule in plain English", () => {
    const ids = XP_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const rule of XP_RULES) {
      expect(rule.label.length).toBeGreaterThan(2);
      expect(rule.condition).toMatch(/\.$/);
    }
  });
});

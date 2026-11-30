// Demo XP mirrors the server rules (progression.ts) and survival rounds for Flags and Capitals.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import countries from "./demo-countries.json";
import { demoPersonalBests } from "./bests-demo";
import { capitalsDemo } from "./capitals-demo";
import { demo } from "./demo";
import { flagsDemo } from "./flags-demo";
import { recallDemo } from "./recall-demo";
import type { FlagsSession, RoundOptions } from "./domain";
import { demoAwardXp, demoXpEntries, demoXpTotal } from "./xp-demo";

const uuid = () => crypto.randomUUID();
const whole: RoundOptions = { scope: "all", picks: [], size: null, limit: null };
const capitalOf = (name: string) => (countries as { name: string; capital: string }[]).find((c) => c.name === name)!.capital;

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

async function playFlags(s: FlagsSession, missAt: number | null = null) {
  let session = s;
  while (session.state === "active") {
    const entry = session.current!;
    if (entry.position === missAt) session = await flagsDemo.skip(session.id, entry.id, uuid());
    else session = await flagsDemo.answer(session.id, entry.id, entry.id, null, uuid());
    session = await flagsDemo.next(session.id, uuid());
  }
  return session;
}

describe("demo XP ledger", () => {
  it("awards a round once and applies the repeat rule per set and UTC day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
    const round = { base: 26, items: [{ rule: "quiz.correct" as const, xp: 26 }] };
    const amounts = Array.from({ length: 7 }, (_, index) => demoAwardXp("quiz", `s${index}`, "set-a", round)?.xp);
    expect(amounts).toEqual([26, 26, 26, 13, 13, 13, 6]);
    expect(demoAwardXp("quiz", "s0", "set-a", round)?.xp).toBe(26);
    expect(demoAwardXp("quiz", "other", "set-b", round)?.xp).toBe(26);
    vi.setSystemTime(new Date("2026-11-27T00:00:01Z"));
    expect(demoAwardXp("quiz", "next-day", "set-a", round)?.repeatPercent).toBe(100);
    expect(demoAwardXp("quiz", "nothing", "set-a", { base: 0, items: [] })).toBeNull();
    expect(demoXpEntries()).toHaveLength(9);
  });
});

describe("demo XP for ranked rounds", () => {
  it("gives a perfect whole Flags set 1 XP per flag plus the perfect bonus, and practice samples nothing", async () => {
    const done = await playFlags(await flagsDemo.start("country_to_flag", null, "all", uuid(), whole));
    expect(done.total).toBe(12);
    expect(done.xpGained).toBe(22);
    expect(done.xpDetails?.flags?.items).toEqual([{ rule: "flags.correct", xp: 12, count: 12 }, { rule: "flags.perfect", xp: 10 }]);
    const sample = await playFlags(await flagsDemo.start("country_to_flag", null, "all", uuid(), { ...whole, size: 10 }));
    expect(sample.ranked).toBe(false);
    expect(sample.xpGained).toBe(0);
    expect(demoXpTotal(["flags"])).toBe(22);
    expect((await demo.dashboard()).profile.xp).toBe(22);
  });

  it("gives Capitals 2 XP per correct answer and Recall 1 XP per place", async () => {
    let capitals = await capitalsDemo.start("country_to_capital", "all", [], "Europe", uuid(), whole);
    while (capitals.state === "active") {
      capitals = await capitalsDemo.answer(capitals.id, capitals.current!.id, capitalOf(capitals.current!.countryName), null, uuid());
      capitals = await capitalsDemo.next(capitals.id, uuid());
    }
    expect(capitals.xpGained).toBe(2 * capitals.total);
    let recall = await recallDemo.start({ kind: "countries", scope: "all", region: "Europe", size: null, timeLimitSeconds: null, pool: "all", picks: [] }, uuid());
    // Europe in the demo catalog, sorted by name: Denmark, Finland, Iceland, United Kingdom.
    await recallDemo.answer(recall.id, 1, "Denmark");
    await recallDemo.answer(recall.id, 2, "Finland");
    recall = await recallDemo.finish(recall.id);
    expect(recall.found).toBe(2);
    expect(recall.xpGained).toBe(recall.found);
  });

  it("gives a demo quiz round the new quiz XP", async () => {
    let view = await demo.play("classic", [], "easy");
    while (view.status !== "completed") {
      view = view.status === "showing_feedback" ? await demo.next(view.id) : await demo.answer(view.id, view.current!.id, view.current!.options[0].id);
    }
    expect(view.xpGained).toBe(view.stats.xp);
    expect(view.stats.xp).toBeLessThanOrEqual(2 * 10 + 5 + 2 + 10);
    expect((await demo.dashboard()).profile.xp).toBe(view.stats.xp);
  });
});

describe("demo survival rounds", () => {
  it("ends a Flags survival round at the first miss and ranks it apart from the whole set", async () => {
    const plain = await playFlags(await flagsDemo.start("country_to_flag", null, "all", uuid(), whole));
    const started = await flagsDemo.start("country_to_flag", null, "all", uuid(), { ...whole, survival: true });
    expect(started.survival).toBe(true);
    expect(started.poolSignature).not.toBe(plain.poolSignature);
    const done = await playFlags(started, 4);
    expect(done.state).toBe("completed");
    expect(done.total).toBe(12);
    expect(done.entries.map((entry) => entry.outcome)).toEqual(["correct", "correct", "correct", "skipped"]);
    expect(done.finalBadge).toBe("first_run");
    expect(done.xpGained).toBe(3);
    const bests = await demoPersonalBests();
    expect(bests.filter((best) => best.game === "flags").map((best) => best.survival).sort()).toEqual([false, true]);
  });

  it("ends a Capitals survival round at the first wrong answer", async () => {
    let round = await capitalsDemo.start("country_to_capital", "all", [], null, uuid(), { ...whole, survival: true });
    round = await capitalsDemo.answer(round.id, round.current!.id, capitalOf(round.current!.countryName), null, uuid());
    round = await capitalsDemo.next(round.id, uuid());
    round = await capitalsDemo.answer(round.id, round.current!.id, "Not a capital", null, uuid());
    round = await capitalsDemo.next(round.id, uuid());
    expect(round.state).toBe("completed");
    expect(round.survival).toBe(true);
    expect(round.entries).toHaveLength(2);
    expect(round.xpGained).toBe(2);
  });

  it("refuses survival with a random sample or a time limit", async () => {
    await expect(flagsDemo.start("country_to_flag", null, "all", uuid(), { ...whole, size: 10, survival: true })).rejects.toThrow(/Survival/);
    await expect(capitalsDemo.start("country_to_capital", "all", [], null, uuid(), { ...whole, limit: 300, survival: true })).rejects.toThrow(/Survival/);
  });
});

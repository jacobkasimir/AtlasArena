import { beforeEach, describe, expect, it } from "vitest";
import { discoveredByRegion, discoveredInRegion, summarizeDiscovered } from "./discovered";
import { demoDiscovered } from "./discovered-demo";
import { flagsDemo } from "./flags-demo";

const KEYS = {
  quiz: "atlas-demo-v1",
  flags: "atlas-flags-demo-v1",
  capitals: "atlas-capitals-demo-v1",
  recall: "atlas-demo-recall",
};

beforeEach(() => {
  for (const key of Object.values(KEYS)) localStorage.removeItem(key);
});

describe("summarizeDiscovered", () => {
  it("keeps alpha-2 codes only, de-duplicates, sorts and counts per source", () => {
    const result = summarizeDiscovered({
      flags: ["FR", "DE", "FR"],
      capitals: ["DE", "entity:somewhere"],
      recall: [],
      quiz: ["JP", "", "fr"],
    });
    expect(result).toEqual({ codes: ["DE", "FR", "JP"], bySource: { flags: 2, capitals: 1, recall: 0, quiz: 1 }, total: 3 });
  });
});

describe("region helpers", () => {
  const countries = [
    { code: "FR", region: "Europe" },
    { code: "DE", region: "Europe" },
    { code: "JP", region: "Asia" },
    { code: "XX", region: null },
  ];

  it("counts discovered places overall and in one region", () => {
    expect(discoveredInRegion(["FR", "JP"], countries)).toEqual({ discovered: 2, total: 4 });
    expect(discoveredInRegion(["FR", "JP"], countries, "Europe")).toEqual({ discovered: 1, total: 2 });
    expect(discoveredInRegion([], countries, "Africa")).toEqual({ discovered: 0, total: 0 });
  });

  it("tallies every region and ignores places without one", () => {
    const tally = discoveredByRegion(new Set(["DE", "XX"]), countries);
    expect([...tally.entries()]).toEqual([
      ["Europe", { discovered: 1, total: 2 }],
      ["Asia", { discovered: 0, total: 1 }],
    ]);
  });
});

describe("demoDiscovered", () => {
  it("is empty without stored rounds", async () => {
    expect(await demoDiscovered()).toEqual({ codes: [], bySource: { flags: 0, capitals: 0, recall: 0, quiz: 0 }, total: 0 });
  });

  it("unions correct outcomes of all demo engines and skips abandoned rounds", async () => {
    localStorage.setItem(KEYS.flags, JSON.stringify({
      snapshots: {},
      sessions: [
        { state: "completed", entries: [{ id: "FR", outcome: "correct" }, { id: "DE", outcome: "incorrect" }] },
        { state: "abandoned", entries: [{ id: "IT", outcome: "correct" }] },
      ],
    }));
    localStorage.setItem(KEYS.capitals, JSON.stringify({
      answers: {},
      sessions: [{ state: "active", entries: [{ countryCode: "DE", outcome: "correct" }, { countryCode: "ES", outcome: "skipped" }] }],
    }));
    localStorage.setItem(KEYS.recall, JSON.stringify([
      { state: "completed", entries: [{ code: "JP", foundAt: "2026-11-26T10:00:00Z" }, { code: "CN", foundAt: null }] },
    ]));
    localStorage.setItem(KEYS.quiz, JSON.stringify({
      profile: {},
      sessions: [
        {
          status: "completed",
          pool: [{ id: "q1", countryCode: "US" }, { id: "q2", countryCode: "MX" }],
          reviews: [{ questionId: "q1", correct: true }, { questionId: "q2", correct: false }],
        },
        { status: "abandoned", pool: [{ id: "q3", countryCode: "BR" }], reviews: [{ questionId: "q3", correct: true }] },
      ],
    }));

    expect(await demoDiscovered()).toEqual({
      codes: ["DE", "FR", "JP", "US"],
      bySource: { flags: 1, capitals: 1, recall: 1, quiz: 1 },
      total: 4,
    });
  });

  it("picks up a place answered correctly in a real demo Flags round", async () => {
    const session = await flagsDemo.start("country_to_flag", null, "easy", crypto.randomUUID());
    const entry = session.current!;
    await flagsDemo.answer(session.id, entry.id, entry.id, null, crypto.randomUUID());
    const result = await demoDiscovered();
    expect(result.codes).toEqual([entry.id]);
    expect(result.bySource.flags).toBe(1);
  });

  it("ignores unreadable quiz storage", async () => {
    localStorage.setItem(KEYS.quiz, "{not json");
    expect((await demoDiscovered()).total).toBe(0);
  });
});

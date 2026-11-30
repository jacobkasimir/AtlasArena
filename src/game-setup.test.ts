import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoPersonalBests } from "./bests-demo";
import { capitalsDemo } from "./capitals-demo";
import { flagsDemo } from "./flags-demo";
import { createElement } from "react";
import { cleanup, render, fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GameChoice, GameSetup, PersonalBest, SetupPlace, TimeLeft, describeSetup, filterPlaces, initialChoice, matchesBest, roundOptions, setupUrl } from "./game-setup";
import { recallDemo } from "./recall-demo";

const places: SetupPlace[] = [
  { code: "FR", name: "France", region: "Europe", un: true, easy: true, alpha2: "FR", modes: ["a", "b"] },
  { code: "RE", name: "Réunion", region: "Africa", un: false, easy: false, alpha2: "RE", modes: ["a", "b"], unModes: ["a"] },
  { code: "KE", name: "Kenya", region: "Africa", un: true, easy: true, alpha2: "KE", modes: ["a"] },
];
const choice = (patch: Partial<GameChoice> = {}): GameChoice => ({ mode: "a", scope: "all", region: null, pool: "all", picks: [], size: null, limit: null, ...patch });
const uuid = () => crypto.randomUUID();

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe("shared game setup", () => {
  it("filters by mode, catalog, region, difficulty and picks", () => {
    expect(filterPlaces(places, choice()).map((p) => p.code)).toEqual(["FR", "RE", "KE"]);
    expect(filterPlaces(places, choice({ scope: "un" })).map((p) => p.code)).toEqual(["FR", "KE"]);
    expect(filterPlaces(places, choice({ region: "Africa", pool: "easy" })).map((p) => p.code)).toEqual(["KE"]);
    expect(filterPlaces(places, choice({ pool: "manual", picks: ["RE", "XX"] })).map((p) => p.code)).toEqual(["RE"]);
    expect(filterPlaces(places, choice({ mode: "b" })).map((p) => p.code)).toEqual(["FR", "RE"]);
  });

  it("uses UN-only modes when only UN members are in play", () => {
    const shared: SetupPlace = { ...places[1], un: true, modes: ["a", "b"], unModes: ["a"] };
    expect(filterPlaces([shared], choice({ mode: "b", scope: "un" }))).toHaveLength(0);
    expect(filterPlaces([shared], choice({ mode: "b", scope: "all" }))).toHaveLength(1);
  });

  it("matches a best only for the exact same setup", () => {
    const best: PersonalBest = { game: "flags", mode: "a", scope: "un", region: "Europe", pool: "manual", selectedCodes: ["FR", "DE"],
      timeLimitSeconds: 300, total: 2, correct: 2, score: 200, maxScore: 200, elapsedMs: 1000, completedAt: "", runCount: 1 };
    const same = choice({ scope: "un", region: "Europe", pool: "manual", picks: ["DE", "FR"], limit: 300 });
    expect(matchesBest(best, "flags", same)).toBe(true);
    expect(matchesBest(best, "capitals", same)).toBe(false);
    expect(matchesBest(best, "flags", { ...same, limit: null })).toBe(false);
    expect(matchesBest(best, "flags", { ...same, picks: ["FR"] })).toBe(false);
    expect(matchesBest(best, "flags", { ...same, scope: "all" })).toBe(false);
  });

  it("round-trips a setup through the URL and reads the old replay parameters", () => {
    const full = choice({ mode: "b", scope: "un", region: "Africa", pool: "manual", picks: ["KE", "FR"], size: 25, limit: 600 });
    const url = new URL(setupUrl("flags", full), "https://atlas.test");
    expect(initialChoice("flags", url.searchParams, ["a", "b"])).toEqual({ ...full, picks: ["FR", "KE"] });
    const legacy = initialChoice("flags", new URLSearchParams("direction=b&difficulty=easy&region=Europe"), ["a", "b"]);
    expect(legacy).toMatchObject({ mode: "b", pool: "easy", region: "Europe", scope: "all" });
  });

  it("describes a setup in plain words", () => {
    expect(describeSetup({ scope: "un", region: null, pool: "easy", size: 10, limit: 300 })).toBe("UN member states · Whole world · Well-known · 10 random · 5 min");
  });
});

describe("demo rounds with the shared options", () => {
  it("plays a Flags practice sample and leaves it out of personal bests", async () => {
    let s = await flagsDemo.start("flag_to_country", null, "all", uuid(), { scope: "all", picks: [], size: 10, limit: null });
    expect(s.total).toBe(10);
    expect(s.ranked).toBe(false);
    for (let i = 0; i < s.total; i++) {
      s = await flagsDemo.skip(s.id, s.current!.id, uuid());
      s = await flagsDemo.next(s.id, uuid());
    }
    expect(s.finalBadge).toBe("unranked");
    expect(await demoPersonalBests()).toHaveLength(0);
  });

  it("ends a timed Flags round when the time is up and counts the rest as skipped", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T10:00:00Z"));
    const s = await flagsDemo.start("country_to_flag", "Europe", "all", uuid(), { scope: "all", picks: [], size: null, limit: 300 });
    await expect(flagsDemo.pause(s.id, uuid())).rejects.toThrow(/paused/);
    vi.setSystemTime(new Date("2026-11-22T10:06:00Z"));
    const after = await flagsDemo.answer(s.id, s.current!.id, s.current!.id, null, uuid());
    expect(after.timeUp).toBe(true);
    expect(after.state).toBe("completed");
    expect(after.skipped).toBe(s.total);
    expect(after.elapsedMs).toBe(300_000);
    const bests = await demoPersonalBests();
    expect(bests).toHaveLength(1);
    expect(bests[0]).toMatchObject({ game: "flags", timeLimitSeconds: 300, region: "Europe" });
  });

  it("plays only your own picks in Flags", async () => {
    const s = await flagsDemo.start("country_to_flag", null, "manual", uuid(), { scope: "all", picks: ["IS", "GB"], size: null, limit: null });
    expect(s.entries.map((e) => e.id).sort()).toEqual(["GB", "IS"]);
    expect(s.selectedCodes).toEqual(["GB", "IS"]);
  });

  it("samples Capitals rounds and ranks timed rounds separately", async () => {
    const sample = await capitalsDemo.start("country_to_capital", "all", [], null, uuid(), { scope: "all", picks: [], size: 10, limit: null });
    expect(sample.total).toBe(10);
    expect(sample.ranked).toBe(false);
    const timed = await capitalsDemo.start("country_to_capital", "all", [], null, uuid(), { scope: "all", picks: [], size: null, limit: 600 });
    expect(timed.deadlineAt).toBeTruthy();
    expect(timed.poolSignature).not.toBe(sample.poolSignature);
  });

  it("supports well-known and own-pick Recall sets, and treats a big sample as the whole set", async () => {
    const easy = await recallDemo.start({ kind: "capitals", scope: "all", region: null, size: null, timeLimitSeconds: null, pool: "easy", picks: [] }, uuid());
    const all = await recallDemo.start({ kind: "capitals", scope: "all", region: null, size: null, timeLimitSeconds: null, pool: "all", picks: [] }, uuid());
    expect(easy.total).toBeLessThanOrEqual(all.total); // every demo country is well-known
    expect(easy.ranked).toBe(true);
    const own = await recallDemo.start({ kind: "capitals", scope: "all", region: null, size: 50, timeLimitSeconds: null, pool: "manual", picks: ["IS", "GB"] }, uuid());
    expect(own.total).toBe(2);
    expect(own.size).toBeNull();
    expect(own.ranked).toBe(true);
    expect(own.selectedCodes).toEqual(["GB", "IS"]);
  });
});

describe("survival option (Flags and Capitals)", () => {
  it("round-trips through the URL, never with a sample or a time limit, and not for Recall", () => {
    const survival = choice({ survival: true });
    const url = new URL(setupUrl("flags", survival), "https://atlas.test");
    expect(url.searchParams.get("survival")).toBe("1");
    expect(initialChoice("flags", url.searchParams, ["a", "b"])).toEqual(survival);
    expect(initialChoice("capitals", new URLSearchParams("mode=a&survival=1&size=10&limit=300"), ["a"]))
      .toMatchObject({ survival: true, size: null, limit: null });
    expect(initialChoice("recall", new URLSearchParams("mode=a&survival=1"), ["a"]).survival).toBeUndefined();
    expect(setupUrl("flags", choice())).not.toContain("survival");
  });

  it("keeps survival bests apart and tags the setup", () => {
    const best: PersonalBest = { game: "flags", mode: "a", scope: "all", region: null, pool: "all", selectedCodes: [],
      timeLimitSeconds: null, total: 12, correct: 4, score: 400, maxScore: 1200, elapsedMs: 1000, completedAt: "", runCount: 1, survival: true };
    expect(matchesBest(best, "flags", choice({ survival: true }))).toBe(true);
    expect(matchesBest(best, "flags", choice())).toBe(false);
    expect(matchesBest({ ...best, survival: false }, "flags", choice())).toBe(true);
    expect(describeSetup({ scope: "all", region: null, pool: "all", limit: null, survival: true })).toBe("All countries & territories · Whole world · Survival");
    expect(roundOptions(choice({ survival: true }))).toMatchObject({ survival: true, size: null, limit: null });
    expect(roundOptions(choice())).not.toHaveProperty("survival");
  });

  it("offers Survival in the setup screen, turns off the time limit and starts a survival round", async () => {
    const onStart = vi.fn(async () => undefined);
    const props = {
      eyebrow: "Flags", title: "Flags", intro: "Intro", modes: [{ value: "a", title: "Mode A", text: "Plays mode A." }], places,
      regions: [{ id: "Europe", name: "Europe" }, { id: "Africa", name: "Africa" }], unit: () => "flags",
      initial: choice({ limit: 300 }), resume: [], resumeEmpty: "None", bests: [], onStart,
    };
    const flags = render(createElement(MemoryRouter, null, createElement(GameSetup, { game: "flags", ...props })));
    fireEvent.click(screen.getByRole("button", { name: "Survival" }));
    expect(screen.getByRole("button", { name: "Survival" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "5 min" })).toBeDisabled();
    expect(screen.getByText(/until your first miss/)).toBeInTheDocument();
    fireEvent.submit(screen.getByRole("button", { name: "Survival" }).closest("form")!);
    await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1));
    expect(onStart.mock.calls[0]).toEqual([expect.objectContaining({ survival: true, size: null, limit: null })]);
    flags.unmount();
    render(createElement(MemoryRouter, null, createElement(GameSetup, { game: "recall", ...props })));
    expect(screen.queryByRole("button", { name: "Survival" })).toBeNull();
  });
});

describe("setup screen look and clarity", () => {
  beforeEach(() => cleanup());
  afterEach(() => cleanup());
  const props = {
    eyebrow: "Flags", title: "Flags", intro: "Intro",
    modes: [{ value: "a", title: "Mode A", text: "Plays mode A." }, { value: "b", title: "Mode B", text: "Plays mode B." }],
    places, regions: [{ id: "Europe", name: "Europe" }, { id: "Africa", name: "Africa" }],
    unit: (count: number) => (count === 1 ? "place" : "places"), initial: choice(), resume: [], resumeEmpty: "None", bests: [] as PersonalBest[],
    onStart: vi.fn(async () => undefined),
  };
  const show = (extra: Partial<typeof props> = {}, path = "/flags") =>
    render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(GameSetup, { game: "flags", ...props, ...extra })));

  it("shows the modes as selectable cards with their place count and best", () => {
    const best: PersonalBest = { game: "flags", mode: "b", scope: "all", region: null, pool: "all", selectedCodes: [],
      timeLimitSeconds: null, total: 2, correct: 2, score: 2, maxScore: 2, elapsedMs: 1000, completedAt: "", runCount: 1 };
    show({ bests: [best] });
    const a = screen.getByRole("button", { name: "Mode A" });
    const b = screen.getByRole("button", { name: "Mode B" });
    expect(a).toHaveAttribute("aria-pressed", "true");
    expect(a).toHaveAccessibleDescription(/Plays mode A\. 3 places/);
    expect(b).toHaveAccessibleDescription(/2 places Best 2\/2/);
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(a).toHaveAttribute("aria-pressed", "false");
  });

  it("says before the start whether a round is ranked or practice", () => {
    const many = Array.from({ length: 12 }, (_, i): SetupPlace => ({ code: `P${i}`, name: `Place ${i}`, region: "Europe", un: true, easy: true, alpha2: null, modes: ["a"] }));
    show({ places: many });
    expect(screen.getByText(/^Ranked/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "10 random" }));
    expect(screen.getByText("Practice · not ranked")).toBeInTheDocument();
    expect(screen.getByText("Random samples never set a personal best.")).toBeInTheDocument();
  });

  it("notes a remembered setup, but not for a replay link", () => {
    localStorage.setItem("atlas-setup-flags", JSON.stringify({ mode: "b" }));
    const remembered = show();
    expect(screen.getByText("Your last setup on this device is selected.")).toBeInTheDocument();
    remembered.unmount();
    show({}, "/flags?mode=a");
    expect(screen.queryByText("Your last setup on this device is selected.")).toBeNull();
  });

  it("draws the time left of a timed round as a timer bar", () => {
    render(createElement(TimeLeft, { ms: 90_000, totalMs: 300_000 }));
    expect(screen.getByRole("timer")).toHaveAccessibleName("Time left: 90 seconds");
  });
});

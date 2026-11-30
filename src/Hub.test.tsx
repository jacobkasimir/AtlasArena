import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dashboard, EliminationPuzzle } from "./domain";
import type { GameStats } from "./game-setup";

const state = vi.hoisted(() => ({ demo: false }));
const api = vi.hoisted(() => ({
  dashboard: vi.fn(), flagsSetup: vi.fn(), capitalsSetup: vi.fn(), recallSetup: vi.fn(), personalBests: vi.fn(),
  gameStats: vi.fn(), dailyStatus: vi.fn(), reviewSummary: vi.fn(), achievements: vi.fn(), elimCatalog: vi.fn(),
  discovered: vi.fn(), leaderboard: vi.fn(), dailyStart: vi.fn(),
}));
vi.mock("./api", () => ({
  get isDemo() { return state.demo; },
  DEMO_UNAVAILABLE: "ONLINE_ONLY",
  api,
}));
import Hub, { continueItems, overviewTiles } from "./Hub";

const online = (feature: string) => Promise.reject(new Error(`ONLINE_ONLY: ${feature}`));

const dashboard = (extra: Partial<Dashboard> = {}): Dashboard => ({
  profile: { username: "Ana", avatar: 0, favorites: [], xp: 120 },
  totals: { games: 3, correct: 20, incorrect: 10 },
  best: { classic: 800 },
  sessions: [],
  ...extra,
});
const stats: GameStats = {
  flags: { rounds: 2, correct: 15, answered: 20, timeMs: 1000, lastPlayedAt: "2026-11-25T10:00:00Z", places: 12 },
  capitals: { rounds: 1, correct: 5, answered: 10, timeMs: 1000, lastPlayedAt: "2026-11-24T10:00:00Z", places: 5 },
  recall: { rounds: 0, correct: 0, answered: 0, timeMs: 0, lastPlayedAt: null, places: 0 },
};
const puzzle = (id: string, extra: Partial<EliminationPuzzle> = {}): EliminationPuzzle => ({
  id, difficulty: "easy", number: 1, pool: "un", timeLimitSeconds: 300, groups: 4, total: 16, plays: 0, best: null, activeId: null, ...extra,
});
const flagsSetup = (sessions: unknown[]) => ({ regions: [], summary: {}, countries: [], activeSessions: sessions, rulesVersion: 1, competitiveXp: false });

beforeEach(() => {
  state.demo = false;
  api.dashboard.mockResolvedValue(dashboard());
  api.flagsSetup.mockResolvedValue(flagsSetup([]));
  api.capitalsSetup.mockResolvedValue({ countries: [], regions: [], activeSessions: [] });
  api.recallSetup.mockResolvedValue({ catalog: [], activeSessions: [], bests: [], recalled: { countries: [], capitals: [] } });
  api.personalBests.mockResolvedValue([]);
  api.gameStats.mockResolvedValue(stats);
  api.dailyStatus.mockResolvedValue({ day: "2026-11-26", available: true, sessionId: null, state: null, score: null, correct: null, rank: null, players: 4, streak: { current: 5, best: 9 }, top: [] });
  api.reviewSummary.mockResolvedValue({ open: 3, byKind: { quiz: 3 }, activeId: null, cleared: 1 });
  api.achievements.mockResolvedValue([]);
  api.elimCatalog.mockResolvedValue([puzzle("easy-1", { plays: 2 })]);
  api.discovered.mockResolvedValue({ codes: ["DE", "FR"], bySource: { flags: 2, capitals: 0, recall: 0, quiz: 0 }, total: 2 });
});
afterEach(() => { cleanup(); Object.values(api).forEach((fn) => fn.mockReset()); localStorage.clear(); });

const renderHub = () => render(<MemoryRouter initialEntries={["/home"]}><Hub /></MemoryRouter>);

describe("continueItems", () => {
  it("lists every unfinished round, most recent first, with a live Elimination round on top", () => {
    const items = continueItems({
      quiz: dashboard({ sessions: [
        { id: "q1", mode: "classic", difficulty: "easy", status: "awaiting_answer", score: 40, correct: 2, incorrect: 1, createdAt: "2026-11-25T08:00:00Z" },
        { id: "q2", mode: "timed", difficulty: "hard", status: "completed", score: 90, correct: 9, incorrect: 1, createdAt: "2026-11-26T08:00:00Z" },
      ] }),
      flags: flagsSetup([{ id: "f1", direction: "flag_to_country", region: null, poolTier: "all", total: 20, answered: 5, score: 4, createdAt: "2026-11-26T09:00:00Z", paused: true }]) as never,
      capitals: null,
      recall: null,
      elimination: [puzzle("easy-1"), puzzle("easy-2", { number: 2, activeId: "e1" })],
    });
    expect(items.map((item) => item.id)).toEqual(["e1", "f1", "q1"]);
    expect(items[0]).toMatchObject({ game: "elimination", to: "/elimination/play/e1", title: "Easy puzzle #2" });
    expect(items[1].detail).toMatch(/paused$/);
    expect(items[2]).toMatchObject({ to: "/play/q1", done: 3, total: 0 });
  });

  it("is empty when nothing is running", () => {
    expect(continueItems({ quiz: dashboard(), flags: null, capitals: null, recall: null, elimination: null })).toEqual([]);
  });
});

describe("overviewTiles", () => {
  it("adds up every game and shows streak and discovered places when the server returns them", () => {
    const tiles = overviewTiles({
      quiz: dashboard(), stats, elimination: [puzzle("easy-1", { plays: 2 })],
      daily: { day: "d", available: true, sessionId: null, state: null, score: null, correct: null, rank: null, players: 0, streak: { current: 1, best: 3 }, top: [] },
      discovered: { codes: ["DE"], bySource: { flags: 1, capitals: 0, recall: 0, quiz: 0 }, total: 1 },
    });
    const value = (label: string) => tiles.find((tile) => tile.label === label)?.value;
    expect(tiles.map((tile) => tile.label)).toEqual(["Games played", "Correct answers", "Accuracy", "Daily streak", "Total XP", "Countries discovered"]);
    expect(value("Games played")).toBe("8"); // 3 quiz + 2 flags + 1 capitals + 2 elimination
    expect(value("Correct answers")).toBe("40");
    expect(value("Accuracy")).toBe("67%"); // 40 of 60
    expect(value("Daily streak")).toBe("1 day");
    expect(value("Total XP")).toBe("120");
    expect(value("Countries discovered")).toBe("1");
  });

  it("hides tiles whose source is missing and shows no accuracy without answers", () => {
    const tiles = overviewTiles({ quiz: dashboard({ totals: { games: 0, correct: 0, incorrect: 0 } }), stats: null, elimination: null, daily: null, discovered: null });
    expect(tiles.map((tile) => tile.label)).toEqual(["Games played", "Correct answers", "Accuracy", "Total XP"]);
    expect(tiles.find((tile) => tile.label === "Accuracy")?.value).toBeNull();
    expect(tiles[0].hint).toBe("Quiz");
  });
});

describe("Hub", () => {
  it("shows the hero with level, daily streak and Continue for the most recent round", async () => {
    api.flagsSetup.mockResolvedValue(flagsSetup([{ id: "f1", direction: "country_to_flag", region: null, poolTier: "all", total: 20, answered: 5, score: 4, createdAt: "2026-11-26T09:00:00Z", paused: false }]));
    renderHub();
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome back, Ana." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue Flags/ })).toHaveAttribute("href", "/flags/session/f1");
    expect(screen.getByRole("link", { name: "Play now" })).toHaveAttribute("href", "/quiz");
    expect(screen.getByRole("img", { name: /^Level \d+/ })).toBeInTheDocument();
    expect(screen.getAllByText("5-day streak").length).toBeGreaterThan(0);
    const overview = screen.getByLabelText("Progress overview");
    expect(within(overview).getByText("Countries discovered")).toBeInTheDocument();
    expect(within(overview).getByText("Daily streak")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All statistics →" })).toHaveAttribute("href", "/statistics");
    expect(screen.getByRole("heading", { name: "Continue playing" })).toBeInTheDocument();
    // Elimination card uses the real catalog
    const elimination = screen.getByRole("article", { name: "Elimination" });
    expect(within(elimination).getByText("Puzzles").nextSibling).toHaveTextContent("1");
  });

  it("offers only Play now when nothing is running and hides tiles that failed", async () => {
    api.discovered.mockRejectedValue(new Error("boom"));
    renderHub();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("link", { name: /^Continue/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Play now" })).toBeInTheDocument();
    expect(screen.queryByText("Countries discovered")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Continue playing" })).not.toBeInTheDocument();
  });

  it("explains online-only features in the demo", async () => {
    state.demo = true;
    api.dailyStatus.mockImplementation(() => online("The daily challenge"));
    api.reviewSummary.mockImplementation(() => online("Review my mistakes"));
    api.achievements.mockImplementation(() => online("Achievements"));
    api.elimCatalog.mockImplementation(() => online("Category Elimination"));
    renderHub();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getAllByText(/not in the local demo/)).toHaveLength(4);
    expect(screen.queryByText("Daily streak")).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Elimination" })).getByText("Online only")).toBeInTheDocument();
  });

  it("shows an error with retry when the dashboard fails", async () => {
    api.dashboard.mockRejectedValueOnce(new Error("Network down")).mockResolvedValue(dashboard());
    renderHub();
    expect(await screen.findByText("Network down")).toBeInTheDocument();
    screen.getByRole("button", { name: "Try again" }).click();
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome back, Ana." })).toBeInTheDocument();
  });
});

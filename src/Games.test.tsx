import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EliminationPuzzle } from "./domain";

const state = vi.hoisted(() => ({ demo: false }));
const api = vi.hoisted(() => ({ dashboard: vi.fn(), gameStats: vi.fn(), elimCatalog: vi.fn(), discovered: vi.fn() }));
vi.mock("./api", () => ({ get isDemo() { return state.demo; }, DEMO_UNAVAILABLE: "ONLINE_ONLY", api }));
import Games, { eliminationDifficulties, playedLabel, recentGames, roundStats } from "./Games";

const puzzle = (id: string, extra: Partial<EliminationPuzzle> = {}): EliminationPuzzle => ({
  id, difficulty: "easy", number: 1, pool: "un", timeLimitSeconds: 300, groups: 4, total: 16, plays: 0, best: null, activeId: null, ...extra,
});
const quiz = {
  profile: { username: "Ana", avatar: 0, favorites: [], xp: 50 },
  totals: { games: 4, correct: 30, incorrect: 10 },
  best: { classic: 950 },
  sessions: [{ id: "q1", mode: "timed" as const, difficulty: "easy" as const, status: "completed" as const, score: 10, correct: 1, incorrect: 0, createdAt: "2026-11-20T10:00:00Z" }],
};
const stats = {
  flags: { rounds: 3, correct: 18, answered: 24, timeMs: 1, lastPlayedAt: "2026-11-25T10:00:00Z", places: 14 },
  capitals: { rounds: 0, correct: 0, answered: 0, timeMs: 0, lastPlayedAt: null, places: 0 },
  recall: { rounds: 1, correct: 9, answered: 9, timeMs: 1, lastPlayedAt: "2026-11-22T10:00:00Z", places: 9 },
};

beforeEach(() => {
  state.demo = false;
  api.dashboard.mockResolvedValue(quiz);
  api.gameStats.mockResolvedValue(stats);
  api.elimCatalog.mockResolvedValue([
    puzzle("easy-1", { plays: 1, best: { solved: 16, elapsedMs: 1 } }),
    puzzle("medium-1", { difficulty: "medium", plays: 1, best: { solved: 10, elapsedMs: 1 } }),
    puzzle("medium-2", { difficulty: "medium", number: 2 }),
  ]);
  api.discovered.mockResolvedValue({ codes: ["DE"], bySource: { flags: 1, capitals: 0, recall: 0, quiz: 0 }, total: 1 });
});
afterEach(() => { cleanup(); Object.values(api).forEach((fn) => fn.mockReset()); });

const card = (name: string) => screen.getByRole("article", { name });
const tile = (scope: HTMLElement, label: string) => within(scope).getByText(label).nextSibling as HTMLElement;

it("shows every mode with real totals, mode chips and a Play button", async () => {
  render(<MemoryRouter><Games /></MemoryRouter>);
  await screen.findByRole("heading", { name: "All games" });
  expect(tile(card("Quiz"), "Games")).toHaveTextContent("4");
  expect(tile(card("Quiz"), "Accuracy")).toHaveTextContent("75%");
  expect(tile(card("Quiz"), "Classic best")).toHaveTextContent("950");
  expect(within(card("Quiz")).getByRole("link", { name: /Endless/ })).toHaveAttribute("href", "/quiz?mode=endless");
  expect(tile(card("Flags"), "Correct")).toHaveTextContent("75%");
  expect(tile(card("Flags"), "Flags known")).toHaveTextContent("14");
  expect(within(card("Flags")).getByRole("link", { name: /Country → Flag/ })).toHaveAttribute("href", "/flags?mode=country_to_flag");
  expect(within(card("Flags")).getByRole("link", { name: /Survival/ })).toHaveAttribute("href", "/flags?mode=flag_to_country&survival=1");
  expect(within(card("Capitals")).getByRole("link", { name: /Survival/ })).toHaveAttribute("href", "/capitals?mode=country_to_capital&survival=1");
  expect(within(card("Recall")).queryByRole("link", { name: /Survival/ })).not.toBeInTheDocument();
  expect(within(card("Capitals")).getByText("No finished rounds yet")).toBeInTheDocument();
  expect(tile(card("Elimination"), "Puzzles")).toHaveTextContent("3");
  expect(tile(card("Elimination"), "Played")).toHaveTextContent("2");
  expect(tile(card("Elimination"), "Solved")).toHaveTextContent("1");
  expect(within(card("Elimination")).getByText(/Easy · Medium/)).toBeInTheDocument();
  expect(tile(card("Explorer"), "Discovered")).toHaveTextContent("1");
  expect(within(card("Recall")).getByRole("link", { name: "Play Recall" })).toHaveAttribute("href", "/recall");
});

it("lists recently played games, newest first", async () => {
  render(<MemoryRouter><Games /></MemoryRouter>);
  const section = (await screen.findByRole("heading", { name: "Recently played" })).closest("section")!;
  const links = within(section).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(["/flags", "/recall", "/quiz?mode=timed"]);
});

it("hides totals that are unavailable and marks Elimination online-only in the demo", async () => {
  state.demo = true;
  api.gameStats.mockRejectedValue(new Error("offline"));
  api.elimCatalog.mockRejectedValue(new Error("ONLINE_ONLY: Category Elimination"));
  api.discovered.mockRejectedValue(new Error("offline"));
  render(<MemoryRouter><Games /></MemoryRouter>);
  await screen.findByRole("heading", { name: "All games" });
  expect(within(card("Flags")).queryByText("Rounds")).not.toBeInTheDocument();
  expect(within(card("Elimination")).getByText("Online only")).toBeInTheDocument();
  expect(within(card("Elimination")).queryByText("Puzzles")).not.toBeInTheDocument();
  expect(within(card("Explorer")).queryByText("Discovered")).not.toBeInTheDocument();
});

it("shows an error with retry", async () => {
  api.dashboard.mockRejectedValue(new Error("Network down"));
  render(<MemoryRouter><Games /></MemoryRouter>);
  expect(await screen.findByText("Network down")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

it("has pure helpers for stats, difficulties and dates", () => {
  expect(roundStats(undefined, "x")).toBeUndefined();
  expect(eliminationDifficulties([puzzle("a", { difficulty: "hard" }), puzzle("b")])).toBe("Easy · Hard");
  const now = new Date(2026, 10, 26, 15).getTime();
  expect(playedLabel(new Date(2026, 10, 26, 9).toISOString(), now)).toBe("Today");
  expect(playedLabel(new Date(2026, 10, 25, 23).toISOString(), now)).toBe("Yesterday");
  expect(playedLabel(new Date(2026, 10, 22, 9).toISOString(), now)).toBe("4 days ago");
  expect(recentGames({ quiz: { ...quiz, sessions: [] }, stats: null })).toEqual([]);
});

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Dashboard, DailyStatus } from "./domain";
import type { GameStats, PersonalBest } from "./game-setup";
import type { Discovered } from "./discovered";

const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(), gameStats: vi.fn(), personalBests: vi.fn(), discovered: vi.fn(), dailyStatus: vi.fn(),
}));
vi.mock("./api", () => ({ DEMO_UNAVAILABLE: "ONLINE_ONLY", isDemo: false, api: mocks }));

import StatisticsPage from "./StatisticsPage";

afterEach(cleanup);

const dashboard: Dashboard = {
  profile: { username: "Mira", avatar: 0, favorites: [], xp: 500 },
  totals: { games: 12, correct: 90, incorrect: 30 },
  best: { classic: 840, timed: 1200 },
  sessions: [],
};
const stats: GameStats = {
  flags: { rounds: 4, correct: 45, answered: 50, timeMs: 125_000, lastPlayedAt: "2026-11-20T10:00:00Z", places: 40 },
  capitals: { rounds: 0, correct: 0, answered: 0, timeMs: 0, lastPlayedAt: null, places: 0 },
  recall: { rounds: 2, correct: 30, answered: 60, timeMs: 60_000, lastPlayedAt: null, places: 30 },
};
const best = (game: PersonalBest["game"], mode: string): PersonalBest => ({
  game, mode, scope: "un", region: "Europe", pool: "all", selectedCodes: [], timeLimitSeconds: null, total: 44,
  correct: 40, score: 400, maxScore: 440, elapsedMs: 90_000, completedAt: "2026-11-20T10:00:00Z", runCount: 2,
});
const discovered: Discovered = { codes: [], total: 57, bySource: { quiz: 10, flags: 40, capitals: 0, recall: 30 } };
const daily = { streak: { current: 4, best: 9 }, state: "completed" } as DailyStatus;

beforeEach(() => {
  mocks.dashboard.mockResolvedValue(dashboard);
  mocks.gameStats.mockResolvedValue(stats);
  mocks.personalBests.mockResolvedValue([best("flags", "flag_to_country"), best("recall", "countries")]);
  mocks.discovered.mockResolvedValue(discovered);
  mocks.dailyStatus.mockResolvedValue(daily);
});

const renderPage = (path = "/statistics") =>
  render(<MemoryRouter initialEntries={[path]}><StatisticsPage /></MemoryRouter>);

it("shows level, quiz totals, per-game statistics, bests, discovered places and the daily streak", async () => {
  renderPage();
  expect(screen.getByRole("heading", { level: 1, name: "Your progress" })).toBeInTheDocument();
  const level = await screen.findByRole("region", { name: "Level 5" });
  expect(level).toHaveTextContent("150 XP to level 6");
  expect(within(level).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");

  const quiz = screen.getByRole("region", { name: "Quiz" });
  expect(quiz).toHaveTextContent("Games finished12");
  expect(quiz).toHaveTextContent("Accuracy75%");
  expect(quiz).toHaveTextContent("Classic Quiz840");
  expect(quiz).toHaveTextContent("Timed Challenge1,200");

  const flags = screen.getByRole("article", { name: "Flags" });
  expect(flags).toHaveTextContent("Rounds finished4");
  expect(flags).toHaveTextContent("Accuracy90%");
  expect(flags).toHaveTextContent("Time played2:05");
  expect(flags).toHaveTextContent("Personal bests1");
  expect(screen.getByRole("article", { name: "Recall" })).toHaveTextContent("Found50%");
  expect(screen.getByText("Time played:").parentElement).toHaveTextContent("3:05");

  const discoveredPanel = screen.getByRole("region", { name: "Countries discovered" });
  expect(discoveredPanel).toHaveTextContent("57 places");
  expect(within(discoveredPanel).getByRole("progressbar", { name: "Flags" })).toHaveAttribute("aria-valuenow", "40");

  const streak = screen.getByRole("region", { name: "Daily streak" });
  expect(streak).toHaveTextContent("Current streak4 days");
  expect(streak).toHaveTextContent("Best streak9 days");

  const bests = screen.getByRole("region", { name: "Personal bests" });
  fireEvent.click(within(bests).getByRole("button", { name: /^Recall/ }));
  expect(within(bests).queryByText("Flag → Country")).not.toBeInTheDocument();
  expect(within(bests).getByText("Name the countries")).toBeInTheDocument();
  fireEvent.click(within(bests).getByRole("button", { name: /^Capitals/ }));
  expect(within(bests).getByText(/No personal bests yet/)).toBeInTheDocument();

  expect(screen.getByRole("region", { name: "How XP works" })).toBeInTheDocument();
});

it("in the demo: daily streak is online only and missing discovered data is hidden", async () => {
  mocks.dailyStatus.mockRejectedValue(new Error("ONLINE_ONLY: The daily challenge needs an online account"));
  mocks.discovered.mockRejectedValue(new Error("boom"));
  renderPage();
  const streak = await screen.findByRole("region", { name: "Daily streak" });
  expect(streak).toHaveTextContent(/need an online account/);
  expect(screen.queryByRole("region", { name: "Countries discovered" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Quiz" })).toBeInTheDocument();
});

it("shows an error with retry, and still explains XP", async () => {
  mocks.gameStats.mockRejectedValueOnce(new Error("Network down"));
  renderPage("/statistics#xp-rules");
  expect(await screen.findByRole("alert")).toHaveTextContent("Network down");
  expect(screen.getByRole("region", { name: "How XP works" })).toHaveAttribute("id", "xp-rules");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("region", { name: "Level 5" })).toBeInTheDocument();
});

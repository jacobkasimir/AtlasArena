import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EliminationPuzzle, Leaderboard } from "./domain";

const state = vi.hoisted(() => ({ demo: false }));
const api = vi.hoisted(() => ({
  dailyStatus: vi.fn(), dailyStart: vi.fn(), reviewSummary: vi.fn(), elimCatalog: vi.fn(), elimStart: vi.fn(), leaderboard: vi.fn(),
}));
vi.mock("./api", () => ({ get isDemo() { return state.demo; }, DEMO_UNAVAILABLE: "ONLINE_ONLY", api }));
import Challenges, { nextPuzzle } from "./Challenges";

const puzzle = (id: string, extra: Partial<EliminationPuzzle> = {}): EliminationPuzzle => ({
  id, difficulty: "easy", number: Number(id.split("-")[1]), pool: "un", timeLimitSeconds: 300, groups: 4, total: 16, plays: 0, best: null, activeId: null, ...extra,
});
const player = { rank: 1, username: "Ana", avatar: 0, xp: 900, points: 900, level: 7, games: 5, accuracy: 80, bestStreak: 9, dailyStreak: 2, lastPlayedAt: null, isYou: true };
const board = (period: "all" | "week"): Leaderboard => ({ period, totalPlayers: 1, currentRank: 1, players: [{ ...player, points: period === "week" ? 120 : 900 }], you: player, ahead: null });
const online = (feature: string) => Promise.reject(new Error(`ONLINE_ONLY: ${feature}`));

beforeEach(() => {
  state.demo = false;
  api.dailyStatus.mockResolvedValue({ day: "2026-11-26", available: true, sessionId: null, state: null, score: null, correct: null, rank: null, players: 2, streak: { current: 4, best: 6 }, top: [] });
  api.reviewSummary.mockResolvedValue({ open: 12, byKind: { quiz: 12 }, activeId: null, cleared: 2 });
  api.elimCatalog.mockResolvedValue([puzzle("easy-1", { plays: 1, best: { solved: 16, elapsedMs: 1 } }), puzzle("easy-2")]);
  api.leaderboard.mockImplementation((period: "all" | "week") => Promise.resolve(board(period)));
});
afterEach(() => { cleanup(); Object.values(api).forEach((fn) => fn.mockReset()); });

const renderPage = () => render(
  <MemoryRouter initialEntries={["/challenges"]}>
    <Routes>
      <Route path="/challenges" element={<Challenges />} />
      <Route path="/elimination/play/:id" element={<h1>Elimination round</h1>} />
    </Routes>
  </MemoryRouter>,
);

it("picks the next Elimination puzzle: running, then new, then unsolved", () => {
  const solved = { solved: 16, elapsedMs: 1 };
  expect(nextPuzzle([puzzle("easy-1"), puzzle("easy-2", { activeId: "s9" })])?.reason).toBe("active");
  expect(nextPuzzle([puzzle("easy-1", { plays: 1, best: solved }), puzzle("easy-2")])?.puzzle.id).toBe("easy-2");
  expect(nextPuzzle([puzzle("easy-1", { plays: 1, best: { solved: 3, elapsedMs: 1 } })])?.reason).toBe("unsolved");
  expect(nextPuzzle([puzzle("easy-1", { plays: 1, best: solved })])).toBeNull();
});

it("shows the daily challenge, open mistakes, the next puzzle and the leaderboard", async () => {
  renderPage();
  const daily = await screen.findByRole("article", { name: "Daily challenge" });
  expect(within(daily).getByRole("button", { name: /Play today's challenge/ })).toBeInTheDocument();
  expect(within(daily).getByText("4-day streak")).toBeInTheDocument();
  const review = screen.getByRole("article", { name: "Review my mistakes" });
  expect(within(review).getByRole("link", { name: "Review 10 mistakes →" })).toHaveAttribute("href", "/review");
  const elim = screen.getByRole("article", { name: "Elimination puzzle" });
  expect(within(elim).getByText("Easy #2")).toBeInTheDocument();
  expect(within(elim).getByText("1/2")).toBeInTheDocument();
  expect(await screen.findByRole("region", { name: "Your standing" })).toHaveTextContent("900");
  expect(api.leaderboard).toHaveBeenLastCalledWith("all");
  fireEvent.click(screen.getByRole("button", { name: "This week" }));
  expect(api.leaderboard).toHaveBeenLastCalledWith("week");
  expect(screen.getByRole("button", { name: "This week" })).toHaveAttribute("aria-pressed", "true");
  expect((await screen.findAllByText(/XP this week/)).length).toBeGreaterThan(0);
});

it("starts the suggested puzzle on the server and opens it", async () => {
  api.elimStart.mockResolvedValue({ id: "run-1" });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Play puzzle #2/ }));
  expect(await screen.findByRole("heading", { name: "Elimination round" })).toBeInTheDocument();
  expect(api.elimStart).toHaveBeenCalledWith("easy-2", expect.any(String));
});

it("explains online-only cards in the demo and still shows the leaderboard", async () => {
  state.demo = true;
  api.dailyStatus.mockImplementation(() => online("The daily challenge"));
  api.reviewSummary.mockImplementation(() => online("Review my mistakes"));
  api.elimCatalog.mockImplementation(() => online("Category Elimination"));
  renderPage();
  await screen.findByRole("article", { name: "Daily challenge" });
  expect(screen.getAllByText(/not in the local demo/)).toHaveLength(3);
  await waitFor(() => expect(screen.getByRole("region", { name: "Your standing" })).toBeInTheDocument());
});

it("shows a leaderboard error with retry", async () => {
  api.leaderboard.mockRejectedValueOnce(new Error("Rate limited")).mockImplementation((period: "all" | "week") => Promise.resolve(board(period)));
  renderPage();
  expect(await screen.findByText("Rate limited")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("region", { name: "Your standing" })).toBeInTheDocument();
});

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dashboard, PlayableQuestion, QuizCatalogRow, ResultView, Review, View } from "./domain";

const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  quizCatalog: vi.fn(),
  play: vi.fn(),
  view: vi.fn(),
  answer: vi.fn(),
  next: vi.fn(),
  result: vi.fn(),
  deleteRun: vi.fn(),
}));
vi.mock("./api", () => ({ api: mocks, isDemo: false }));
vi.mock("./analytics", () => ({ track: vi.fn() }));
vi.mock("./sound", () => ({ cue: vi.fn(), playSound: vi.fn() }));
vi.mock("./Auth", () => ({ GuestSessionRecovery: () => null }));

import { Game, QuizSetup, Results, timedRemaining } from "./Quiz";

const dashboard: Dashboard = {
  profile: { username: "Tester", avatar: 0, favorites: [], xp: 540 },
  totals: { games: 3, correct: 20, incorrect: 10 },
  best: { classic: 900 },
  sessions: [],
};

const q = (id: string, prompt: string): PlayableQuestion => ({
  id,
  prompt,
  category: "geography",
  subcategory: "capitals",
  difficulty: "easy",
  type: "mc",
  options: [
    { id: id + "a", label: "Paris" },
    { id: id + "b", label: "Rome" },
    { id: id + "c", label: "Bern" },
    { id: id + "d", label: "Oslo" },
  ],
});
const stats = { score: 0, correct: 0, incorrect: 0, streak: 0, bestStreak: 0, averageMs: 0, xp: 0 };
const now = "2026-11-26T12:00:00.000Z";
const baseView = (patch: Partial<View>): View => ({
  id: "s1",
  version: 1,
  mode: "classic",
  difficulty: "easy",
  status: "awaiting_answer",
  serverNow: now,
  deadline: null,
  current: null,
  feedback: null,
  reviews: [],
  stats,
  total: 2,
  answered: 0,
  ...patch,
});
const review = (questionId: string, prompt: string, chosen: string, correctAnswer: string, points: number): Review => ({
  questionId,
  prompt,
  chosen,
  correctAnswer,
  correct: chosen === correctAnswer,
  explanation: `${correctAnswer} is right.`,
  source: "https://example.org/source",
  points,
  responseMs: 2000,
  subcategory: "capitals",
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/quiz" element={<QuizSetup />} />
        <Route path="/play/:id" element={<Game />} />
        <Route path="/results/:id" element={<Results />} />
        <Route path="/home" element={<h1>Home page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mocks.dashboard.mockResolvedValue(dashboard);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("QuizSetup", () => {
  const rows: QuizCatalogRow[] = [
    { topic: "capitals", difficulty: "easy", kind: "mc", count: 12 },
    { topic: "capitals", difficulty: "medium", kind: "mc", count: 3 },
    { topic: "flags", difficulty: "hard", kind: "tf", count: 20 },
  ];

  it("shows four mode cards, live counts and disables combinations that can't fill a round", async () => {
    mocks.quizCatalog.mockResolvedValue(rows);
    renderAt("/quiz");
    expect(screen.getByRole("radio", { name: /Classic/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Practice/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Timed/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Endless · survival, 3 lives/ })).toBeInTheDocument();

    const difficulty = screen.getByRole("group", { name: "Difficulty" });
    // Classic needs ten multiple-choice questions: easy has 12, medium 3, hard only true/false.
    expect(await within(difficulty).findByRole("button", { name: "Easy 12" })).toBeEnabled();
    expect(within(difficulty).getByRole("button", { name: "Medium 3" })).toBeDisabled();
    expect(within(difficulty).getByRole("button", { name: "Hard 0" })).toBeDisabled();

    // Endless draws from the chosen tier and above, any question type, and needs one question.
    fireEvent.click(screen.getByRole("radio", { name: /Endless/ }));
    expect(within(difficulty).getByRole("button", { name: "Medium 23" })).toBeEnabled();
    expect(within(difficulty).getByRole("button", { name: "Hard 20" })).toBeEnabled();
    expect(screen.getByText("Starting difficulty")).toBeInTheDocument();
  });

  it("starts the chosen setup on the server and remembers it", async () => {
    mocks.quizCatalog.mockResolvedValue(rows);
    mocks.play.mockResolvedValue({ id: "s1" });
    mocks.view.mockReturnValue(new Promise(() => {}));
    renderAt("/quiz");
    fireEvent.click(screen.getByRole("radio", { name: /Practice/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Capitals 12" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    await waitFor(() => expect(mocks.play).toHaveBeenCalledWith("practice", ["capitals"], "easy", undefined, 10));
    expect(JSON.parse(localStorage.getItem("atlas-setup-quiz") ?? "{}")).toMatchObject({
      mode: "practice",
      category: "capitals",
    });
  });

  it("lists unfinished runs to resume", async () => {
    mocks.quizCatalog.mockResolvedValue(rows);
    mocks.dashboard.mockResolvedValue({
      ...dashboard,
      sessions: [
        { id: "old", mode: "timed", difficulty: "hard", status: "awaiting_answer", score: 120, correct: 2, incorrect: 1 },
      ],
    });
    renderAt("/quiz");
    expect(await screen.findByText("Hard · 3 answered · 120 pts")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Resume" })).toHaveAttribute("href", "/play/old");
  });
});

describe("Game and results", () => {
  it("plays a full round with feedback after every answer and shows the server results", async () => {
    const q1 = q("q1", "Capital of France?");
    const q2 = q("q2", "Capital of Italy?");
    const r1 = review("q1", q1.prompt, "Paris", "Paris", 100);
    const r2 = review("q2", q2.prompt, "Bern", "Rome", 0);
    mocks.view.mockResolvedValue(baseView({ current: q1 }));
    mocks.answer
      .mockResolvedValueOnce(
        baseView({
          version: 2,
          status: "showing_feedback",
          current: q1,
          feedback: r1,
          reviews: [r1],
          answered: 1,
          stats: { ...stats, score: 100, correct: 1, streak: 1, bestStreak: 1 },
        }),
      )
      .mockResolvedValueOnce(
        baseView({
          version: 4,
          status: "completed",
          current: null,
          feedback: r2,
          reviews: [r1, r2],
          answered: 2,
          stats: { ...stats, score: 100, correct: 1, incorrect: 1, bestStreak: 1, averageMs: 2000, xp: 40 },
        }),
      );
    mocks.next.mockResolvedValue(
      baseView({ version: 3, current: q2, reviews: [r1], answered: 1, stats: { ...stats, score: 100, correct: 1, streak: 1, bestStreak: 1 } }),
    );
    const result: ResultView = {
      ...baseView({
        status: "completed",
        reviews: [r1, r2],
        answered: 2,
        stats: { ...stats, score: 100, correct: 1, incorrect: 1, bestStreak: 1, averageMs: 2000, xp: 40 },
      }),
      categories: [],
      country: null,
      questionCount: 10,
      contextSaved: true,
      previousBest: 80,
    };
    mocks.result.mockResolvedValue(result);

    renderAt("/play/s1");
    expect(await screen.findByRole("heading", { level: 1, name: "Capital of France?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Classic Quiz" })).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    expect(screen.queryByText("Time left")).not.toBeInTheDocument();

    // Number key 1 answers with the first option.
    fireEvent.keyDown(window, { key: "1", code: "Digit1" });
    await waitFor(() => expect(mocks.answer).toHaveBeenCalledWith("s1", "q1", "q1a"));
    expect(await screen.findByText("Paris is right.")).toBeInTheDocument();
    expect(screen.getByText("+100 points")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Paris\s*Correct/ })).toBeDisabled();
    // The feedback still belongs to question 1 (the server already counts it as answered).
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next question →" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Capital of Italy?" })).toBeInTheDocument();
    expect(screen.getByText("Question 2 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bern/ }));

    // The last answer is held on screen with its feedback until the player finishes the round.
    expect(await screen.findByText("Rome is right.")).toBeInTheDocument();
    expect(screen.getByText("Rome", { selector: "strong" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish round · See results →" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Classic Quiz results" })).toBeInTheDocument();
    expect(screen.getByText("Points: 100")).toBeInTheDocument();
    expect(screen.getByText(/New personal best/)).toBeInTheDocument();
    expect(screen.getByText("(was 80)")).toBeInTheDocument();
    const roundStats = screen.getByLabelText("Round statistics");
    expect(screen.getByText("50%").closest("figure")).toHaveTextContent("1 of 2 right");
    expect(within(roundStats).getByText("2.0s")).toBeInTheDocument();
    expect(within(roundStats).getByText("Average response")).toBeInTheDocument();
    expect(await screen.findByText(/\+40 XP/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your answer review" })).toBeInTheDocument();
    // Mistakes first: the missed Italy question is listed, the correct one only under "All".
    expect(screen.getByText("Capital of Italy?")).toBeInTheDocument();
    expect(screen.queryByText("Capital of France?")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Review my mistakes/ })).toHaveAttribute("href", "/review");

    mocks.play.mockResolvedValue({ id: "s2" });
    mocks.view.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
    await waitFor(() => expect(mocks.play).toHaveBeenCalledWith("classic", [], "easy", undefined, 10));
  });

  it("shows lives for Endless instead of a question count", async () => {
    mocks.view.mockResolvedValue(
      baseView({ mode: "endless", total: 1000, current: q("q1", "Capital of Norway?"), stats: { ...stats, incorrect: 1 } }),
    );
    renderAt("/play/s1");
    expect(await screen.findByLabelText("2 of 3 lives left")).toBeInTheDocument();
    expect(screen.getByText("Question 1")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar", { name: /Question progress/ })).not.toBeInTheDocument();
  });

  it("leaves through the confirm dialog and can delete the run", async () => {
    mocks.view.mockResolvedValue(baseView({ current: q("q1", "Capital of France?") }));
    mocks.deleteRun.mockResolvedValue(undefined);
    renderAt("/play/s1");
    fireEvent.click(await screen.findByRole("button", { name: "Leave run" }));
    const dialog = screen.getByRole("dialog", { name: "Leave this run?" });
    expect(within(dialog).getByRole("button", { name: "Continue playing" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete this run instead" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Delete this run?" })).getByRole("button", { name: "Delete run" }));
    await waitFor(() => expect(mocks.deleteRun).toHaveBeenCalledWith("s1"));
    expect(await screen.findByText("Home page")).toBeInTheDocument();
  });
});

describe("Timed", () => {
  it("counts down from the server deadline and freezes while feedback is open", () => {
    const deadline = "2026-11-26T12:00:30.000Z";
    const serverNow = Date.parse(now);
    expect(timedRemaining({ deadline, status: "awaiting_answer", serverNow: now }, serverNow, 0)).toBe(30_000);
    expect(timedRemaining({ deadline, status: "awaiting_answer", serverNow: now }, serverNow + 10_000, 0)).toBe(20_000);
    // Client clock 5 s behind the server: the offset keeps the server's view of time.
    expect(timedRemaining({ deadline, status: "awaiting_answer", serverNow: now }, serverNow - 5_000, 5_000)).toBe(30_000);
    expect(timedRemaining({ deadline, status: "showing_feedback", serverNow: "2026-11-26T12:00:12.000Z" }, serverNow + 50_000, 0)).toBe(18_000);
    expect(timedRemaining({ deadline: null, status: "awaiting_answer", serverNow: now }, serverNow, 0)).toBeNull();
  });

  it("shows the timer, then asks the server to finish an expired run and opens the results", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const start = Date.now();
    const serverNow = new Date(start).toISOString();
    const deadline = new Date(start + 1_500).toISOString();
    const running = baseView({ mode: "timed", total: 1000, serverNow, deadline, current: q("q1", "Capital of Spain?") });
    mocks.view.mockResolvedValueOnce(running).mockResolvedValue({ ...running, version: 2, status: "completed", current: null });
    mocks.result.mockReturnValue(new Promise(() => {}));
    renderAt("/play/s1");
    expect(await screen.findByText("Time left")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveAccessibleName(/Time left: [12] seconds/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    await waitFor(() => expect(mocks.view.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(mocks.result).toHaveBeenCalledWith("s1"));
  });
});

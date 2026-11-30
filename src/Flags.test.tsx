import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FlagsChoice, FlagsSession } from "./domain";
import { NUMBER_BUFFER_DELAY_MS } from "./keys";
import { reloadPrefs, setPref } from "./prefs";

const api = vi.hoisted(() => ({
  flagsResume: vi.fn(),
  flagsAnswer: vi.fn(),
  flagsPause: vi.fn(),
  flagsView: vi.fn(),
  flagsNext: vi.fn(),
  flagsResults: vi.fn(),
  flagsStart: vi.fn(),
}));
vi.mock("./api", () => ({ isDemo: false, DEMO_UNAVAILABLE: "ONLINE_ONLY", api }));
import Flags from "./Flags";

const choices = (count: number): FlagsChoice[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `c${index + 1}`,
    choicePosition: index + 1,
    flagSvgUrl: null,
    flagPngUrl: null,
    flagDescription: null,
  }));

const session = (count: number): FlagsSession => ({
  id: "s1",
  direction: "country_to_flag",
  region: "Europe",
  poolTier: "all",
  poolSignature: "sig",
  rulesVersion: 1,
  state: "active",
  paused: false,
  createdAt: new Date().toISOString(),
  completedAt: null,
  elapsedMs: 0,
  serverNow: new Date().toISOString(),
  total: count,
  maxScore: count * 100,
  answered: 0,
  score: 0,
  correct: 0,
  incorrect: 0,
  skipped: 0,
  hintsUsed: 0,
  current: {
    id: "e1",
    position: 1,
    name: "Austria",
    region: "Europe",
    outcome: "pending",
    attempts: 0,
    wrongChoiceIds: [],
    hintUsed: false,
    points: 0,
    flagSvgUrl: null,
    flagPngUrl: null,
    flagDescription: null,
    correctChoiceId: null,
  },
  entries: [],
  finalBadge: null,
  topFive: [],
  choices: choices(count),
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/flags/*" element={<Flags />} />
      </Routes>
    </MemoryRouter>,
  );

const play = async (count: number, base: FlagsSession = session(count)) => {
  api.flagsResume.mockResolvedValue(base);
  api.flagsPause.mockResolvedValue({ ...base, paused: true, state: "paused" });
  api.flagsAnswer.mockReturnValue(new Promise(() => {}));
  render(
    <MemoryRouter initialEntries={["/flags/session/s1"]}>
      <Routes>
        <Route path="/flags/*" element={<Flags />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("group", { name: "Flag options" });
  await act(async () => {});
};
const press = (key: string) => fireEvent.keyDown(document.body, { key });
const pickedChoice = () => api.flagsAnswer.mock.calls[0]?.[2];

beforeEach(() => {
  localStorage.clear();
  reloadPrefs();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.values(api).forEach((fn) => fn.mockReset());
});

it("numbers every flag, also in rounds with more than nine", async () => {
  await play(25);
  const grid = screen.getByRole("group", { name: "Flag options" });
  const badges = [...grid.querySelectorAll(".geo-flag-option .keycap")].map((badge) => badge.textContent);
  expect(badges).toHaveLength(25);
  expect(badges[0]).toBe("1");
  expect(badges[24]).toBe("25");
});

it("picks a single digit at once when nine or fewer flags are shown", async () => {
  await play(6);
  press("4");
  expect(api.flagsAnswer).toHaveBeenCalledTimes(1);
  expect(pickedChoice()).toBe("c4");
});

it("builds a typed number, shows it and picks it with Enter", async () => {
  await play(25);
  press("1");
  expect(screen.getByText("Flag #", { exact: false })).toHaveTextContent("Flag #1");
  press("2");
  // 12 of 25: no third digit can still fit, so it is picked right away.
  expect(pickedChoice()).toBe("c12");
  expect(api.flagsAnswer).toHaveBeenCalledTimes(1);
});

it("picks a pending number after a short pause, edits with Backspace and never answers twice", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await play(25);
  press("2");
  press("Backspace");
  press("1");
  expect(document.querySelector(".flags-number-entry.is-active")).toHaveTextContent("Flag #1");
  act(() => {
    vi.advanceTimersByTime(NUMBER_BUFFER_DELAY_MS + 10);
  });
  expect(pickedChoice()).toBe("c1");
  // The answer is still being checked: further keys are ignored by the double-submit guard.
  press("3");
  press("Enter");
  expect(api.flagsAnswer).toHaveBeenCalledTimes(1);
});

it("clears a typed number with Escape and ignores digits typed into a field", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await play(25);
  press("2");
  press("Escape");
  act(() => {
    vi.advanceTimersByTime(NUMBER_BUFFER_DELAY_MS * 2);
  });
  expect(api.flagsAnswer).not.toHaveBeenCalled();
  const input = document.createElement("input");
  document.body.append(input);
  fireEvent.keyDown(input, { key: "5" });
  expect(api.flagsAnswer).not.toHaveBeenCalled();
  input.remove();
});

it("does nothing when number keys are turned off", async () => {
  setPref("numberKeys", false);
  await play(6);
  press("2");
  expect(api.flagsAnswer).not.toHaveBeenCalled();
  expect(document.querySelector(".geo-flag-option .keycap")).toBeNull();
});

it("renders the flag options as answer cards inside the game shell with one roving tab stop", async () => {
  await play(6);
  const grid = screen.getByRole("group", { name: "Flag options" });
  const buttons = within(grid).getAllByRole("button", { name: /^Flag option \d+$/ });
  expect(buttons).toHaveLength(6);
  expect(buttons.every((button) => button.classList.contains("answer"))).toBe(true);
  expect(buttons.filter((button) => button.tabIndex === 0)).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1, name: "Austria" })).toBeTruthy();
  expect(screen.getByRole("progressbar", { name: "Flags answered" })).toBeTruthy();
  expect(screen.getByText("Flag 1 of 6")).toBeTruthy();
});

it("reserves the feedback slot above the flag grid before any feedback", async () => {
  await play(6);
  const slot = document.querySelector(".geo-feedback-slot");
  expect(slot).not.toBeNull();
  const notice = slot?.querySelector(".geo-notice");
  expect(notice).toHaveAttribute("role", "status");
  expect(notice?.textContent).toBe("");
  // The slot sits between the country name and the grid and has a reserved height, so feedback can't move the grid.
  expect(slot?.nextElementSibling?.classList.contains("geo-flag-board")).toBe(true);
});

it("shows the correct flag after a miss and ends a survival round on it", async () => {
  const base = { ...session(4), survival: true };
  await play(4, base);
  expect(screen.getByLabelText("1 of 1 lives left")).toBeTruthy();
  expect(screen.getByText(/Survival · first miss ends/)).toBeTruthy();
  const missed: FlagsSession = {
    ...base,
    answered: 1,
    incorrect: 1,
    current: { ...base.current!, outcome: "incorrect", attempts: 3, wrongChoiceIds: ["c1", "c3", "c4"], correctChoiceId: "c2" },
    entries: [{ ...base.current!, outcome: "incorrect", attempts: 3, wrongChoiceIds: ["c1", "c3", "c4"], correctChoiceId: "c2" }],
    actionResult: { type: "answer", outcome: "not_solved", remainingAttempts: 0 },
  };
  api.flagsAnswer.mockResolvedValueOnce(missed);
  press("1");
  expect(await screen.findByText("Not solved · 0 points.")).toBeTruthy();
  expect(screen.getByText(/Flag of Austria \(flag 2, highlighted\)/)).toBeTruthy();
  expect(screen.getByText(/this was your first miss/)).toBeTruthy();
  expect(screen.getByLabelText("0 of 1 lives left")).toBeTruthy();
  expect(screen.getByRole("button", { name: "View results" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Flag option 2, Correct answer$/ })).toBeTruthy();
});

it("counts the streak only from server-confirmed outcomes", async () => {
  const base = session(6);
  const done = (position: number, outcome: "correct" | "incorrect") => ({ ...base.current!, id: `d${position}`, position, outcome, attempts: 1 });
  await play(6, { ...base, answered: 4, entries: [done(1, "incorrect"), done(2, "correct"), done(3, "correct"), done(4, "correct")], current: { ...base.current!, position: 5 } });
  expect(screen.getByText("3 in a row")).toBeTruthy();
});

it("pauses and resumes untimed rounds on the server and hides the flags while paused", async () => {
  await play(6);
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  await screen.findByRole("heading", { name: "Round paused" });
  expect(api.flagsPause).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("group", { name: "Flag options" })).toBeNull();
  press("2");
  expect(api.flagsAnswer).not.toHaveBeenCalled();
  api.flagsResume.mockResolvedValueOnce(session(6));
  fireEvent.click(screen.getByRole("button", { name: /Resume round/ }));
  await screen.findByRole("group", { name: "Flag options" });
  expect(api.flagsResume).toHaveBeenCalledTimes(2);
});

it("never offers a pause in timed rounds and shows the server deadline", async () => {
  const now = Date.now();
  await play(6, {
    ...session(6),
    timeLimitSeconds: 300,
    serverNow: new Date(now).toISOString(),
    deadlineAt: new Date(now + 240_000).toISOString(),
  });
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  expect(screen.getByRole("timer")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Leave" })).toBeTruthy();
});

it("shows results with XP, mistakes first and replays the same survival setup", async () => {
  const base = session(3);
  const entry = (position: number, outcome: "correct" | "incorrect" | "pending", name: string) => ({
    ...base.current!,
    id: `e${position}`,
    position,
    name,
    outcome,
    attempts: outcome === "correct" ? 1 : outcome === "incorrect" ? 3 : 0,
    points: outcome === "correct" ? 100 : 0,
  });
  api.flagsResults.mockResolvedValue({
    ...base,
    state: "completed",
    survival: true,
    answered: 2,
    score: 100,
    correct: 1,
    incorrect: 1,
    elapsedMs: 65_000,
    finalBadge: "new_best",
    topFive: [{ id: "s1", score: 100, maxScore: 300, elapsedMs: 65_000, correct: 1, incorrect: 1, skipped: 0, completedAt: "2026-11-30T10:00:00Z" }],
    entries: [entry(1, "correct", "Austria"), entry(2, "incorrect", "Belgium")],
    xpGained: 3,
    current: null,
  });
  api.flagsStart.mockResolvedValue({ id: "s2" });
  renderAt("/flags/results/s1");
  expect(await screen.findByRole("heading", { level: 1, name: "Flags results" })).toBeTruthy();
  expect(screen.getByText("New personal best")).toBeTruthy();
  expect(screen.getByTestId("xp-earned")).toHaveTextContent("+3 XP");
  expect(screen.getByText(/Survival ended after 2 of 3 flags/)).toBeTruthy();
  const review = screen.getByRole("region", { name: "Your answer review" });
  // The "Missed" filter is active: only the mistake is listed.
  expect(within(review).getAllByRole("listitem")).toHaveLength(1);
  expect(within(review).getByText("Belgium")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
  await waitFor(() => expect(api.flagsStart).toHaveBeenCalledTimes(1));
  expect(api.flagsStart.mock.calls[0][4]).toEqual({ scope: "all", picks: [], size: null, limit: null, survival: true });
});

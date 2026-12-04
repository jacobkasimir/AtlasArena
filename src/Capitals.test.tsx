import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CapitalEntry, CapitalSession } from "./domain";
import { reloadPrefs } from "./prefs";

const api = vi.hoisted(() => ({
  capitalsView: vi.fn(),
  capitalsAnswer: vi.fn(),
  capitalsSkip: vi.fn(),
  capitalsNext: vi.fn(),
  capitalsAbandon: vi.fn(),
  capitalsResults: vi.fn(),
  capitalsStart: vi.fn(),
}));
vi.mock("./api", () => ({ isDemo: false, DEMO_UNAVAILABLE: "ONLINE_ONLY", api }));
import Capitals from "./Capitals";

const entry = (position: number, countryName: string, capital: string, patch: Partial<CapitalEntry> = {}): CapitalEntry => ({
  id: `e${position}`,
  position,
  countryCode: countryName.slice(0, 2).toUpperCase(),
  countryName,
  region: "Europe",
  catalogKind: "iso_alpha2",
  codeAlpha2: countryName.slice(0, 2).toUpperCase(),
  codeAlpha3: null,
  prompt: countryName,
  selectedCapital: null,
  acceptedAnswers: null,
  submittedAnswer: null,
  outcome: "pending",
  points: 0,
  sourceLinks: [],
  ...patch,
  ...(patch.outcome && patch.outcome !== "pending" && !patch.acceptedAnswers
    ? { acceptedAnswers: [{ name: capital, roles: [], primary: true }] }
    : {}),
});

const session = (patch: Partial<CapitalSession> = {}): CapitalSession => ({
  id: "c1",
  direction: "country_to_capital",
  poolMode: "all",
  region: "Europe",
  poolSignature: "sig",
  state: "active",
  createdAt: new Date().toISOString(),
  completedAt: null,
  serverNow: new Date().toISOString(),
  elapsedMs: 0,
  total: 3,
  answered: 0,
  score: 0,
  currentPosition: 1,
  correct: 0,
  incorrect: 0,
  skipped: 0,
  current: entry(1, "Austria", "Vienna"),
  entries: [entry(1, "Austria", "Vienna"), entry(2, "Belgium", "Brussels"), entry(3, "Croatia", "Zagreb")],
  vocabulary: [],
  finalBadge: null,
  topFive: [],
  selectedCodes: [],
  rulesVersion: 1,
  ...patch,
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/capitals/*" element={<Capitals />} />
      </Routes>
    </MemoryRouter>,
  );

const typeAnswer = (value: string) => {
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
};

beforeEach(() => {
  localStorage.clear();
  reloadPrefs();
});
afterEach(() => {
  cleanup();
  Object.values(api).forEach((fn) => fn.mockReset());
});

it("plays a question cycle: typed answer, feedback, next question", async () => {
  api.capitalsView.mockResolvedValue(session());
  renderAt("/capitals/session/c1");
  expect(await screen.findByRole("heading", { level: 1, name: "Austria" })).toBeTruthy();
  const input = screen.getByLabelText("Your answer");
  // Players type from memory: no autocomplete, no suggestion list.
  expect(input).toHaveAttribute("autocomplete", "off");
  expect(input).not.toHaveAttribute("list");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("progressbar", { name: "Questions answered" })).toBeTruthy();

  const solved = entry(1, "Austria", "Vienna", { outcome: "correct", points: 100, submittedAnswer: "Wien" });
  api.capitalsAnswer.mockResolvedValueOnce(
    session({ answered: 1, score: 100, correct: 1, current: solved, entries: [solved, ...session().entries.slice(1)], actionResult: { outcome: "correct", lang: "de" } }),
  );
  typeAnswer("Wien");
  expect(await screen.findByText("Correct · 100 points · accepted in German.")).toBeTruthy();
  expect(api.capitalsAnswer).toHaveBeenCalledWith("c1", "e1", "Wien", null, expect.any(String));
  expect(screen.getByLabelText("Your answer")).toBeDisabled();
  expect(document.querySelector(".geo-answer-row")).toHaveAttribute("data-fx", "pop");

  api.capitalsNext.mockResolvedValueOnce(
    session({ answered: 1, score: 100, correct: 1, current: entry(2, "Belgium", "Brussels"), entries: [solved, ...session().entries.slice(1)] }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Next question" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Belgium" })).toBeTruthy();
  expect(screen.getByLabelText("Your answer")).toHaveValue("");
  expect(screen.queryByText(/Correct · 100 points/)).toBeNull();
});

it("asks to be more specific without using an attempt", async () => {
  api.capitalsView.mockResolvedValue(session({ direction: "capital_to_country", current: entry(1, "Austria", "Vienna", { prompt: "Vienna" }) }));
  renderAt("/capitals/session/c1");
  await screen.findByRole("heading", { level: 1, name: "Vienna" });
  api.capitalsAnswer.mockResolvedValueOnce(
    session({ direction: "capital_to_country", current: entry(1, "Austria", "Vienna", { prompt: "Vienna" }), actionResult: { outcome: "ambiguous" } }),
  );
  typeAnswer("Congo");
  expect(await screen.findByText(/please be more specific/)).toBeTruthy();
  expect(screen.getByLabelText("Your answer")).not.toBeDisabled();
  expect(document.querySelector(".geo-answer-row")).toHaveAttribute("data-fx", "shake");
  // No final feedback and no Next button: the question is still open.
  expect(screen.queryByRole("button", { name: /Next question|View results/ })).toBeNull();
});

it("ends a survival round at the first miss and shows the correct answer", async () => {
  api.capitalsView.mockResolvedValue(session({ survival: true }));
  renderAt("/capitals/session/c1");
  await screen.findByRole("heading", { level: 1, name: "Austria" });
  expect(screen.getByLabelText("1 of 1 lives left")).toBeTruthy();
  const wrong = entry(1, "Austria", "Vienna", { outcome: "incorrect", submittedAnswer: "Salzburg" });
  api.capitalsAnswer.mockResolvedValueOnce(
    session({ survival: true, answered: 1, incorrect: 1, current: wrong, entries: [wrong, ...session().entries.slice(1)], actionResult: { outcome: "incorrect" } }),
  );
  typeAnswer("Salzburg");
  expect(await screen.findByText("Not quite · 0 points.")).toBeTruthy();
  const banner = document.querySelector(".geo-feedback") as HTMLElement;
  expect(within(banner).getByText(/Correct answer:/)).toHaveTextContent("Correct answer: Vienna");
  expect(within(banner).getByText("Your answer: Salzburg")).toBeTruthy();
  expect(screen.getByText(/this was your first miss/)).toBeTruthy();
  expect(screen.getByLabelText("0 of 1 lives left")).toBeTruthy();
  api.capitalsNext.mockResolvedValueOnce(session({ survival: true, state: "completed" }));
  api.capitalsResults.mockReturnValue(new Promise(() => {}));
  fireEvent.click(screen.getByRole("button", { name: "View results" }));
  await waitFor(() => expect(api.capitalsResults).toHaveBeenCalledWith("c1"));
});

it("shows the results: score, counts, time, XP, mistakes first, Play again with the same survival setup", async () => {
  const done = [
    entry(1, "Austria", "Vienna", { outcome: "correct", points: 100, submittedAnswer: "Vienna" }),
    entry(2, "Belgium", "Brussels", { outcome: "correct", points: 100, submittedAnswer: "Brussels" }),
    entry(3, "Croatia", "Zagreb", { outcome: "incorrect", submittedAnswer: "Split" }),
  ];
  api.capitalsResults.mockResolvedValue(
    session({
      state: "completed",
      completedAt: "2026-11-30T10:00:00Z",
      survival: true,
      total: 5,
      answered: 3,
      score: 200,
      correct: 2,
      incorrect: 1,
      elapsedMs: 83_000,
      current: null,
      entries: done,
      finalBadge: "first_run",
      topFive: [{ score: 200, elapsedMs: 83_000, completedAt: "2026-11-30T10:00:00Z" }],
      xpGained: 4,
    }),
  );
  api.capitalsStart.mockResolvedValue(session({ id: "c2" }));
  renderAt("/capitals/results/c1");
  expect(await screen.findByRole("heading", { level: 1, name: "Capitals results" })).toBeTruthy();
  expect(screen.getByText(/Points of 500: 200/)).toBeTruthy();
  const stats = document.querySelector('[aria-label="Round statistics"]') as HTMLElement;
  const tile = (label: string) =>
    [...stats.querySelectorAll("dt")].find((dt) => dt.textContent?.trim() === label)?.nextElementSibling?.textContent;
  expect(tile("Correct")).toBe("2");
  expect(tile("Incorrect")).toBe("1");
  expect(tile("Time")).toBe("1:23");
  expect(tile("Capitals survived")).toBe("2");
  expect(screen.getByTestId("xp-earned")).toHaveTextContent("+4 XP");
  expect(screen.getByText(/Survival ended after 3 of 5 questions/)).toBeTruthy();
  expect(screen.getByText(/First run for this setup/)).toBeTruthy();
  const review = screen.getByRole("region", { name: "Your answer review" });
  expect(within(review).getAllByRole("listitem")).toHaveLength(1);
  expect(within(review).getByText("Split").closest("p")).toHaveTextContent("Your answer");
  fireEvent.click(within(review).getByRole("button", { name: /All/ }));
  const rows = within(review).getAllByRole("listitem");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveAttribute("data-outcome", "incorrect");
  fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
  await waitFor(() => expect(api.capitalsStart).toHaveBeenCalledTimes(1));
  expect(api.capitalsStart.mock.calls[0][5]).toEqual({ scope: "all", picks: [], size: null, limit: null, survival: true });
});

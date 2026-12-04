import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setPref, resetPrefs } from "../prefs";
import { ResultsScreen, medalTier } from "./ResultsScreen";
import { ReviewList, sortMistakesFirst, type ReviewItem } from "./ReviewList";
import { formatDuration } from "./game-meta";

vi.mock("../sound", () => ({ cue: vi.fn() }));

beforeEach(() => setPref("reduceMotion", true)); // count-up shows the final value at once
afterEach(() => {
  cleanup();
  resetPrefs();
});

const items: ReviewItem[] = [
  { id: "1", prompt: "Capital of Finland?", outcome: "correct", correctAnswer: "Helsinki" },
  { id: "2", prompt: "Capital of Norway?", outcome: "incorrect", yourAnswer: "Bergen", correctAnswer: "Oslo" },
  { id: "3", prompt: "Capital of Chad?", outcome: "skipped", correctAnswer: "N'Djamena" },
];

it("medalTier follows the phone thresholds", () => {
  expect(medalTier(9, 10)).toBe("gold");
  expect(medalTier(7, 10)).toBe("silver");
  expect(medalTier(5, 10)).toBe("bronze");
  expect(medalTier(4, 10)).toBe("none");
  expect(medalTier(0, 0)).toBe("none");
});

it("sortMistakesFirst puts incorrect, then skipped, before correct", () => {
  expect(sortMistakesFirst(items).map((item) => item.id)).toEqual(["2", "3", "1"]);
});

it("ReviewList starts on mistakes and can show all answers", () => {
  render(<ReviewList items={items} />);
  expect(screen.getByRole("heading", { name: "Your answer review" })).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("Bergen").closest("p")).toHaveTextContent("Your answer");
  expect(screen.getByText("Oslo").closest("p")).toHaveTextContent("Correct answer");
  fireEvent.click(screen.getByRole("button", { name: /All/ }));
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent("Missed");
  expect(rows[2]).toHaveTextContent("Correct");
  expect(screen.getByRole("button", { name: /All/ })).toHaveAttribute("aria-pressed", "true");
});

it("ReviewList shows why and link chips for a mistake, and the round strip jumps to correct answers", () => {
  render(
    <MemoryRouter>
      <ReviewList
        items={[
          items[0],
          {
            ...items[1],
            explanation: "Oslo has been the capital since 1814.",
            links: [
              { kind: "atlas", label: "Open in atlas", href: "/explorer?q=Norway", external: false },
              { kind: "source", label: "Source", href: "https://example.org/", external: true },
            ],
          },
        ]}
      />
    </MemoryRouter>,
  );
  expect(screen.getByText("Why")).toBeInTheDocument();
  expect(screen.getByText("Oslo has been the capital since 1814.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open in atlas" })).toHaveAttribute("href", "/explorer?q=Norway");
  expect(screen.getByRole("link", { name: /Source.*new tab/ })).toHaveAttribute("target", "_blank");
  // Only the mistake is listed; the strip's correct dot switches to "All".
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Question 1: Correct" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("button", { name: /All/ })).toHaveAttribute("aria-pressed", "true");
});

it("ReviewList shows a perfect-round note", () => {
  render(<ReviewList items={[items[0]]} />);
  expect(screen.getByText(/No mistakes/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Missed/ })).toBeDisabled();
});

it("ResultsScreen shows score, stats, best, XP and actions", () => {
  const playAgain = vi.fn();
  render(
    <MemoryRouter>
      <ResultsScreen
        game="quiz"
        score={820}
        correct={8}
        total={10}
        timeMs={65_000}
        ranked
        newBest
        previousBest={700}
        xpGained={120}
        xpTotal={1230}
        onPlayAgain={playAgain}
        reviewMistakesTo="/review"
        review={<ReviewList items={items} />}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Quiz results" })).toBeInTheDocument();
  expect(screen.getByText("Points: 820")).toBeInTheDocument();
  const grid = screen.getByLabelText("Round statistics");
  // Accuracy is the ring next to the score, not a tile.
  expect(screen.getByText("80%").closest("figure")).toHaveTextContent("8 of 10 right");
  expect(within(grid).getByText("1:05")).toBeInTheDocument();
  expect(within(grid).getByText("2")).toBeInTheDocument(); // incorrect = 10 - 8
  expect(screen.getByText(/New personal best/)).toHaveTextContent("(was 700)");
  expect(screen.getByText(/XP earned/)).toHaveTextContent("+120 XP");
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Review my mistakes/ })).toHaveAttribute("href", "/review");
  fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
  expect(playAgain).toHaveBeenCalledOnce();
});

it("ResultsScreen for practice rounds: no best, no XP, practice badge", () => {
  render(
    <MemoryRouter>
      <ResultsScreen game="flags" score={7} scoreLabel="Correct" correct={7} total={10} ranked={false} newBest playAgainTo="/flags" />
    </MemoryRouter>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Flags results" })).toBeInTheDocument();
  expect(screen.getByText(/Practice · not ranked/)).toBeInTheDocument();
  expect(screen.queryByText(/New personal best/)).toBeNull();
  expect(screen.queryByText(/XP/)).toBeNull();
  expect(screen.getByRole("link", { name: /Play again/ })).toHaveAttribute("href", "/flags");
});

it("ResultsScreen compares with an existing best", () => {
  render(
    <MemoryRouter>
      <ResultsScreen game="capitals" score={5} correct={5} total={10} ranked previousBest={8} />
    </MemoryRouter>,
  );
  expect(screen.getByText(/Personal best:/)).toHaveTextContent("Personal best: 8 · 3 to beat it");
});

it("ResultsScreen can rename the skipped tile and hide the incorrect tile", () => {
  render(
    <MemoryRouter>
      <ResultsScreen game="recall" score={3} correct={3} total={5} incorrect={0} skipped={2} incorrectLabel={null} skippedLabel="Missed" ranked />
    </MemoryRouter>,
  );
  const grid = screen.getByLabelText("Round statistics");
  expect(within(grid).getByText("Missed")).toBeInTheDocument();
  expect(within(grid).queryByText("Incorrect")).toBeNull();
  expect(within(grid).queryByText("Skipped")).toBeNull();
});

it("ResultsScreen shows a custom skipped label even at zero", () => {
  render(
    <MemoryRouter>
      <ResultsScreen game="elimination" score={4} correct={4} total={4} incorrect={0} incorrectLabel={null} skippedLabel="Unsolved" ranked />
    </MemoryRouter>,
  );
  const grid = screen.getByLabelText("Round statistics");
  expect(within(grid).getByText("Unsolved")).toBeInTheDocument();
  expect(within(grid).queryByText("Incorrect")).toBeNull();
});

it("formatDuration cuts off partial seconds like the in-game clocks", () => {
  expect(formatDuration(1_600)).toBe("0:01");
  expect(formatDuration(65_000)).toBe("1:05");
  expect(formatDuration(3_723_000)).toBe("1:02:03");
  expect(formatDuration(-5)).toBe("0:00");
});

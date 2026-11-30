import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AnswerCard } from "./AnswerCard";
import { FeedbackBanner } from "./FeedbackBanner";

afterEach(cleanup);

it("AnswerCard selects by index and keeps the answer class", () => {
  const onSelect = vi.fn();
  render(<AnswerCard index={2} label="Helsinki" onSelect={onSelect} />);
  const button = screen.getByRole("button", { name: /Helsinki/ });
  expect(button).toHaveClass("answer");
  expect(button).toHaveAttribute("aria-pressed", "false");
  expect(button).toHaveTextContent("3");
  fireEvent.click(button);
  expect(onSelect).toHaveBeenCalledWith(2);
});

it("AnswerCard states use a word and icon, not colour alone", () => {
  render(
    <>
      <AnswerCard index={0} label="Oslo" state="wrong" onSelect={() => {}} disabled />
      <AnswerCard index={1} label="Helsinki" state="missed" onSelect={() => {}} disabled />
      <AnswerCard index={2} label="" ariaLabel="Flag option 3" state="correct" chosen keycap={null} onSelect={() => {}} />
    </>,
  );
  const wrong = screen.getByRole("button", { name: /Oslo/ });
  expect(wrong).toHaveTextContent("Your answer");
  expect(wrong).toHaveAttribute("aria-pressed", "true");
  expect(wrong).toHaveClass("is-wrong");
  expect(screen.getByRole("button", { name: /Helsinki/ })).toHaveTextContent("Correct answer");
  const flag = screen.getByRole("button", { name: "Flag option 3, Correct" });
  expect(flag).toHaveAttribute("aria-pressed", "true");
  expect(flag.querySelector(".keycap")).toBeNull();
});

it("FeedbackBanner announces the outcome with answers and action", () => {
  render(
    <FeedbackBanner outcome="incorrect" points={0} correctAnswer="Helsinki" yourAnswer="Oslo" action={<button>Next question</button>}>
      <p>Helsinki is the capital of Finland.</p>
    </FeedbackBanner>,
  );
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent("Not quite");
  expect(status).toHaveTextContent("Correct answer: Helsinki");
  expect(status).toHaveTextContent("Your answer: Oslo");
  expect(status).toHaveTextContent("+0 points");
  expect(status).not.toContainElement(screen.getByRole("button", { name: "Next question" }));
});

it("FeedbackBanner hides 'your answer' when correct and supports custom titles", () => {
  render(<FeedbackBanner outcome="correct" title="Spot on" yourAnswer="Helsinki" correctAnswer="Helsinki" />);
  expect(screen.getByRole("status")).toHaveTextContent("Spot on");
  expect(screen.queryByText(/Your answer/)).toBeNull();
});

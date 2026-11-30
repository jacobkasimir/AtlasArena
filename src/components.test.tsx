import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Feedback } from "./components";

afterEach(cleanup);

it("communicates incorrectness without depending on color", () => {
  render(<Feedback review={{
    questionId: "q", prompt: "Capital?", chosen: "Wrong city",
    correctAnswer: "Helsinki", correct: false,
    explanation: "Helsinki is Finland's capital.",
    source: "https://example.org", points: 0, responseMs: 1200,
    subcategory: "capitals"
  }}/>);
  expect(screen.getByText(/Not quite/)).toBeInTheDocument();
  expect(screen.getByText(/Correct answer:/)).toHaveTextContent("Correct answer: Helsinki");
  expect(screen.getByText(/Your answer: Wrong city/)).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Not quite");
  expect(screen.getByRole("link", { name: "Source reference" })).toHaveAttribute("href", "https://example.org");
});

it("renders unified loading, error and empty states", async () => {
  const { Loading, ErrorBox, EmptyState } = await import("./components");
  const retry = vi.fn();
  render(<><Loading /><ErrorBox message="Network down" retry={retry} /><EmptyState title="Nothing yet">Play a round first.</EmptyState></>);
  expect(screen.getByText("Loading your next adventure…")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Network down");
  screen.getByRole("button", { name: "Try again" }).click();
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getByRole("heading", { name: "Nothing yet" })).toBeInTheDocument();
});

it("renders nothing for an empty error message", async () => {
  const { ErrorBox } = await import("./components");
  const { container } = render(<ErrorBox message="" />);
  expect(container).toBeEmptyDOMElement();
});

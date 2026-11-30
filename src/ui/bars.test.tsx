import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setPref, resetPrefs } from "../prefs";
import { ProgressBar } from "./ProgressBar";
import { TimerBar } from "./TimerBar";

afterEach(() => {
  cleanup();
  resetPrefs();
});

it("ProgressBar exposes value, range and text", () => {
  render(<ProgressBar value={4} max={10} label="Round progress" valueText="4 of 10 questions" />);
  const bar = screen.getByRole("progressbar", { name: "Round progress" });
  expect(bar).toHaveAttribute("aria-valuenow", "4");
  expect(bar).toHaveAttribute("aria-valuemax", "10");
  expect(bar).toHaveAttribute("aria-valuetext", "4 of 10 questions");
  expect(bar.querySelector<HTMLElement>(".ui-progress-fill")!.style.width).toBe("40%");
});

it("ProgressBar clamps values and supports a hidden label", () => {
  render(<ProgressBar value={15} max={10} label="Done" hideLabel />);
  const bar = screen.getByRole("progressbar", { name: "Done" });
  expect(bar).toHaveAttribute("aria-valuenow", "10");
  expect(bar).toHaveAttribute("aria-valuetext", "10 of 10");
});

it("TimerBar shows the time left and a warning state", () => {
  const { rerender } = render(<TimerBar msLeft={45_000} totalMs={60_000} calm={false} />);
  const timer = screen.getByRole("timer", { name: "Time left: 45 seconds" });
  expect(timer).not.toHaveAttribute("data-warn");
  expect(timer).toHaveTextContent("Time left");
  expect(timer).toHaveTextContent("45s");
  rerender(<TimerBar msLeft={8_000} totalMs={60_000} calm={false} />);
  expect(screen.getByRole("timer")).toHaveAttribute("data-warn", "true");
  rerender(<TimerBar msLeft={90_000} totalMs={120_000} calm={false} />);
  expect(screen.getByRole("timer")).toHaveTextContent("1:30");
});

it("TimerBar honours the calm timer preference", () => {
  setPref("timerDisplay", "calm");
  const { rerender } = render(<TimerBar msLeft={45_000} totalMs={60_000} />);
  expect(screen.getByRole("timer", { name: "Time left: timed round" })).toHaveTextContent("Timed");
  rerender(<TimerBar msLeft={5_000} totalMs={60_000} />);
  expect(screen.getByRole("timer", { name: "Time left: 5 seconds" })).toBeInTheDocument();
});

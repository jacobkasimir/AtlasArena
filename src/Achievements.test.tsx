import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AchievementsGrid, Badge, achievementPercent, nextUp } from "./Achievements";
import type { Achievement } from "./domain";

afterEach(cleanup);

const badge = (id: string, extra: Partial<Achievement>): Achievement => ({
  id, category: "quiz", tier: "bronze", icon: "quiz", title: id, description: `${id} description`,
  current: 0, target: 1, earned: false, ...extra,
});
const all = [
  badge("First steps", { current: 1, earned: true }),
  badge("Untouchable", { tier: "platinum", icon: "flame", current: 28, target: 50 }),
  badge("Flag spotter", { category: "flags", icon: "flag", current: 50, target: 50, earned: true }),
  badge("Centurion", { category: "daily", tier: "platinum", icon: "calendar", current: 1, target: 100 }),
  badge("Capital fan", { category: "capitals", tier: "silver", icon: "capital", current: 9, target: 10 }),
];

describe("helpers", () => {
  it("never shows an unearned badge as complete", () => {
    expect(achievementPercent(badge("a", { current: 999, target: 1000 }))).toBe(99);
    expect(achievementPercent(badge("b", { current: 5, target: 5, earned: true }))).toBe(100);
    expect(achievementPercent(badge("c", { current: 3, target: 0 }))).toBe(0);
  });

  it("picks the unearned badges closest to completion", () => {
    expect(nextUp(all).map((item) => item.id)).toEqual(["Capital fan", "Untouchable", "Centurion"]);
    expect(nextUp(all, 1)).toHaveLength(1);
  });
});

describe("AchievementsGrid", () => {
  it("shows earned / total, tier medallions and progress per badge", () => {
    render(<AchievementsGrid achievements={all} />);
    const summary = screen.getByRole("region", { name: "Badge summary" });
    expect(summary).toHaveTextContent("2 / 5");
    expect(within(summary).getByRole("progressbar", { name: "Badges earned" })).toHaveAttribute("aria-valuenow", "2");
    const tiers = screen.getByRole("list", { name: "Badges by tier" });
    expect(within(tiers).getByText("Platinum").parentElement).toHaveTextContent("0/2");
    expect(within(tiers).getByText("Bronze").parentElement).toHaveTextContent("2/2");
    expect(within(tiers).getByText("Bronze").parentElement).toHaveClass("has-earned");
    const quiz = screen.getByRole("region", { name: "Quiz" });
    expect(within(quiz).getByText("28 / 50")).toBeInTheDocument();
    expect(within(quiz).getByText("Earned")).toBeInTheDocument();
  });

  it("lists 'Next up' badges first", () => {
    render(<AchievementsGrid achievements={all} />);
    const next = screen.getByRole("heading", { name: "Next up" }).closest("section") as HTMLElement;
    const names = within(next).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(names[0]).toMatch(/^Capital fan, Silver, 9 of 10/);
    expect(names).toHaveLength(3);
  });

  it("filters by category and by earned / still to earn", () => {
    render(<AchievementsGrid achievements={all} />);
    const categories = screen.getByRole("group", { name: "Category" });
    fireEvent.click(within(categories).getByRole("button", { name: /^Flags/ }));
    expect(within(categories).getByRole("button", { name: /^Flags/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Quiz" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Flags" })).toBeInTheDocument();

    fireEvent.click(within(categories).getByRole("button", { name: /^All categories/ }));
    const status = screen.getByRole("group", { name: "Show badges" });
    fireEvent.click(within(status).getByRole("button", { name: "Earned" }));
    expect(screen.queryByRole("region", { name: "Daily challenge" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Flags" })).toBeInTheDocument();
    fireEvent.click(within(status).getByRole("button", { name: "Still to earn" }));
    expect(screen.queryByRole("region", { name: "Flags" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Daily challenge" })).toHaveTextContent("1 / 100");
  });

  it("opens a detail dialog and closes it again", () => {
    render(<AchievementsGrid achievements={all} />);
    const quiz = screen.getByRole("region", { name: "Quiz" });
    fireEvent.click(within(quiz).getByRole("button", { name: /^Untouchable/ }));
    const dialog = screen.getByRole("dialog", { name: "Untouchable" });
    expect(dialog).toHaveTextContent("Quiz · Platinum");
    expect(dialog).toHaveTextContent("Untouchable description");
    expect(dialog).toHaveTextContent("22 to go");
    expect(within(dialog).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "28");
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when no badges exist", () => {
    render(<AchievementsGrid achievements={[]} />);
    expect(screen.getByText("No badges are available yet.")).toBeInTheDocument();
  });
});

it("renders a tiered badge and falls back for unknown icons", () => {
  const { container } = render(<Badge item={badge("Odd", { icon: "🎯", tier: "gold", earned: true })} />);
  const el = container.querySelector(".badge");
  expect(el).toHaveClass("tier-gold", "is-earned");
  expect(el?.querySelector("svg")).not.toBeNull();
});

import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import { levelProgress } from "../progression";
import { LevelBadge, XpBar, levelPercent } from "./Level";
import { ModeCard } from "./ModeCard";
import { StatGrid, StatTile } from "./Stat";
import { StreakBadge } from "./StreakBadge";
import { setPref, resetPrefs } from "../prefs";

afterEach(() => {
  cleanup();
  resetPrefs();
});

it("ModeCard has a heading, stats and a named Play link", () => {
  render(
    <MemoryRouter>
      <ModeCard
        game="flags"
        title="Flags"
        tagline="Match flags and countries."
        howTo="Pick the right flag."
        difficulty="All places · Well-known"
        to="/flags"
        stats={[{ label: "Rounds", value: 3 }]}
        secondary={{ to: "/statistics", label: "Statistics" }}
        badge="Online only"
      />
    </MemoryRouter>,
  );
  const card = screen.getByRole("article", { name: "Flags" });
  expect(card).toHaveClass("tone-flags");
  expect(screen.getByRole("link", { name: "Play Flags" })).toHaveAttribute("href", "/flags");
  expect(screen.getByRole("link", { name: "Statistics" })).toHaveAttribute("href", "/statistics");
  expect(screen.getByText("Rounds")).toBeInTheDocument();
  expect(screen.getByText("Online only")).toBeInTheDocument();
});

it("StatTile shows a dash for missing values", () => {
  render(
    <StatGrid label="Totals">
      <StatTile label="Games" value={12} icon="gamepad" />
      <StatTile label="Best" value={null} hint="Play a ranked round" />
    </StatGrid>,
  );
  expect(screen.getByLabelText("Totals")).toBeInTheDocument();
  expect(screen.getByText("12")).toHaveClass("num");
  expect(screen.getByText("No data yet")).toBeInTheDocument();
  expect(screen.getByText("Play a ranked round")).toBeInTheDocument();
});

it("StreakBadge appears from the threshold and pops on growth", () => {
  const { rerender, container } = render(<StreakBadge streak={2} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<StreakBadge streak={3} />);
  expect(screen.getByRole("status")).toHaveTextContent("3 in a row");
  expect(screen.getByRole("status")).toHaveClass("is-pop");
  rerender(<StreakBadge streak={4} min={1} text={(n) => `${n}-day streak`} best={9} />);
  expect(screen.getByRole("status")).toHaveTextContent("4-day streak, best 9");
});

it("LevelBadge and XpBar read level data from progression", () => {
  setPref("reduceMotion", true);
  const xp = 1230;
  const progress = levelProgress(xp);
  render(
    <>
      <LevelBadge xp={xp} showCaption />
      <XpBar xp={xp} gained={120} />
    </>,
  );
  expect(screen.getByRole("img", { name: `Level ${progress.level}, ${progress.xpToNext} XP to level ${progress.level + 1}` })).toBeInTheDocument();
  const bar = screen.getByRole("progressbar");
  expect(bar).toHaveAttribute("aria-valuemax", String(progress.xpForLevel));
  expect(bar).toHaveAttribute("aria-valuenow", String(progress.xpIntoLevel));
  expect(bar).toHaveAccessibleName(/XP earned/);
  expect(bar.querySelector<HTMLElement>(".ui-xp-fill")!.style.width).toBe(`${levelPercent(progress)}%`);
});

it("XpBar celebrates a level-up", async () => {
  setPref("reduceMotion", true);
  const before = levelProgress(0);
  const xp = before.xpForLevel + 10; // just past level 2
  await act(async () => {
    render(<XpBar xp={xp} gained={30} />);
  });
  expect(screen.getByRole("status")).toHaveTextContent(`Level up! You reached level ${levelProgress(xp).level}.`);
});

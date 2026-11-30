import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { XP_RULES } from "./progression";
import { XpEarned, XpRules, roundNoXpReason } from "./XpEarned";

afterEach(cleanup);

const inRouter = (node: JSX.Element) => render(<MemoryRouter>{node}</MemoryRouter>);

describe("XpEarned", () => {
  it("shows nothing when the server sent no XP", () => {
    inRouter(<XpEarned />);
    expect(screen.queryByTestId("xp-earned")).toBeNull();
  });

  it("shows the awarded XP with the server's breakdown and the repeat rule", () => {
    inRouter(
      <XpEarned
        xpGained={11}
        xpDetails={{
          flags: {
            xp: 11, base: 22, repeatPercent: 50, roundsToday: 3, rulesVersion: 2,
            items: [{ rule: "flags.correct", xp: 12, count: 12 }, { rule: "flags.perfect", xp: 10 }],
          },
        }}
      />,
    );
    const box = screen.getByTestId("xp-earned");
    expect(within(box).getByText("+11 XP")).toBeInTheDocument();
    expect(within(box).getByText("Flag × 12")).toBeInTheDocument();
    expect(within(box).getByText("Perfect set")).toBeInTheDocument();
    expect(within(box).getByText(/4th round today: 50% of 22 XP/)).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: "How XP works" })).toHaveAttribute("href", "/statistics#xp-rules");
  });

  it("labels daily challenge XP by source", () => {
    inRouter(
      <XpEarned
        xpGained={73}
        xpDetails={{
          quiz: { xp: 50, base: 50, repeatPercent: 100, roundsToday: 0, rulesVersion: 2, items: [{ rule: "quiz.correct", xp: 33, count: 10 }] },
          daily: {
            xp: 23, base: 23, repeatPercent: 100, roundsToday: 0, rulesVersion: 2, streak: 5,
            items: [{ rule: "daily.complete", xp: 15 }, { rule: "daily.streak", xp: 8, count: 5 }],
          },
        }}
      />,
    );
    expect(screen.getByText("Daily challenge", { selector: ".eyebrow" })).toBeInTheDocument();
    expect(screen.getByText("Daily streak (5 days)")).toBeInTheDocument();
  });

  it("explains why a round earned nothing", () => {
    inRouter(<XpEarned xpGained={0} noXpReason={roundNoXpReason({ ranked: false, sampleSize: 10 })} />);
    expect(screen.getByText(/Random samples are practice and earn no XP/)).toBeInTheDocument();
    expect(roundNoXpReason({ ranked: true, sampleSize: null })).toBe("This round earned no XP.");
  });
});

describe("XpRules", () => {
  it("lists every rule and the level curve", () => {
    inRouter(<XpRules />);
    for (const rule of XP_RULES) expect(screen.getAllByText(rule.condition).length).toBeGreaterThan(0);
    const table = screen.getByRole("table");
    expect(within(table).getByText("17,690")).toBeInTheDocument();
    expect(within(table).getByText("1,890")).toBeInTheDocument();
  });
});

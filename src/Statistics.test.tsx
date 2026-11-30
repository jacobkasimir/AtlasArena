import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ DEMO_UNAVAILABLE: "ONLINE_ONLY", isDemo: false, api: {} }));

import { HowXpWorks, xpExamples, xpLevelRows } from "./Statistics";
import { MAX_LEVEL, REPEAT_RULE, XP_RULES, totalXpForLevel, xpForLevel } from "./progression";

afterEach(cleanup);

const renderRules = (xp?: number) => render(<MemoryRouter><HowXpWorks xp={xp} /></MemoryRouter>);

describe("How XP works", () => {
  it("is the #xp-rules section with a heading", () => {
    renderRules();
    const section = screen.getByRole("region", { name: "How XP works" });
    expect(section).toHaveAttribute("id", "xp-rules");
  });

  it("lists every rule from XP_RULES with its amount and condition", () => {
    renderRules();
    const table = screen.getByRole("table", { name: "Every way to earn XP" });
    for (const rule of XP_RULES) {
      const row = table.querySelector(`tr[data-rule="${rule.id}"]`) as HTMLElement;
      expect(row, rule.id).not.toBeNull();
      expect(row).toHaveTextContent(rule.label);
      expect(row).toHaveTextContent(rule.amount);
      expect(row).toHaveTextContent(rule.condition);
    }
    expect(table.querySelectorAll("tr[data-rule]")).toHaveLength(XP_RULES.length);
    expect(within(table).getByRole("rowheader", { name: "Category Elimination" })).toBeInTheDocument();
  });

  it("shows the level curve from progression.ts and marks the player's level", () => {
    renderRules(500); // level 5 (440 XP) – 500 XP
    const table = screen.getByRole("table", { name: "XP needed per level" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(xpLevelRows.length);
    expect(rows[1]).toHaveTextContent(`2${xpForLevel(2)}${totalXpForLevel(2)}`);
    expect(rows.at(-1)).toHaveTextContent(`${MAX_LEVEL}—${totalXpForLevel(MAX_LEVEL).toLocaleString("en-US")}`);
    const mine = rows.find((row) => row.classList.contains("is-current"));
    expect(mine).toHaveTextContent("5 (you)");
    expect(screen.getByRole("region", { name: "How XP works" })).toHaveTextContent("Level 1 to 2 needs 50 XP");
  });

  it("explains the repeat rule and that practice earns nothing", () => {
    renderRules();
    const table = screen.getByRole("table", { name: /same set on one day/ });
    REPEAT_RULE.forEach((step) => expect(table).toHaveTextContent(`${step.percent}%`));
    expect(table).toHaveTextContent("Rounds 4–6");
    expect(table).toHaveTextContent("Round 7 and later");
    expect(screen.getByRole("heading", { name: "No XP for practice" })).toBeInTheDocument();
    expect(screen.getAllByText(/Random samples, practice rounds, hinted Elimination rounds/).length).toBeGreaterThan(0);
  });

  it("works through examples that match XP.md", () => {
    expect(xpExamples().map((example) => example.xp)).toEqual([26, 67, 13, 73, 45, 64, 36, 0]);
    renderRules();
    expect(screen.getByText("Classic quiz, medium, 7 of 10 right, best streak 4").closest("li")).toHaveTextContent("26 XP");
    expect(screen.getByText("Flags, 10 random flags").closest("li")).toHaveTextContent("0 XP");
  });
});

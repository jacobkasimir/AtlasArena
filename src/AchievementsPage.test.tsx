import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Achievement } from "./domain";

const state = vi.hoisted(() => ({ results: [] as (() => Promise<unknown>)[] }));
vi.mock("./api", () => ({
  DEMO_UNAVAILABLE: "ONLINE_ONLY",
  isDemo: false,
  api: { achievements: () => (state.results.length > 1 ? state.results.shift()! : state.results[0])() },
}));

import AchievementsPage from "./AchievementsPage";

afterEach(cleanup);
beforeEach(() => {
  state.results = [];
});

const renderPage = () => render(<MemoryRouter><AchievementsPage /></MemoryRouter>);

const data: Achievement[] = [
  { id: "a", category: "quiz", tier: "gold", icon: "trophy", title: "Quiz master", description: "Finish 50 rounds",
    current: 12, target: 50, earned: false },
  { id: "b", category: "flags", tier: "bronze", icon: "flag", title: "First flag", description: "Finish a Flags round",
    current: 1, target: 1, earned: true },
];

it("renders the badges the server returned", async () => {
  state.results = [() => Promise.resolve(data)];
  renderPage();
  expect(screen.getByRole("heading", { level: 1, name: "Your badges" })).toBeInTheDocument();
  expect(await screen.findByRole("region", { name: "Badge summary" })).toHaveTextContent("1 / 2");
  expect(screen.getAllByText("Quiz master").length).toBeGreaterThan(0);
  expect(screen.getByRole("heading", { name: "Next up" })).toBeInTheDocument();
});

it("explains that achievements are online only in the demo", async () => {
  state.results = [() => Promise.reject(new Error("ONLINE_ONLY: Achievements needs an online account"))];
  renderPage();
  expect(await screen.findByText("Achievements need an online account")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Play a game" })).toHaveAttribute("href", "/games");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("shows an error with a retry", async () => {
  state.results = [() => Promise.reject(new Error("Network down")), () => Promise.resolve(data)];
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Network down");
  screen.getByRole("button", { name: "Try again" }).click();
  expect(await screen.findByRole("region", { name: "Badge summary" })).toBeInTheDocument();
});

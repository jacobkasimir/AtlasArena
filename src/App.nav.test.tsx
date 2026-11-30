import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  isDemo: true,
  configurationError: "",
  supabase: null,
  DEMO_UNAVAILABLE: "ONLINE_ONLY",
  api: {
    dashboard: vi.fn().mockResolvedValue({ profile: { username: "Mira", avatar: 0, xp: 0 } }),
    signOut: vi.fn(),
  },
}));
vi.mock("./Auth", () => ({
  Protected: ({ children }: { children: JSX.Element }) => children,
  AuthRedirect: () => <h1>Welcome</h1>,
  Auth: () => <h1>Sign in</h1>,
  Onboarding: () => <h1>Onboarding</h1>,
}));
vi.mock("./Profile", () => ({ ProfilePage: () => <h1>Profile</h1> }));
vi.mock("./Settings", () => ({ Settings: () => <h1>Settings</h1> }));
vi.mock("./PlayerWindow", () => ({ default: () => null }));
vi.mock("./Hub", () => ({ default: () => <h1>Home</h1> }));
vi.mock("./Games", () => ({ default: () => <h1>Choose a game</h1> }));
vi.mock("./Challenges", () => ({ default: () => <h1>Today's challenges</h1> }));
vi.mock("./AchievementsPage", () => ({ default: () => <h1>Your badges</h1> }));
vi.mock("./StatisticsPage", () => ({ default: () => <h1>Your progress</h1> }));

import App from "./App";

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.hash}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("shows the primary navigation, Play now, Settings and bottom tabs", async () => {
  renderAt("/games");
  const nav = await screen.findByRole("navigation", { name: "Primary" });
  const links = within(nav).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
  expect(links).toEqual([
    ["Home", "/home"],
    ["Play", "/games"],
    ["Explorer", "/explorer"],
    ["Challenges", "/challenges"],
    ["Achievements", "/achievements"],
    ["Statistics", "/statistics"],
  ]);
  expect(within(nav).getByRole("link", { name: "Play" })).toHaveClass("active");
  expect(screen.getByRole("link", { name: "Play now" })).toHaveAttribute("href", "/quiz");
  expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  const tabs = screen.getByRole("navigation", { name: "Sections" });
  expect(within(tabs).getAllByRole("link").map((link) => link.textContent)).toEqual(["Home", "Play", "Explorer", "Challenges", "Statistics"]);
  expect(await screen.findByRole("heading", { level: 1, name: "Choose a game" })).toBeInTheDocument();
});

it("routes the new pages", async () => {
  renderAt("/challenges");
  expect(await screen.findByRole("heading", { name: "Today's challenges" })).toBeInTheDocument();
  cleanup();
  renderAt("/achievements");
  expect(await screen.findByRole("heading", { name: "Your badges" })).toBeInTheDocument();
});

it("redirects the old profile anchors to the new pages", async () => {
  renderAt("/profile#statistics");
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/statistics"));
  expect(await screen.findByRole("heading", { name: "Your progress" })).toBeInTheDocument();
  cleanup();
  renderAt("/profile#achievements");
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/achievements"));
  cleanup();
  renderAt("/profile");
  expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
});

it("Play now reopens the last game played on this device", async () => {
  localStorage.setItem("atlas-last-game", "capitals");
  renderAt("/home");
  expect(await screen.findByRole("link", { name: "Play now" })).toHaveAttribute("href", "/capitals");
});

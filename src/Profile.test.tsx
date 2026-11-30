import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(), dailyStatus: vi.fn(), leaderboard: vi.fn(), saveProfile: vi.fn(),
}));
vi.mock("./api", () => ({ DEMO_UNAVAILABLE: "ONLINE_ONLY", isDemo: false, api: mocks }));
vi.mock("./Auth", () => ({
  AccountActions: () => <p>Account actions</p>,
  GuestSessionRecovery: () => null,
  authMessage: (message: string) => message,
}));

import { ProfilePage } from "./Profile";

afterEach(cleanup);

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.hash}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Outlet context={{ onProfileUpdated: vi.fn() }} />}>
          <Route path="profile" element={<ProfilePage />} />
          <Route path="statistics" element={<h1>Statistics</h1>} />
        </Route>
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

it("shows the player card with level, XP, streak and rank, and links to the progress pages", async () => {
  mocks.dashboard.mockResolvedValue({
    profile: { username: "Mira", avatar: 0, favorites: [], xp: 500 },
    totals: { games: 12, correct: 90, incorrect: 30 },
    best: {},
    sessions: [],
  });
  mocks.dailyStatus.mockResolvedValue({ streak: { current: 4, best: 9 } });
  mocks.leaderboard.mockResolvedValue({ currentRank: 3, totalPlayers: 40, you: null, players: [], period: "all", ahead: null });
  renderAt("/profile");
  const card = await screen.findByRole("region", { name: "Mira" });
  expect(card).toHaveTextContent("Level 5 · 500 XP");
  expect(within(card).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
  expect(await within(card).findByText("#3")).toBeInTheDocument();
  expect(card).toHaveTextContent("4 day streak");
  expect(card).toHaveTextContent("12 quiz games · 75% accuracy");
  const links = within(card).getByRole("navigation", { name: "Your progress" });
  expect(within(links).getByRole("link", { name: /Statistics/ })).toHaveAttribute("href", "/statistics");
  expect(within(links).getByRole("link", { name: /Achievements/ })).toHaveAttribute("href", "/achievements");
  expect(within(links).getByRole("link", { name: "How XP works" })).toHaveAttribute("href", "/statistics#xp-rules");
  // Edit profile and account features stay on the profile.
  expect(screen.getByLabelText("Username")).toHaveValue("Mira");
  expect(screen.getByRole("button", { name: "Save profile" })).toBeInTheDocument();
  expect(screen.getByText("Account actions")).toBeInTheDocument();
  // Statistics and achievements are no longer embedded.
  expect(screen.queryByRole("heading", { name: "Personal bests" })).not.toBeInTheDocument();
});

it("sends old 'How XP works' links to the statistics page", () => {
  renderAt("/profile#xp-rules");
  expect(screen.getByTestId("where")).toHaveTextContent("/statistics#xp-rules");
});

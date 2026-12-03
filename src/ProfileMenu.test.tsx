import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ProfileMenu } from "./ProfileMenu";

afterEach(cleanup);

const identity = { username: "Mira", avatar: 0, isAnonymous: false, isAdmin: false };

function renderMenu(overrides: Partial<Parameters<typeof ProfileMenu>[0]> = {}) {
  const props = {
    identity,
    isDemo: false,
    playerPanelOpen: false,
    onOpenPlayerPanel: vi.fn(),
    onAccountAction: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <ProfileMenu {...props} />
      <button type="button">Outside</button>
    </MemoryRouter>,
  );
  return props;
}

it("opens a menu with the existing account destinations and focuses the first item", () => {
  renderMenu();
  const trigger = screen.getByRole("button", { name: "Account menu for Mira" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
  expect(items).toEqual(["Player overview", "Profile", "Achievements", "Settings", "Sign out"]);
  expect(screen.getByRole("menuitem", { name: "Player overview" })).toHaveFocus();
  expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveAttribute("href", "/settings");
});

it("moves with the arrow keys and closes on Escape, returning focus to the trigger", () => {
  renderMenu();
  const trigger = screen.getByRole("button", { name: "Account menu for Mira" });
  fireEvent.click(trigger);
  const menu = screen.getByRole("menu");
  fireEvent.keyDown(menu, { key: "ArrowDown" });
  expect(screen.getByRole("menuitem", { name: "Profile" })).toHaveFocus();
  fireEvent.keyDown(menu, { key: "End" });
  expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
  fireEvent.keyDown(menu, { key: "ArrowDown" });
  expect(screen.getByRole("menuitem", { name: "Player overview" })).toHaveFocus();
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(trigger).toHaveFocus();
});

it("closes on a click outside", () => {
  renderMenu();
  fireEvent.click(screen.getByRole("button", { name: "Account menu for Mira" }));
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
  expect(screen.queryByRole("menu")).toBeNull();
});

it("runs the player panel and account actions", () => {
  const props = renderMenu({ identity: { ...identity, isAnonymous: true } });
  fireEvent.click(screen.getByRole("button", { name: "Account menu for Mira" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Sign in or link an account" }));
  expect(props.onAccountAction).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Account menu for Mira" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Player overview" }));
  expect(props.onOpenPlayerPanel).toHaveBeenCalledTimes(1);
});

it("hides sign-out in the demo and shows Admin only to admins", () => {
  renderMenu({ isDemo: true, identity: { ...identity, isAdmin: true } });
  fireEvent.click(screen.getByRole("button", { name: "Account menu for Mira" }));
  expect(screen.getByRole("menuitem", { name: "Admin" })).toHaveAttribute("href", "/admin");
  expect(screen.queryByRole("menuitem", { name: /Sign/ })).toBeNull();
  expect(screen.getByText("Local demo")).toBeInTheDocument();
});

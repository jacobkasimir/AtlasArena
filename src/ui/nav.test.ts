import { expect, it } from "vitest";
import { bottomTabs, gameForPath, isPlayPath, playNowPath, primaryNav, rememberGame } from "./nav";

function memory() {
  const store = new Map<string, string>();
  return { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
}

it("has the agreed primary navigation and bottom tabs", () => {
  expect(primaryNav.map((item) => item.label)).toEqual(["Home", "Play", "Explorer", "Challenges", "Achievements", "Statistics"]);
  expect(primaryNav.find((item) => item.label === "Play")?.to).toBe("/games");
  expect(bottomTabs.map((item) => item.label)).toEqual(["Home", "Play", "Explorer", "Challenges", "Statistics"]);
});

it("maps paths to games", () => {
  expect(gameForPath("/play/abc")).toBe("quiz");
  expect(gameForPath("/results/abc")).toBe("quiz");
  expect(gameForPath("/flags/session/1")).toBe("flags");
  expect(gameForPath("/explorer")).toBeNull();
  expect(gameForPath("/games")).toBeNull();
  expect(isPlayPath("/games")).toBe(true);
  expect(isPlayPath("/capitals")).toBe(true);
  expect(isPlayPath("/home")).toBe(false);
});

it("Play now reopens the last game, or the quiz", () => {
  const storage = memory();
  expect(playNowPath(storage, true)).toBe("/quiz");
  rememberGame("/explorer", storage);
  expect(playNowPath(storage, true)).toBe("/quiz");
  rememberGame("/recall/play/r1", storage);
  expect(playNowPath(storage, true)).toBe("/recall");
  expect(playNowPath(storage, false)).toBe("/quiz");
  storage.setItem("atlas-last-game", "nonsense");
  expect(playNowPath(storage, true)).toBe("/quiz");
});

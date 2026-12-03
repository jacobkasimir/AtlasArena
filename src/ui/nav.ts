// Primary navigation of the desktop app (header + mobile bottom tabs) and the "Play now" target.
import type { IconName } from "../icons";
import { getPrefs } from "../prefs";

export type NavItem = { to: string; label: string; icon: IconName };

/** Sidebar navigation (desktop ≥ 900 px). Admin and Settings sit in the sidebar footer; account actions in the profile menu. */
export const primaryNav: NavItem[] = [
  { to: "/home", label: "Home", icon: "home" },
  { to: "/games", label: "Play", icon: "gamepad" },
  { to: "/explorer", label: "Explorer", icon: "explorer" },
  { to: "/challenges", label: "Challenges", icon: "calendar" },
  { to: "/achievements", label: "Achievements", icon: "medal" },
  { to: "/statistics", label: "Statistics", icon: "chart" },
];

/** Bottom tabs for narrow widths; Achievements, Settings and Admin are reached through the profile menu. */
export const bottomTabs: NavItem[] = primaryNav.filter((item) => item.to !== "/achievements");

/** Games whose setup screen "Play now" can reopen. */
export const playableGames = ["quiz", "flags", "capitals", "recall", "elimination"] as const;
export type PlayableGame = (typeof playableGames)[number];

const LAST_GAME_KEY = "atlas-last-game";

/** The game a path belongs to (/quiz, /play/:id and /results/:id are the quiz), or null. */
export function gameForPath(pathname: string): PlayableGame | null {
  const first = pathname.split("/")[1] ?? "";
  if (first === "play" || first === "results") return "quiz";
  return (playableGames as readonly string[]).includes(first) ? (first as PlayableGame) : null;
}

/** "Play" stays highlighted inside every game, not only on /games. */
export function isPlayPath(pathname: string): boolean {
  return pathname === "/games" || pathname.startsWith("/games/") || gameForPath(pathname) !== null;
}

/** Remembers the last game the player opened on this device (device-local, like the remembered setups). */
export function rememberGame(pathname: string, storage: Pick<Storage, "setItem"> | undefined = safeStorage()) {
  const game = gameForPath(pathname);
  if (!game || !storage) return;
  try {
    storage.setItem(LAST_GAME_KEY, game);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Where "Play now" goes: the setup of the last game played (which restores its remembered setup), or the
 * quiz when nothing was played yet or Settings → Remember my setup is off.
 */
export function playNowPath(storage: Pick<Storage, "getItem"> | undefined = safeStorage(), rememberSetup = getPrefs().rememberSetup): string {
  if (!rememberSetup || !storage) return "/quiz";
  try {
    const game = storage.getItem(LAST_GAME_KEY);
    return game && (playableGames as readonly string[]).includes(game) ? `/${game}` : "/quiz";
  } catch {
    return "/quiz";
  }
}

const SIDEBAR_KEY = "atlas-sidebar";

/** Device-local: whether the desktop sidebar is collapsed to an icon rail. */
export function readSidebarCollapsed(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  try {
    return storage?.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(collapsed: boolean, storage: Pick<Storage, "setItem"> | undefined = safeStorage()) {
  try {
    storage?.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
  } catch {
    /* storage unavailable */
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

// Colour theme (system / light / dark), stored per device. Shared by the desktop and the phone app.
import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";

const KEY = "atlas-theme";
export const THEME_COLOR_DARK = "#0B1020";
export const THEME_COLOR_LIGHT = "#f5f8ff";

export function readTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

/** Sets html[data-theme] and the browser UI colour (meta theme-color) for a theme choice. */
export function applyTheme(theme: string) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  const prefersLight =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: light)").matches;
  if (meta)
    meta.setAttribute(
      "content",
      theme === "light" || (theme === "system" && prefersLight) ? THEME_COLOR_LIGHT : THEME_COLOR_DARK,
    );
}

/** Saves and applies a theme choice. */
export function saveTheme(theme: ThemeChoice) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    /* storage can be unavailable; the theme still applies for this visit */
  }
  applyTheme(theme);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}

/** Fired on window by saveTheme, so every control showing the theme stays in step. */
export const THEME_EVENT = "atlas-theme-change";

function systemPrefersLight() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: light)").matches
    : false;
}

/**
 * The saved choice and whether the page is dark right now (an explicit choice, or the system setting under
 * "system"). Follows saveTheme calls from any control, other tabs and system theme changes.
 */
export function useTheme(): { choice: ThemeChoice; isDark: boolean } {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  const [prefersLight, setPrefersLight] = useState(systemPrefersLight);
  useEffect(() => {
    const sync = () => setChoice(readTheme());
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) {
        applyTheme(readTheme());
        sync();
      }
    };
    window.addEventListener(THEME_EVENT, sync);
    window.addEventListener("storage", onStorage);
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: light)") : null;
    const onMedia = () => setPrefersLight(systemPrefersLight());
    media?.addEventListener("change", onMedia);
    return () => {
      window.removeEventListener(THEME_EVENT, sync);
      window.removeEventListener("storage", onStorage);
      media?.removeEventListener("change", onMedia);
    };
  }, []);
  return { choice, isDark: choice === "dark" || (choice === "system" && !prefersLight) };
}

// Top-bar light/dark switch. One tap flips the theme you see right now and saves it for this device;
// "System" (follow the device) stays available in Settings → Display, which shares the same state.
import { Icon } from "./icons";
import { saveTheme, useTheme } from "./theme";

export function ThemeToggle() {
  const { isDark } = useTheme();
  const next = isDark ? "light" : "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Dark mode"
      aria-pressed={isDark}
      title={`Switch to ${next} mode`}
      onClick={() => saveTheme(next)}
    >
      <span className="theme-toggle-icon is-sun" aria-hidden="true">
        <Icon name="sun" size={19} />
      </span>
      <span className="theme-toggle-icon is-moon" aria-hidden="true">
        <Icon name="moon" size={18} />
      </span>
    </button>
  );
}

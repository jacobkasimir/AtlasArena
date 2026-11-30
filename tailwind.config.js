export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "rgb(var(--c-bg) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        raised: "rgb(var(--c-raised) / <alpha-value>)",
        mint: "rgb(var(--c-mint) / <alpha-value>)",
        violet: "rgb(var(--c-violet) / <alpha-value>)",
        success: "rgb(var(--c-success) / <alpha-value>)",
        danger: "rgb(var(--c-danger) / <alpha-value>)",
        paper: "rgb(var(--c-text) / <alpha-value>)",
        muted: "rgb(var(--c-muted) / <alpha-value>)",
        line: "rgb(var(--c-line) / <alpha-value>)"
      },
      // Design tokens from src/ui/tokens.css (desktop redesign): rounded-ui-md, shadow-e2 …
      borderRadius: {
        "ui-sm": "var(--r-sm)",
        "ui-md": "var(--r-md)",
        "ui-lg": "var(--r-lg)",
        "ui-xl": "var(--r-xl)",
        "ui-pill": "var(--r-pill)"
      },
      boxShadow: {
        e1: "var(--e-1)",
        e2: "var(--e-2)",
        e3: "var(--e-3)",
        glow: "var(--e-glow)"
      },
      transitionDuration: {
        fast: "var(--dur-fast)",
        base: "var(--dur-base)",
        slow: "var(--dur-slow)"
      }
    }
  },
  plugins: []
};

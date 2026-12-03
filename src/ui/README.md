# Desktop design system – `src/ui/`

Owned by package A. Packages B–G **consume** it (`import { … } from "./ui"` / `"../ui"`) and do not edit it;
ask the lead for changes. Never import from `phone/`. Styles: `tokens.css` + `ui.css`, both imported once by
`src/style.css`. Your own CSS goes in `src/styles/<package>.css`, imported by your route component
(plain CSS, tokens only, no `@apply` / `@layer`).

## Tokens (`tokens.css`)
Radii `--r-sm .6rem · --r-md .9rem · --r-lg 1.25rem · --r-xl 1.75rem · --r-pill` · elevation `--e-0…--e-3`,
`--e-glow` (tone glow) · spacing `--space-1/2/3/4/6/8/12`, `--space-gutter`, `--space-section`, `--space-card` ·
motion `--dur-fast/base/slow/reveal` (0 ms under reduced motion), `--ease-out`, `--ease-spring` · type
`--fs-display/h1/h2/h3/body/small/micro`, `--fw-black` · `.num` = tabular numbers (use for every score/timer/stat).
Colours: only `theme-tokens.css` variables and `--tone` (set by `tone-<game>` classes). New animations: wrap in
`@media (prefers-reduced-motion: no-preference) { html:not([data-motion="reduce"]) … }`.
Buttons: `.primary` / `.secondary` / `.danger-button` plus `.btn-lg`, `.btn-xl`, `.btn-tone` (fill in game tone).

## Components (all exported from `index.ts`)
| Component | Props |
|---|---|
| `GameShell` | `game: GameKey, mode: string, difficulty?, progress?: {done,total,label?}, score?: ReactNode, scoreLabel? ("Score"), streak?: number, timer?: TimerBarProps, lives?: {left,max}, onPause?, paused?, pauseLabel?, onExit?, exitLabel? ("Exit"), actions?: ReactNode, titleLevel?: 1\|2 (1 = mode is the page h1), children, aside?, className?` — Pause only renders with `onPause` (Flags only; never in timed rounds). Exit just calls `onExit`: open your own `ConfirmDialog`. |
| `TimerBar` | `msLeft, totalMs, warnAtMs? (10 s), calmFromMs? (CALM_QUESTION_MS), calm? (true = honour Settings → calm timer), label? ("Time left"), feedback? (haptic at warning)`; `role="timer"`. msLeft must come from the server deadline. |
| `ProgressBar` | `value, max, label, valueText?, showValue?, hideLabel?, variant?: brand\|tone\|success\|warning\|danger, size?: sm\|md\|lg, className?`; `role="progressbar"`. (`Meter` in setup-ui stays for compact meters.) |
| `AnswerCard` | `index, label, state?: idle\|selected\|correct\|wrong\|missed, keycap? (default index+1, null hides), onSelect(index), disabled?, chosen? (aria-pressed), ariaLabel?, describedBy?, className?, children? (flag image)`. Renders `button.answer` (e2e relies on it) with icon + word per state. |
| `FeedbackBanner` | `outcome: correct\|incorrect\|skipped\|partial, title?, points?, correctAnswer?, yourAnswer?, children? (explanation/source), action? (Next button, outside the live region), className?`; `role="status"`. `components.tsx Feedback` now renders it. |
| `ResultsScreen` | `game, title? ("<Game> results", the h1), headline?, score, scoreLabel? ("Points"), correct, total, incorrect? (default total−correct−skipped), skipped?, incorrectLabel? ("Incorrect"; null hides the tile), skippedLabel? (e.g. "Missed" in Recall, "Unsolved" in Elimination; always shown when set), timeMs?, ranked, unrankedLabel?, newBest?, previousBest?, xpGained?, xpTotal?, extra?: StatTileProps[], review?: ReactNode, onPlayAgain? \| playAgainTo?, playAgainLabel?, playAgainBusy?, reviewMistakesTo? (online only), secondary?, children?, feedback?` — medal tier, count-up score, PB ribbon/comparison, practice badge, XP block **only when `xpGained` is a number** (text "XP earned"). Also `medalTier(correct,total)`. |
| `ReviewList` | `items: ReviewItem[] ({id, prompt, outcome: correct\|incorrect\|skipped, yourAnswer?, correctAnswer?, detail?, media?}), title? ("Your answer review"), initialFilter? ("missed"), className?` — mistakes first, Missed/All toggle (`aria-pressed`). Also `sortMistakesFirst()`. |
| `ModeCard` | `game, title, tagline, howTo?, stats?: StatTileProps[], difficulty?, to, playLabel? ("Play"; accessible name "Play <title>"), secondary?: {to,label}, badge?, headingLevel? (3), children?, className?` — the card is not a link. |
| `StatTile` / `StatGrid` | `StatTile {label, value (null/undefined → "—"), icon?, tone?, hint?}` · `StatGrid {tiles?, children?, label?, className?}` (a `<dl>`; put StatTiles inside a StatGrid). |
| `StreakBadge` | `streak, min? (3), text? (n => "n in a row"), best?, className?`; pops on growth; `role="status"`. `setup-ui` re-exports it. |
| `LevelBadge` / `XpBar` | `LevelBadge {xp, size?, showCaption?}` · `XpBar {xp (total after round), gained?, label?}` — level maths from `src/progression.ts` (`levelFor`, `levelProgress → {level, xpIntoLevel, xpForLevel, xpToNext}`, `xpForLevel`), re-exported here and from `PlayerWindow`. Never hard-code 500 XP per level. `levelPercent(progress)`. |
| `PageTransition` | wraps the `<Outlet>` in `App.tsx` (already done). Restarts a 200 ms fade on path change, no re-mount, no focus change. |
| `LoadingState` / `ErrorState` / `EmptyState` / `Skeleton` / `StatusMessage` | `{label?, compact?}` · `{message, retry?, title?}` · `{icon?, title, children?, action?}` · `{lines?, label?}` · `{kind?: info\|success\|warning, children}`. `components.tsx` `Loading`/`ErrorBox` use them; `EmptyState`/`Skeleton`/`StatusMessage` are re-exported there too. |
| hooks / helpers | `useReducedMotion()`, `useCountUp(value, {from, durationMs, delayMs})`, `formatDuration(ms)`, `percentOf(a,b)`, `gameLabels`, `type GameKey` (= keys of `games` in icons.tsx). |

## Navigation (`nav.ts`, used by `App.tsx`)
Desktop (≥ 900 px): a sticky **sidebar** with Home `/home` · Play `/games` · Explorer · Challenges `/challenges` ·
Achievements `/achievements` · Statistics `/statistics`, and Admin (admins) · Settings · Collapse in its footer. The
collapsed icon rail is remembered on this device (`readSidebarCollapsed`/`writeSidebarCollapsed`) and is always used
between 900 and 1179 px. The slim top bar holds **Play now** (last game opened on this device → its setup restores the
remembered setup; else `/quiz`) and the account menu (`src/ProfileMenu.tsx`: Player overview → player panel, Profile,
Achievements, Settings, Admin, sign in / sign out). Below 900 px the sidebar hides, the top bar shows the brand, and
bottom tabs show Home · Play · Explorer · Challenges · Statistics. `/profile#statistics` and `#achievements` redirect.

## Shared component layer (`system.css`)
Loaded last by `main.tsx`: app shell, menus (`.menu-panel`, `.menu-item`), form controls (hover/focus/disabled/
`aria-invalid` and `:user-invalid` error states, one select chevron), button states, the single `.segmented`
definition and one backdrop/surface/entrance for every dialog. Style new controls with these classes instead of a
one-off variant.

## Interim pages (replace them)
`src/Games.tsx` and `src/Challenges.tsx` → package B; `src/AchievementsPage.tsx` and `src/StatisticsPage.tsx` →
package G. Keep the default export and the page `h1`.

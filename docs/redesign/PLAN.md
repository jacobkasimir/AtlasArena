# Desktop redesign – analysis and plan (2026-11-26)

Scope: the desktop app in `src/` (served at `/`). The phone app in `phone/` was just redesigned and is **not touched**
(no edits under `phone/**`). All rules in `CLAUDE.md` stay in force: server authoritative, migrations only, demo
parity, English UI, light + dark + high contrast, a11y, no new external hosts, content review rules, and
**Map Challenge and multiplayer stay deferred**.

Goal: turn the existing site into a premium geography game platform **without rebuilding it** – same stack, same
brand, same backend, same data. Every number shown must come from an existing server/demo source.

---

## 1. Inventory (what exists today)

### Routes (`src/App.tsx`)
| Route | Component | Notes |
|---|---|---|
| `/` | `AuthRedirect` (Auth.tsx) | welcome / sign-in redirect |
| `/home` | `Hub.tsx` (lazy) | hero + level bar + Leaderboard button, Continue, Today (Daily/Review/Achievements), Games grid, latest bests |
| `/quiz`, `/play/:id`, `/results/:id` | `Quiz.tsx` (lazy: QuizSetup, Game, Results) | modes classic / practice / timed (60 s) / endless (3 lives, tier-up every 5) · difficulty easy/medium/hard/expert |
| `/flags/*` | `Flags.tsx` | setup → `session/:id` → `results/:id`; server pause/resume, hints, skip, attempts |
| `/capitals/*` | `Capitals.tsx` | setup → `session/:id` → `results/:id`; typed answers EN/DE/FR |
| `/recall/*` | `Recall.tsx` | setup → `play/:id` → `results/:id` |
| `/elimination/*` | `Elimination.tsx` + `EliminationCandidates.tsx` | puzzle list → `play/:id` (result banner on the play screen); online only |
| `/review/*` | `Review.tsx` | Review my mistakes (online only) |
| `/explorer` | `Explorer.tsx` | searchable card grid (24/page), region filter, sort, detail panel with neighbours, “practise this country” |
| `/profile` | `Profile.tsx` → embeds `Statistics.tsx` (`#statistics`) and `AchievementsGrid` (`#achievements`) |
| `/settings` | `Settings.tsx` |
| `/admin` | `Admin.tsx`, `AdminReview.tsx` (lazy) |
| `/auth`, `/onboarding` | `Auth.tsx` |
Leaderboard is a dialog (`Leaderboard.tsx`), opened from Hub and from `PlayerWindow.tsx` (player panel in the header).

### Layout / navigation (`src/App.tsx` `Layout`)
Sticky glass header: logo (light/dark image pairs) · text links Home, Quiz, Flags, Capitals, Recall, Elimination,
Explorer (+ Admin) · icon links Profile (chart icon) and Settings · player button (opens `PlayerWindow`) · sign-in/out
icon. A `bottom-tabs` bar (first 5 tabs) for narrow widths. Demo banner, offline banner, phone suggestion, footer.
Focus moves to `main h1` on every navigation. Header icons are inline one-off SVGs (`ChartIcon`, `SettingsIcon`,
`SignInIcon`, `SignOutIcon`) instead of `icons.tsx`.

### Design tokens (must be preserved)
`src/theme-tokens.css` (shared with phone – **do not change values**):

| Token | Dark (default) | Light |
|---|---|---|
| `--c-bg` (Tailwind `ink`) | 11 16 32 (#0B1020) | 243 247 252 |
| `--c-surface` | 20 29 50 | 255 255 255 |
| `--c-raised` / `--c-raised-hover` | 27 40 66 / 35 51 81 | 234 240 248 / 222 232 243 |
| `--c-text` (`paper`) | 243 246 252 | 20 31 50 |
| `--c-muted` | 168 181 204 | 75 91 114 |
| `--c-line` | 128 150 183 | 77 99 128 |
| `--c-mint` (primary) / `--c-mint-ink` | 53 208 197 / 11 16 32 | same |
| `--c-violet` (secondary) | 139 124 248 | 103 83 220 |
| `--c-success` / `--c-danger` / `--c-warning` | 52 211 153 / 251 113 133 / 251 191 36 | 8 112 78 / 185 46 65 / 143 91 0 |
| `--c-focus` | 53 208 197 | 5 111 106 |
| `--shadow-card` | 0 24px 64px rgb(0 0 0/.2) | 0 24px 60px rgb(28 48 75/.08) |
| `--radius-card` / `--radius-control` | 1.5rem / .9rem (defined, almost unused) | |

Game tones (`src/game-tones.css`, shared): quiz 139 124 248 · flags 244 114 128 · capitals 245 166 35 ·
recall 45 196 182 · explorer 56 160 248 · daily 249 128 64 · review 52 199 140 · awards 226 170 30 ·
elimination 236 72 153. `IconTile` / `games` map in `src/icons.tsx` (one 24 px line-icon set, 1.75 stroke).

Brand gradients: body background = violet radial (84% −12%) + mint radial (5% 46%) + surface linear; progress bars
mint → violet (`.game-progress`). Primary button = mint fill with mint-ink text + mint glow shadow. `.map-grid`
32 px grid texture in `--c-map-grid`.

Typography: `Inter, ui-sans-serif, system-ui, …` – **Inter is not bundled**, so the system UI font renders.
Headings `.heading` = 3xl/4xl, font-black, tight tracking, `text-wrap: balance`; `.eyebrow` = xs, bold, 0.16em
uppercase in `--c-focus`; `.game-prompt` clamp(1.65rem, 3vw, 2.6rem) weight 780.

Feedback colours: `src/desktop-fixes.css` `--fb-success/--fb-second-try/--fb-danger/--fb-wrong-name` with contrast
notes (AA / high contrast). Display prefs: `src/prefs.css` (`data-motion`, `data-text-size`, `data-contrast`, …).

Observed inconsistency: `src/style.css` (2 013 lines, dense) uses ~15 different radii (.65rem … 1.5rem, 999px),
several ad-hoc shadows and one-off keyframes per game (`answer-pop`, `recall-pop`, `elim-rise`, …).

### Shared components
- `components.tsx`: `useLoad`, `ErrorBox`, `Loading`, `OfflineBanner`, `Feedback` (quiz feedback card), `download`.
- `setup-ui.tsx`: `ModePage`, `SetupForm`, `Step`, `OptionCards`, `Chips`, `Meter`, `StartBar`, `SideCard`,
  `ResumeList`, `StreakBadge`, `AutoContinueBar`, `ContinueHint`.
- `game-setup.tsx`: `GameSetup` (Flags/Capitals/Recall setup), `BestsCard`, `BestsList`, `useTimeLeft`, `TimeLeft`,
  `RoundTags`, `badgeText`, `formatClock`, `describeSetup`, types `PersonalBest`, `GameStats`.
- `ConfirmDialog.tsx` + `useDialog.ts` (focus trap), `icons.tsx` (`Icon`, `IconTile`, `games`), `shortcuts.tsx`,
  `prefs.ts` (`usePrefs`, `haptic`, `useLeaveGuard`, `showCountdown`, `autoContinueMs`, `prefersReducedMotion`),
  `sound.ts` (`cue`, `playSound`).
- `Today.tsx`: `DailyCard`, `ReviewCard`, `AchievementsCard`. `Achievements.tsx`: `Badge`, `AchievementsGrid`.
  `Leaderboard.tsx`: `LeaderboardDialog`, `LeaderboardBody`. `PlayerWindow.tsx` (1 154 lines): overview, stats,
  profile, appearance sections, `levelProgress`, `XP_PER_LEVEL = 500`.

### Server data available (via `src/api.ts`, every call has a demo branch or rejects `ONLINE_ONLY`)
| Data | Call | Demo |
|---|---|---|
| Profile, XP, quiz totals (games/correct/incorrect), best per quiz mode, recent sessions | `api.dashboard()` → `arena_dashboard` | yes |
| Level | client `level(xp) = 1 + floor(xp/500)` (display only, from server XP) | yes |
| XP sources | **only quiz sessions** (`private.game_sessions.xp` → `public.xp_events`; daily = a classic session). Flags, Capitals, Recall, Elimination award **no XP**. | – |
| In-round streak / best streak | quiz `View.stats.streak/bestStreak` (server) | yes |
| Daily challenge + daily streak (current/best), rank, top 10 | `dailyStatus`/`dailyStart` | **online only** |
| Review my mistakes | `reviewSummary/Start/View/Answer` | online only |
| Achievements (tiers, progress) | `arena_achievements` | online only |
| Personal bests (Flags/Capitals/Recall) | `arena_personal_bests` | yes |
| Per-game totals: rounds, correct, answered, timeMs, lastPlayedAt, `places` (distinct codes answered right) | `arena_game_stats` | yes |
| Recall “named” codes (countries/capitals) | `recallSetup().recalled` | yes |
| Flags/Capitals top five + `finalBadge` (first_run/new_best/not_best/unranked) | `*Results` | yes |
| Quiz `previousBest` on results | `arena_result` | yes |
| Leaderboard (all / week; real players) | `arena_leaderboard` | yes (demo) |
| Elimination catalog (difficulty, plays, best, active) | `elimCatalog` | online only |
| Explorer catalog (name, capital, region, flags, population, area, languages, currencies, borders, neighbours, memberships, practice counts, `codeAlpha3`) | `arena_explore` | yes |

**“Countries discovered” – can it be computed reliably today? Only partially.** `arena_game_stats.places` gives a
*count per game* (Flags, Capitals, Recall) of distinct countries answered correctly, but the per-game sets overlap
and the codes are not returned, so the client cannot build a union. Recall additionally returns its code lists.
Quiz questions have `private.questions.country_code`, but no RPC exposes “correct quiz answers per country”.
→ A reliable single number (and Explorer “discovered” marks) needs **one new read-only RPC** (Package S below).
Until then the UI may show only per-game counts (“142 flags recognised”) – never a summed “countries discovered”.

---

## 2. Gap analysis (brief → state)

| Brief item | State | Evidence / note |
|---|---|---|
| Keep colour scheme / brand | Exists | tokens above; keep values, refine usage only |
| Home hero with Play Now / Continue | Partial | `Hub.tsx` hero has greeting + level, no primary Play Now; Continue is a list further down |
| Level / XP / streak / progress in hero | Partial | level + XP bar exist (`hub-level`); daily streak only inside `DailyCard`; no single progress summary |
| Game mode cards with identity, description, what you do, stats, prominent play, hover | Partial | `GameCard` in Hub: icon tile + text + stat line; no play button, no difficulty info; Elimination stat is hard-coded (“24 puzzles · 3 difficulties”) – replace with `elimCatalog` |
| Continue playing | Exists | `continueItems()` covers Quiz, Flags, Capitals, Recall (not Elimination `activeId`) |
| Daily challenge | Exists (online) | `Today.tsx DailyCard`, streak, rank, top 10 |
| Daily **XP bonus** | Missing | daily is a normal classic session, no bonus. Needs server change → **out of scope unless the user approves** (see §6 optional) |
| Progress overview: games played, correct, accuracy, streak, total XP | Partial | data exists (dashboard totals, gameStats, daily streak, XP) but spread over Hub, PlayerWindow, Statistics |
| Countries discovered | Missing | needs Package S RPC (see above) |
| Consistent game interface (header, progress, score, timer, feedback, pause/exit, results) | Partial | each mode has its own layout (`game-layout` quiz sidebar; `flags-*`; `capitals-*`; `recall-*`; `elim-*`); timers: quiz `timer-track`, others `TimeLeft`; exit via `ConfirmDialog`/leave dialog per mode |
| Pause | Partial | **server pause only in Flags** (`flagsPause/Resume`). Timed rounds must not pause (CLAUDE.md). Others: Exit only – do not fake pause |
| Instant feedback | Exists | per-mode feedback cards, `answer-pop/shake`, `haptic`, `cue` |
| Quiz immersion + difficulty | Partial | 4 modes × 4 difficulties exist; play screen is card + sidebar |
| Flags prominent + streaks, timed/practice | Partial | flag image prominent; time limits + random samples (= practice, unranked) exist; **no streak display** (can be derived from server-confirmed entry outcomes, display only) |
| Capitals challenge + review of misses | Partial | results have a review list (round order); Review my mistakes includes capitals (online) |
| Explorer: map, clickable countries, info panels, neighbours/regions nav, discovered | Partial | info panel + neighbour links + region filter exist; **no map** (no geometry in repo), no discovered marks |
| XP, levels, progress bars | Exists | XP/level (quiz only), `Meter`, `.game-progress` |
| Achievements | Exists (online) | `AchievementsGrid`, `AchievementsCard`; only inside `/profile#achievements` |
| Personal bests | Exists | `BestsCard/BestsList`, quiz `previousBest`, flags/capitals `finalBadge` |
| Practice / Timed / Survival | Exists (quiz) | Quiz Practice, Timed, **Endless = survival (3 lives)**. Flags/Capitals/Recall: random sample = practice (unranked), time limit = timed; no survival – do not add (new mode) |
| Easy/Medium/Hard | Partial | Quiz easy/medium/hard/expert; Elimination easy/medium/hard; Flags/Capitals/Recall pool “All / Well-known / Your picks” – label honestly, do not invent tiers |
| Results: score, correct/incorrect, accuracy, time, PB, XP, play again, review incorrect | Partial | quiz results have score, XP, previous best, review; Flags/Capitals have score, time, top five, badge, review (round order); Recall missed/found tabs; Elimination banner. XP only for quiz – show XP **only where server returns it** |
| No fake online features / leaderboards | Exists | leaderboard and daily top 10 are real |
| Structured layouts, consistent radii/shadows/sizing | Missing | ~15 radii, ad-hoc shadows (see inventory) |
| Micro-animations, animated progress bars, page transitions, reduced motion | Partial | many one-off keyframes; reduced motion handled by `prefs.css` + media query; no page transition |
| Consistent icon set | Partial | `icons.tsx` exists; header uses one-off SVGs, quiz hearts and leave dialog use inline SVG, feedback uses ✓/✕ glyphs |
| Nav: Home, Play, Explorer, Challenges, Achievements, Statistics, Settings | Partial | Home/Explorer/Settings exist; per-game links instead of Play; Achievements/Statistics are anchors inside Profile; no Challenges page |
| Loading / empty / error states | Partial | `Loading`, `ErrorBox`, `.empty-state`, PlayerWindow skeletons – inconsistent |
| Keyboard + contrast | Exists | focus ring tokens, h1 focus, shortcuts, high-contrast prefs – keep |

---

## 3. Explorer world map – feasibility and recommendation

**Options**
1. *No map*: improve the card grid (region tabs, discovered marks, neighbour navigation, quick-practice). Zero
   bundle cost, but the brief’s “more exploratory” goal is only partly met.
2. *Runtime topojson*: add `world-atlas` + `topojson-client` (+ `d3-geo`) as runtime dependencies and project in
   the browser. Works, but adds ~60–90 KB min JS (d3-geo) plus the topology, and violates “no unnecessary deps”.
3. **Build-time SVG paths (recommended)**: `world-atlas` (Natural Earth admin-0, public domain; package ISC) and
   `topojson-client` as **devDependencies only**. A script `scripts/build-world-map.mjs` (run manually, output
   committed, like other generated data) converts `countries-50m.json` to a compact JSON
   `src/explorer/world-map.json`: `[{ id (ISO numeric), a3 (alpha-3), d (SVG path, projected + rounded to 0.1),
   cx, cy (label/marker point), small (bool) }]`. Projection: Equal Earth, implemented in ~15 lines in the
   script (no d3-geo). Rendering: plain inline `<svg>` with `<path>`s in React. No runtime dependency, no external
   host, no CSP change (inline SVG is same-document), cacheable by the service worker as a build asset.

**Bundle**: `countries-50m` topology ≈ 0.75 MB raw; after projecting, simplifying (topojson `presimplify`/
quantize in the script) and rounding, expect ≈ 150–250 KB raw / ≈ 50–80 KB gzip. Budget: **≤ 90 KB gzip** for the
map data. The data is loaded with a dynamic `import("./explorer/world-map.json")` from the Explorer route only
(Explorer is already a lazy chunk; the map is a second lazy chunk so the list view renders first). If over
budget, fall back to `countries-110m` (≈ 105 KB raw topology, ~177 features) + markers for missing states.

**Code mapping**: world-atlas ids are ISO 3166-1 numeric strings; `arena_explore` returns `code` (alpha-2 or
non-ISO) and `codeAlpha3`. Need a numeric ↔ alpha-3 table: generate once into `content/geo/iso-numeric.json`
(rule 22: data lives in `content/`) from the restcountries `ccn3`/`cca3` fields already present in the local
import input (`country-import/input/*.json`, not committed) – or type it from the ISO standard; commit only the
generated table. Known gaps to handle explicitly in the script: features without an id (Kosovo → XKX,
N. Cyprus, Somaliland → no catalog match, render as neutral land, not clickable); Natural Earth merges some
overseas parts (e.g. French Guiana inside France) – those catalog entries get “not shown separately on the map”.

**Small states / territories**: features whose projected bbox is < ~4 px (Andorra, Monaco, San Marino, Vatican,
Liechtenstein, Singapore, Malta, Bahrain, Maldives, many Pacific islands) are flagged `small` and drawn as a
clickable dot (≥ 24 px hit area via transparent circle) at `cx,cy`. Catalog entries with no geometry at all
stay reachable through search and the list (badge “Not on the map”).

**Interaction / a11y**: map = pointer enhancement; the **search + list stays the keyboard and screen-reader
path** (no 240 tab stops on paths). Hover highlights + tooltip (name), click opens the existing detail panel
(`?place=` param, same as today), selected country outlined, neighbours tinted, region filter dims other regions,
zoom buttons (+ / − / reset, `aria-label`s) and wheel/drag pan via `viewBox` (reduced motion: no animated zoom).
Discovered countries (Package S) tinted in mint, others neutral – legend with text, not colour only.
Caption: “Map: Natural Earth. Borders are simplified and do not imply any political position.”

**CLAUDE.md**: Map Challenge (a game mode where you locate places on a map) remains **deferred**. The Explorer
map is a read-only browsing aid: no questions, no scoring, no sessions, no “click the country” prompts, no new
RPCs for it. It must not be presented as a game. Reusing it for a Map Challenge later is a separate decision.

**Recommendation**: option 3 (build-time SVG, lazy-loaded, devDependencies only), with option 1’s list
improvements kept as the primary accessible view. If the size budget cannot be met, ship the list improvements
and the 110m map.

---

## 4. Design direction

Keep: all colour tokens and tone values, logo images, mint primary / violet secondary, body gradients,
`.map-grid` texture, Inter/system font stack, eyebrow + heavy heading style, line-icon set.

Refine (new tokens live in a **new desktop-only file `src/ui/tokens.css`**, imported from `style.css` after
`theme-tokens.css`; `theme-tokens.css` and `game-tones.css` are shared with phone and stay unchanged):

```css
/* radii – 4 steps replace the ~15 ad-hoc values */
--r-sm: .6rem;   /* chips, keycaps, small tiles */
--r-md: .9rem;   /* controls, buttons, answer cards (= --radius-control) */
--r-lg: 1.25rem; /* cards, panels */
--r-xl: 1.75rem; /* hero, game stage, results hero */
--r-pill: 999px;
/* elevation – derived from existing --shadow-card */
--e-0: none;
--e-1: 0 1px 0 rgb(var(--c-line) / .12), 0 6px 18px rgb(0 0 0 / .10);
--e-2: var(--shadow-card);
--e-3: 0 28px 90px rgb(0 0 0 / .32);            /* dialogs */
--e-glow: 0 10px 30px rgb(var(--tone, var(--c-mint)) / .22); /* primary / hover in game tone */
/* spacing – 4 px base, use Tailwind steps 1,2,3,4,6,8,12 (0.25 … 3rem); page gutter 1.25→2rem; section gap 2.5rem */
--space-section: 2.5rem; --space-card: 1.5rem;
/* motion */
--dur-fast: 120ms; --dur-base: 200ms; --dur-slow: 360ms; --dur-reveal: 700ms;
--ease-out: cubic-bezier(.2,.8,.2,1); --ease-spring: cubic-bezier(.34,1.56,.64,1);
/* type scale */
--fs-display: clamp(2.4rem, 4vw, 3.4rem); --fs-h1: clamp(1.9rem, 3vw, 2.5rem); --fs-h2: 1.5rem; --fs-h3: 1.125rem;
--fw-black: 850; font-variant-numeric: tabular-nums for every score/timer/stat value (.num utility)
```
Reduced motion: all new animations go through `@media (prefers-reduced-motion: no-preference)` **and**
`html:not([data-motion="reduce"])`; state is never conveyed by motion alone. Game tone: every mode surface sets
`tone-<game>` so `--tone` drives accents (header strip, progress, glow) – the existing mechanism.

### Shared desktop game components – `src/ui/` (new folder, owned by Package A)
Props mirror the phone foundation (`phone/src/ui/game.tsx`) so both apps behave the same, but desktop code
**does not import from `phone/`**. Feedback: `haptic()` from `src/prefs.ts` + `cue()` from `src/sound.ts`.

| Component (file) | Purpose / props |
|---|---|
| `GameShell` (`src/ui/GameShell.tsx`) | page frame for every play screen: `{ game: keyof games, mode: string, difficulty?: string, progress?: {done,total,label}, score?: ReactNode, streak?: number, timer?: { msLeft, totalMs, warnAtMs, calm } , lives?: {left,max}, onPause?, paused?, onExit, exitLabel, children, aside? }` → header row (IconTile + mode + difficulty chip · progress bar · score · `TimerBar` · pause (only if `onPause`) · exit), main stage, optional sidebar. Sets `tone-<game>` |
| `TimerBar` (`src/ui/TimerBar.tsx`) | countdown bar with warning state at `warnAtMs`, honours `showCountdown(prefs, …)` calm mode; `role="timer"`/progressbar, text value |
| `ProgressBar` (`src/ui/ProgressBar.tsx`) | `role="progressbar"`, animated width (mint→violet or tone), label + value text; replaces `.game-progress`/`Meter` look (keep `Meter` export as a thin wrapper) |
| `AnswerCard` (`src/ui/AnswerCard.tsx`) | multiple-choice button `{ index, label, state: idle/selected/correct/wrong/missed, keycap?, onSelect, disabled, children (flag image) }`; colour + icon + word, `aria-pressed`/`aria-describedby` |
| `FeedbackBanner` (`src/ui/FeedbackBanner.tsx`) | `{ outcome: correct/incorrect/skipped/partial, title, points?, correctAnswer?, yourAnswer?, children (explanation, source), action (Next) }`, `role="status"`; replaces `components.tsx Feedback` look |
| `ResultsScreen` (`src/ui/ResultsScreen.tsx`) | `{ game, title "<Game> results", score, scoreLabel, correct, total, timeMs?, ranked, newBest, previousBest?, xpGained?, xpTotal?, extra stats, review: ReactNode (mistakes first), onPlayAgain / playAgainTo, secondary actions }`; medal tier (`medalTier` copied semantics: ≥90 gold, ≥70 silver, ≥50 bronze), count-up score, “Practice · not ranked” badge, XP bar + level-up only when `xpGained` is given |
| `ReviewList` (`src/ui/ReviewList.tsx`) | results review rows, mistakes first, filter “Missed / All” |
| `ModeCard` (`src/ui/ModeCard.tsx`) | game card `{ game, title, tagline, howTo, stats: StatTile[], difficulty?, to, playLabel, secondary? }` with tone strip, hover lift (motion-gated), whole card not a link (primary Play button + optional details link) |
| `StatTile` / `StatGrid` (`src/ui/Stat.tsx`) | `{ label, value, icon?, tone?, hint? }`, tabular numbers, empty value “—” |
| `StreakBadge` (`src/ui/StreakBadge.tsx`) | flame + count, pop on increase (≥ 3), `role="status"`; `setup-ui.tsx StreakBadge` re-exports it |
| `XpBar` / `LevelBadge` (`src/ui/Level.tsx`) | level ring/badge + XP progress from `XP_PER_LEVEL` (move constant + `levelProgress` here; `PlayerWindow` re-exports) |
| `PageTransition` (`src/ui/PageTransition.tsx`) | wraps `<Outlet>`; keyed by pathname; 200 ms fade/rise, off under reduced motion; must not steal the h1 focus |
| `EmptyState`, `Skeleton`, `StatusMessage` (`src/ui/States.tsx`) | one look for empty / loading / error (wrap `Loading`, `ErrorBox`) |
| `Button` classes | keep `.primary/.secondary/.danger-button`; add `.btn-lg`, `.btn-xl` and `.btn-tone` (tone-coloured) in `src/ui/ui.css` |
| `src/ui/motion.ts` | `useReducedMotion()` (OS + `data-motion`), `useCountUp()` |
| `src/ui/index.ts` | barrel export |

CSS for these lives in `src/ui/ui.css` (plain CSS with tokens, `ui-` prefix), imported once by `style.css`.

---

## 5. Navigation design (all items are real pages)

Primary header nav (desktop ≥ 900 px; icons from `icons.tsx`):
**Home** `/home` · **Play** `/games` · **Explorer** `/explorer` · **Challenges** `/challenges` ·
**Achievements** `/achievements` · **Statistics** `/statistics` · **Settings** `/settings` (icon) · player button
(PlayerWindow, Profile) · Admin (admins only). A persistent **“Play now”** mint button in the header opens the
last-used game setup (remembered setup via `loadSetup`) or `/quiz`; `Continue` appears in the hero.

- `/games` (not `/play`: `/play/:id` is the quiz play route) = “Play” page: all six ModeCards (Quiz, Flags,
  Capitals, Recall, Elimination, Explorer as “Learn” card) + quiz mode quick links. Mirrors phone `/games`.
- `/challenges` = Daily challenge (online), Review my mistakes (online), Elimination puzzles of the day/next unsolved
  (online, from `elimCatalog`), Leaderboard (all/week, embedded `LeaderboardBody`). Justified: all four are real,
  server-backed, and currently scattered. In the demo the online-only cards show the existing ONLINE_ONLY text.
- `/achievements` = full `AchievementsGrid` (online; demo: message). `/statistics` = `Statistics` + quiz totals
  from `dashboard` + progress overview. `/profile#statistics` and `#achievements` redirect to the new routes.
- Per-game links leave the top bar (they are on `/games` and Home). Narrow widths (< 900 px): existing
  `bottom-tabs` with Home · Play · Explorer · Challenges · Statistics; Achievements/Settings through the player menu.
- `src/view-mode.ts` route map: desktop `/games` ↔ phone `/games`; `/statistics` → phone `/profile/statistics`;
  `/achievements` → `/profile/achievements`; `/challenges` → phone `/` (no phone page; not exact).

---

## 6. Server work (only what is truly needed)

**Package S – `arena_discovered()` (required for “countries discovered” and Explorer marks).**
New migration `supabase/migrations/2026112612xxxx_discovered_places.sql`: `public.arena_discovered()`
`returns jsonb`, `SECURITY DEFINER`, `SET search_path = ''`, **volatile** (calls `private.require_user()` and
`private.rate('discovered', 60)`), returns `{ codes: text[], bySource: { flags: n, capitals: n, recall: n, quiz: n },
total: n }` = distinct `country_code` with a correct outcome in `private.flags_session_entries`
(`outcome = 'correct'`), `private.capital_session_entries` (`outcome = 'correct'`),
`private.recall_session_entries` (`found_at is not null`) and quiz answers
(`private.answer_submissions.correct` joined to `private.questions.country_code` via `question_id`; verify the
join key in the migration). Grants: revoke from public/anon, grant to authenticated. Only codes of the caller;
no answers or explanations returned. Definition shown in UI: “Places you have answered correctly at least once
in Quiz, Flags, Capitals or Recall.”
Client: `api.discovered()` in `src/api.ts` + type `Discovered` in `src/discovered.ts`; demo branch computes the
same union from the demo engines’ localStorage sessions (`flags-demo`, `capitals-demo`, `recall-demo`, `demo`) in
`src/discovered-demo.ts` (+ unit test). Backend test in `tests/backend.test.ts`.

**Optional, needs the user’s go-ahead (not in any package):** daily challenge XP bonus, XP for Flags/Capitals/
Recall/Elimination, survival modes outside Quiz. These change server scoring/progression rules. Without approval
the UI shows XP only where the server returns it (quiz + daily) and says “XP comes from quiz rounds”.

---

## 7. Work packages (non-overlapping file ownership)

Order: **A** and **S** first (in parallel). **B–G** start after A is merged (they consume `src/ui/**`); B and F also
need S. Files not listed are frozen; a package needing a change in another package’s file asks the lead.
Shared frozen files for B–G: `src/ui/**`, `src/main.tsx`, `src/App.tsx`, `src/style.css`, `src/api.ts`, `src/domain.ts`,
`src/theme-tokens.css`, `src/game-tones.css`, `src/prefs*.{ts,css}`, `src/icons.tsx` (A may add icons),
`phone/**` (never). Each package adds its own CSS in **its own new file** `src/styles/<package>.css`, imported by
its own route component (no edits to `style.css` after A), plain CSS with tokens, no `@apply`/`@layer`.
Every package: `npm run build` + `npm test` pass; demo mode works; light/dark/high contrast; 360 px; keyboard.

### A – Design system + navigation/layout shell (first)
Owns: `src/ui/**` (new), `src/styles/` folder creation, `src/style.css` (shared classes only; mode-specific
`flags-*`/`capitals-*`/`recall-*`/`elim-*`/`explorer-*`/`hub-*` rules stay as they are and are overridden or
retired by B–F in their own `src/styles/*.css`), `src/components.tsx`, `src/setup-ui.tsx` (re-skin to tokens; keep exports/props), `src/icons.tsx`
(add icons: play, pause, heart, chart, logout, login …), `src/App.tsx` (nav, routes for `/games`,
`/challenges`, `/achievements`, `/statistics` pointing at lazy components owned by B/G – A creates **stub files only
if needed and hands them over**: preferred is that A adds the routes with lazy imports of
`./Games`, `./Challenges`, `./AchievementsPage`, `./StatisticsPage` which B/G create), `src/view-mode.ts`,
`src/PageTransition` usage, `tailwind.config.js` (extend radii/shadows from tokens), `src/ConfirmDialog.tsx`
(look only), `src/PlayerWindow.tsx` (header/nav integration only: move `XP_PER_LEVEL`/`levelProgress` to
`src/ui/Level.tsx` and re-export), `src/PhoneSuggestion.tsx` (look only).
Tasks: tokens file; all `src/ui` components above with unit tests (`src/ui/*.test.tsx`); header nav + Play now +
bottom tabs; replace inline header SVGs with `Icon`; PageTransition; unify loading/empty/error; radii/shadow
cleanup in `style.css` for shared classes (`.card`, buttons, inputs, `.answer`, `.chip`) without changing
mode-specific classes owned by C–F; route redirects `/profile#statistics|#achievements`.
Tests to update: `components.test.tsx`, `ConfirmDialog.test.tsx`, `PlayerWindow.test.tsx`, `view-mode.test.ts`,
`ViewModeControl.test.tsx`, `PhoneSuggestion.test.tsx`, e2e `tests/e2e/game.spec.ts` (nav link “Explorer” stays).

### S – Server: discovered places (parallel with A)
Owns: new migration (above), `src/api.ts` (only the `discovered` entry; A must not touch `api.ts`),
`src/discovered.ts`, `src/discovered-demo.ts`, `src/discovered-demo.test.ts`, `tests/backend.test.ts` (new case).
Tasks: as §6. Run the integration test only against a disposable project; do not apply to the hosted DB from code.

### B – Home dashboard + Play page + Challenges page
Owns: `src/Hub.tsx`, `src/Today.tsx`, new `src/Games.tsx` (`/games`), new `src/Challenges.tsx` (`/challenges`),
`src/Leaderboard.tsx` (embed `LeaderboardBody` on Challenges; dialog keeps working), `src/styles/home.css`,
tests `src/Today.test.tsx`, `src/Leaderboard.test.tsx`, new `src/Hub.test.tsx`, `src/Games.test.tsx`,
`src/Challenges.test.tsx`.
Tasks: hero (greeting, LevelBadge + XpBar, daily streak via `StreakBadge`, **Play now** + **Continue** primary
actions – Continue = most recent active round incl. Elimination `activeId`); progress overview StatGrid: games
played (quiz totals + per-game rounds), correct answers, accuracy, daily streak (online), total XP, countries
discovered (S; hide tile if unavailable); ModeCards for Quiz, Flags, Capitals, Recall, Elimination (real
`elimCatalog` counts; online-only note in demo), Explorer; Continue list; Daily card restyle; latest bests.
`/games` page; `/challenges` page (Daily, Review, Elimination next puzzle, Leaderboard all/week).

### C – Quiz + Review adoption
Owns: `src/Quiz.tsx`, `src/quiz-meta.ts`, `src/Review.tsx`, `src/QuestionEditor.tsx` (only placement of the
admin “Edit question” button), `src/styles/quiz.css`, tests `src/Review.test.tsx`, `src/QuestionEditor.test.tsx`,
`src/domain.test.ts` (if helpers move), e2e quiz steps in `tests/e2e/game.spec.ts` (coordinate with A: A edits
nav steps, C edits quiz steps – same file, sequential, C after A).
Tasks: QuizSetup as ModePage with mode cards (Classic / Practice / Timed / **Endless (survival, 3 lives)**) and
difficulty Easy/Medium/Hard/Expert with catalog counts (keep `arena_quiz_catalog` filter); Game in `GameShell`
(score, streak, lives, TimerBar for timed from server deadline, progress), `AnswerCard`s with number keys,
`FeedbackBanner`; Results via `ResultsScreen` (score, correct/incorrect, accuracy, avg time, previous best /
new best, XP earned from `stats.xp`, review mistakes first, Play again, “Review my mistakes” link online);
Review screen in `GameShell`. Keep e2e texts or update them: “Start adventure”, “Next question”, “XP earned”,
“Your answer review”, “Time left”, `button.answer` class.

### D – Flags + Capitals adoption
Owns: `src/Flags.tsx`, `src/Capitals.tsx`, `src/capitals-domain.ts` (pure helpers only, e.g. derived streak from
confirmed outcomes), `src/desktop-fixes.css` (sole owner; Flags/Capitals/Recall feedback colours – E asks D for
Recall changes),
`src/styles/geo.css`, tests `src/Flags.test.tsx`, `src/flags-image.test.tsx`, `src/flags-demo.test.ts`,
`src/capitals-domain.test.ts`, new `src/Capitals.test.tsx`.
Tasks: play screens in `GameShell` (Flags: real pause/resume; Capitals: Exit only; timed rounds: no pause),
big flag stage, `AnswerCard` grid for country→flag, typed answer row with pop/shake, streak display derived from
server outcomes (display only), TimerBar; results via `ResultsScreen` (score, correct/incorrect/skipped, time,
`finalBadge` → new best / practice badge, top five, review mistakes first, Play again via existing setup URL,
“Review my mistakes” online); no XP shown (none awarded). Setup stays `GameSetup` (owned by D? **no** –
`src/game-setup.tsx` is owned by E, see below; D requests changes).

### E – Recall + Elimination adoption (+ shared setup)
Owns: `src/Recall.tsx`, `src/Elimination.tsx`, `src/EliminationCandidates.tsx`, `src/recall-domain.ts` (no
change to `normalizeRecall` – byte-for-byte rule), `src/elimination-domain.ts`, `src/game-setup.tsx`
(visual re-skin of `GameSetup`, `BestsCard`, `TimeLeft` → `TimerBar`; keep props, keys and best signatures),
`src/styles/typing.css`, tests `src/Recall.test.tsx`, `src/recall-domain.test.ts`, `src/Elimination.test.tsx`,
`src/elimination-domain.test.ts`, `src/game-setup.test.ts`.
Tasks: Recall play in `GameShell` (found counter as progress, TimerBar, found feed with pop, missed list first on
results via `ResultsScreen`, `ranked=false` for samples); Elimination in `GameShell` (time, guesses, hints left,
group cards in tone colours, solved-chain reward, wrong-guess shake), results via `ResultsScreen` (solved/total,
time, best from catalog, hinted → not a best). Re-skin `GameSetup` once for Flags/Capitals/Recall.

### F – Explorer
Owns: `src/Explorer.tsx`, new `src/explorer/**` (`WorldMap.tsx`, `world-map.json`, `map-utils.ts` + tests),
`scripts/build-world-map.mjs`, `content/geo/iso-numeric.json`, `package.json`/`package-lock.json` (devDependencies
`world-atlas`, `topojson-client` only), `src/styles/explorer.css`, tests `src/Explorer.test.tsx`, e2e Explorer
steps in `tests/e2e/game.spec.ts` (after C), README section “Map data” (attribution).
Tasks: §3 map (lazy chunk, size budget, small-state dots, no-geometry badge, zoom/pan buttons, list/search as
keyboard path), map ↔ list ↔ detail panel sync (`?place=`), neighbour and region navigation, discovered marks +
“x of y discovered” per region (S), “Practise this region/country” links into existing setups. Not a game.

### G – Progression, results polish, achievements, statistics pages
Owns: `src/Achievements.tsx`, `src/Statistics.tsx`, new `src/AchievementsPage.tsx` (`/achievements`), new
`src/StatisticsPage.tsx` (`/statistics`), `src/Profile.tsx` (remove embedded stats/achievements, link to new
pages), `src/styles/progress.css`, tests `src/Achievements.test.tsx`, new `src/Statistics.test.tsx`.
Tasks: Achievements page (categories, tiers, progress bars, earned/locked, next-up; online-only message in demo);
Statistics page (quiz totals + per-mode bests from `dashboard`, per-game `gameStats`, personal bests with filters,
countries discovered by source from S, time played, daily streak online); level/XP panel using `src/ui/Level`.
Note: `ResultsScreen` itself is A’s; G only consumes.

Dependencies: A → (B, C, D, E, F, G); S → (B tile, F marks, G stat); E’s `GameSetup` re-skin → D setup screens
(D waits for or coordinates with E on `game-setup.tsx`); C then F edit `tests/e2e/game.spec.ts` sequentially
after A.

---

## 8. Final QA checklist (lead)
`npm run build`, `npm test` (Linux shell needs its own `npm ci`; `api.auth.test.tsx` needs `VITE_SUPABASE_*` –
known open issue), `npm run test:e2e`; run the demo (`npm run dev` with empty env) and an online session; walk each
mode end to end (setup → play → feedback → results → saved progress); every nav link resolves; 360 / 768 / 1280 /
1440 px; light, dark, high contrast, text size larger, reduce motion; keyboard only; check no new external hosts
in network tab (CSP unchanged); Explorer map chunk size reported in the build output.

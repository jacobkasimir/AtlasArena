// "Play" page (/games): every game mode as a large ModeCard with its mode variants, plus "Recently played".
// Also exports the shared mode cards used on Home. Every number comes from the server or the demo engines.
import { Link } from "react-router-dom";
import { api, isDemo } from "./api";
import { useLoad } from "./components";
import { modes, type Dashboard, type EliminationDifficulty, type EliminationPuzzle } from "./domain";
import type { Discovered } from "./discovered";
import type { GameStat, GameStats } from "./game-setup";
import { Icon, IconTile, games, type IconName } from "./icons";
import { accuracy, modeIcons, modeNames } from "./quiz-meta";
import { EmptyState, ErrorState, ModeCard, Skeleton, type GameKey, type StatTileProps } from "./ui";
import "./styles/home.css";

export type ModeData = {
  quiz: Dashboard;
  stats: GameStats | null;
  elimination: EliminationPuzzle[] | null;
  discovered: Discovered | null;
};

const optional = <T,>(promise: Promise<T>) => promise.catch(() => null);

/** Keeps a value only when it has the expected shape (a failing or unavailable call gives null). */
export function validStats(value: unknown): GameStats | null {
  return value && typeof value === "object" && "flags" in value && "capitals" in value && "recall" in value ? (value as GameStats) : null;
}
export function validDiscovered(value: unknown): Discovered | null {
  return value && typeof value === "object" && typeof (value as Discovered).total === "number" ? (value as Discovered) : null;
}

async function loadGames(): Promise<ModeData> {
  const [quiz, stats, elimination, discovered] = await Promise.all([
    api.dashboard(),
    optional(api.gameStats()),
    optional(api.elimCatalog()),
    optional(api.discovered()),
  ]);
  return {
    quiz,
    stats: validStats(stats),
    elimination: Array.isArray(elimination) ? elimination : null,
    discovered: validDiscovered(discovered),
  };
}

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : null);

/** Rounds, accuracy and places for Flags/Capitals/Recall. Hidden (undefined) when the totals are unavailable. */
export function roundStats(stat: GameStat | undefined, placesLabel: string): StatTileProps[] | undefined {
  if (!stat) return undefined;
  if (stat.rounds === 0) return [{ label: "Rounds", value: 0, hint: "No finished rounds yet" }];
  return [
    { label: "Rounds", value: stat.rounds.toLocaleString("en-US") },
    { label: "Correct", value: percent(stat.correct, stat.answered) },
    { label: placesLabel, value: stat.places.toLocaleString("en-US") },
  ];
}

const difficultyNames: Record<EliminationDifficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** Difficulty tiers that really exist in the puzzle catalog, in order. */
export function eliminationDifficulties(puzzles: EliminationPuzzle[]): string {
  const present = (["easy", "medium", "hard"] as const).filter((tier) => puzzles.some((puzzle) => puzzle.difficulty === tier));
  return present.map((tier) => difficultyNames[tier]).join(" · ");
}

export function eliminationStats(puzzles: EliminationPuzzle[] | null): StatTileProps[] | undefined {
  if (!puzzles) return undefined;
  const played = puzzles.filter((puzzle) => puzzle.plays > 0).length;
  const solved = puzzles.filter((puzzle) => puzzle.best && puzzle.best.solved === puzzle.total).length;
  return [
    { label: "Puzzles", value: puzzles.length },
    { label: "Played", value: played },
    { label: "Solved", value: solved, hint: "Every clue, no hints" },
  ];
}

type Variant = { to: string; label: string; icon: IconName };

const variants: Partial<Record<GameKey, Variant[]>> = {
  quiz: modes.map((mode) => ({ to: `/quiz?mode=${mode}`, label: modeNames[mode], icon: modeIcons[mode] })),
  flags: [
    { to: "/flags?mode=flag_to_country", label: "Flag → Country", icon: "flag" },
    { to: "/flags?mode=country_to_flag", label: "Country → Flag", icon: "globe" },
    { to: "/flags?mode=flag_to_country&survival=1", label: "Survival", icon: "heart" },
  ],
  capitals: [
    { to: "/capitals?mode=country_to_capital", label: "Country → Capital", icon: "capital" },
    { to: "/capitals?mode=capital_to_country", label: "Capital → Country", icon: "globe" },
    { to: "/capitals?mode=country_to_capital&survival=1", label: "Survival", icon: "heart" },
  ],
  recall: [
    { to: "/recall?mode=countries", label: "Name the countries", icon: "globe" },
    { to: "/recall?mode=capitals", label: "Name the capitals", icon: "capital" },
  ],
};

function VariantChips({ game, title }: { game: GameKey; title: string }) {
  const list = variants[game];
  if (!list) return null;
  return (
    <ul className="home-variants" aria-label={`${title} modes`}>
      {list.map((item) => (
        <li key={item.to}>
          <Link className="chip home-variant" to={item.to}>
            <Icon name={item.icon} size={15} /> {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The six mode cards (Quiz, Flags, Capitals, Recall, Elimination, Explorer). `withVariants` adds mode chips. */
export function ModeCards({ data, withVariants = false, headingLevel = 3 }: { data: ModeData; withVariants?: boolean; headingLevel?: 2 | 3 }) {
  const quizAnswered = data.quiz.totals.correct + data.quiz.totals.incorrect;
  const elim = data.elimination;
  const chips = (game: GameKey, title: string) => (withVariants ? <VariantChips game={game} title={title} /> : null);
  return (
    <div className={`home-modes${withVariants ? " is-large" : ""}`}>
      <ModeCard
        game="quiz"
        title="Quiz"
        headingLevel={headingLevel}
        className="home-mode is-wide"
        tagline="Multiple-choice geography questions, checked against a source."
        howTo="Answer ten questions, race the clock or survive with three lives."
        difficulty="Easy · Medium · Hard · Expert"
        to="/quiz"
        stats={[
          { label: "Games", value: data.quiz.totals.games.toLocaleString("en-US") },
          { label: "Accuracy", value: quizAnswered ? accuracy(data.quiz.totals.correct, data.quiz.totals.incorrect) : null },
          { label: "Classic best", value: data.quiz.best.classic?.toLocaleString("en-US") ?? null },
        ]}
      >
        {chips("quiz", "Quiz")}
      </ModeCard>
      <ModeCard
        game="flags"
        title="Flags"
        headingLevel={headingLevel}
        className="home-mode"
        tagline="Match flags and countries, region by region."
        howTo="Pick the right flag or country; hints help when you're stuck."
        difficulty="All places · Well-known · Your picks"
        to="/flags"
        stats={roundStats(data.stats?.flags, "Flags known")}
      >
        {chips("flags", "Flags")}
      </ModeCard>
      <ModeCard
        game="capitals"
        title="Capitals"
        headingLevel={headingLevel}
        className="home-mode"
        tagline="Name the capital – or the country behind it – from memory."
        howTo="Type your answer in English, German or French. No suggestions."
        difficulty="All places · Well-known · Your picks"
        to="/capitals"
        stats={roundStats(data.stats?.capitals, "Capitals known")}
      >
        {chips("capitals", "Capitals")}
      </ModeCard>
      <ModeCard
        game="recall"
        title="Recall"
        headingLevel={headingLevel}
        className="home-mode"
        tagline="Type every country or capital of a region from memory."
        howTo="Names fill in as you type them; see what you missed at the end."
        difficulty="Whole region · Well-known · Your picks"
        to="/recall"
        stats={roundStats(data.stats?.recall, "Places named")}
      >
        {chips("recall", "Recall")}
      </ModeCard>
      <ModeCard
        game="elimination"
        title="Elimination"
        headingLevel={headingLevel}
        className="home-mode"
        tagline="Four chains of clues. Name places that fit every clue."
        howTo="Each correct guess narrows the field until one place is left – against the clock."
        difficulty={elim && elim.length ? eliminationDifficulties(elim) : undefined}
        badge={isDemo ? "Online only" : undefined}
        to="/elimination"
        stats={eliminationStats(elim)}
      >
        {isDemo && <p className="home-mode-note">Elimination puzzles need an online account – they are not in the local demo.</p>}
      </ModeCard>
      <ModeCard
        game="explorer"
        title="Explorer"
        headingLevel={headingLevel}
        className="home-mode"
        tagline="Browse every country: flags, capitals, languages and neighbours."
        howTo="Learn first, then practise any country with one click."
        to="/explorer"
        playLabel="Explore"
        stats={data.discovered ? [{ label: "Discovered", value: data.discovered.total.toLocaleString("en-US"), hint: "Places you answered correctly" }] : undefined}
      />
    </div>
  );
}

const DAY = 86_400_000;

/** "Today", "Yesterday", "3 days ago" or a short date. */
export function playedLabel(iso: string, now = Date.now()): string {
  const then = new Date(iso);
  const start = (time: number) => {
    const date = new Date(time);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  };
  const days = Math.round((start(now) - start(then.getTime())) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export type RecentGame = { game: GameKey; title: string; at: string; to: string; detail: string };

/** Games with a real "last played" time (latest quiz session, Flags/Capitals/Recall totals), newest first. */
export function recentGames(data: Pick<ModeData, "quiz" | "stats">): RecentGame[] {
  const list: RecentGame[] = [];
  const latestQuiz = [...data.quiz.sessions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (latestQuiz) list.push({ game: "quiz", title: "Quiz", at: latestQuiz.createdAt, to: `/quiz?mode=${latestQuiz.mode}`, detail: modeNames[latestQuiz.mode] });
  const fromStats = (game: "flags" | "capitals" | "recall", title: string) => {
    const stat = data.stats?.[game];
    if (stat?.lastPlayedAt) list.push({ game, title, at: stat.lastPlayedAt, to: `/${game}`, detail: `${stat.rounds} ${stat.rounds === 1 ? "round" : "rounds"}` });
  };
  fromStats("flags", "Flags");
  fromStats("capitals", "Capitals");
  fromStats("recall", "Recall");
  return list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function RecentlyPlayed({ data }: { data: ModeData }) {
  const recent = recentGames(data);
  return (
    <section className="home-section" aria-labelledby="games-recent">
      <div className="home-section-head">
        <h2 id="games-recent" className="home-section-title">Recently played</h2>
      </div>
      {recent.length === 0 ? (
        <EmptyState icon="gamepad" title="Nothing played yet">Pick any game below – your latest games show up here.</EmptyState>
      ) : (
        <ul className="home-recent">
          {recent.map((item) => (
            <li key={item.game}>
              <Link className={`home-recent-link tone-${games[item.game].tone}`} to={item.to}>
                <IconTile name={games[item.game].icon} tone={games[item.game].tone} />
                <span className="home-recent-body">
                  <strong>{item.title}</strong>
                  <span className="muted">{item.detail} · {playedLabel(item.at)}</span>
                </span>
                <span className="home-recent-play" aria-hidden="true"><Icon name="play" size={16} /></span>
                <span className="sr-only">, play again</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ModeCardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="home-modes">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="home-skeleton-card" aria-hidden={index > 0 || undefined}>
          <Skeleton lines={4} label="Loading games…" />
        </div>
      ))}
    </div>
  );
}

export default function Games() {
  const { data, error, reload } = useLoad(loadGames);
  return (
    <div className="home-page games-page">
      <header className="ui-page-head">
        <p className="eyebrow">Play</p>
        <h1 className="heading" tabIndex={-1}>
          Choose a game
        </h1>
        <p className="muted max-w-2xl">Every mode trains a different skill. Pick a game, or jump straight into one of its modes.</p>
      </header>
      {error ? (
        <ErrorState title="Games could not be loaded" message={error} retry={reload} />
      ) : !data ? (
        <ModeCardsSkeleton />
      ) : (
        <>
          <RecentlyPlayed data={data} />
          <section className="home-section" aria-labelledby="games-all">
            <div className="home-section-head">
              <h2 id="games-all" className="home-section-title">All games</h2>
            </div>
            <ModeCards data={data} withVariants headingLevel={3} />
          </section>
        </>
      )}
    </div>
  );
}

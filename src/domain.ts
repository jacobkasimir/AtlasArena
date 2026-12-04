import countryFlagCodes from "./country-flag-codes.json";
import { levelFor, type XpDetails } from "./progression";

export const modes = ["classic", "practice", "timed", "endless"] as const;
export type Mode = typeof modes[number];
export const difficulties = ["easy", "medium", "hard", "expert"] as const;
export type Difficulty = typeof difficulties[number];
const starterAvatars = ["🌍", "🧭", "🚀", "🏔️", "✈️", "🗿", "📸", "🇦🇽", "🇦🇫", "🇺🇳", "🇧🇸"];
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryAvatarData = countryFlagCodes.map(code => ({
  code,
  emoji: String.fromCodePoint(...Array.from(code, letter => 127397 + letter.charCodeAt(0))),
  name: regionNames.of(code) ?? code
}));
const avatarLabelsByEmoji = new Map(countryAvatarData.map(option => [option.emoji, `${option.code} · ${option.name}`]));
const genericAvatarLabels = new Map([["🌍", "World"], ["🧭", "Compass"], ["🚀", "Rocket"], ["🏔️", "Mountain"], ["✈️", "Airplane"], ["🗿", "Moai"], ["📸", "Camera"]]);
export const avatars = [...new Set([...starterAvatars, ...countryAvatarData.map(option => option.emoji)])];
export const avatarLabels = avatars.map(emoji => avatarLabelsByEmoji.get(emoji) ?? genericAvatarLabels.get(emoji) ?? "Avatar");
export const countryFlagAvatarCount = countryAvatarData.length;
export function normalizeUsername(value: string) { return value.trim(); }
export function validUsername(value: string) { return /^[A-Za-z0-9 _-]{2,24}$/.test(normalizeUsername(value)); }

export const categories = [
  "countries", "flags", "capitals", "cities", "regions", "borders",
  "population", "languages", "currencies", "physical", "landmarks",
  "maps", "europe", "political", "continents"
];

export type Option = { id: string; label: string };
type BaseQuestion = {
  id: string;
  prompt: string;
  category: string;
  subcategory: string;
  difficulty: Difficulty;
};

export type PlayableQuestion = BaseQuestion & {
  type: "mc" | "tf";
  options: Option[];
};

// Reserved schema branches cannot be inserted into playable sessions.
export type FutureQuestion =
  | (BaseQuestion & { type: "text"; normalization: "casefold" })
  | (BaseQuestion & { type: "map"; dataset: string })
  | (BaseQuestion & { type: "image"; asset: string })
  | (BaseQuestion & { type: "ordering"; items: Option[] });

export type State =
  | "awaiting_answer"
  | "showing_feedback"
  | "completed"
  | "abandoned";

export type Review = {
  questionId: string;
  prompt: string;
  chosen: string;
  correctAnswer: string;
  correct: boolean;
  explanation: string;
  source: string;
  points: number;
  responseMs: number;
  subcategory: string;
};

export type Stats = {
  score: number;
  correct: number;
  incorrect: number;
  streak: number;
  bestStreak: number;
  averageMs: number;
  xp: number;
};

export type View = {
  id: string;
  version: number;
  mode: Mode;
  difficulty: Difficulty;
  status: State;
  serverNow: string;
  deadline: string | null;
  current: PlayableQuestion | null;
  feedback: Review | null;
  reviews: Review[];
  stats: Stats;
  total: number;
  answered: number;
  /** XP the server awarded for this round (quiz plus the daily bonus); 0 until the round is finished. */
  xpGained?: number;
  xpDetails?: XpDetails;
};

export type ResultView = View & {
  categories: string[] | null;
  country: string | null;
  questionCount: number | null;
  contextSaved: boolean;
  previousBest: number | null;
};

export function setsNewPersonalBest(mode: Mode, scoreValue: number, previousBest: number | null) {
  // A first run with 0 points is no "best" worth celebrating.
  return mode !== "practice" && scoreValue > 0 && (previousBest === null || scoreValue > previousBest);
}

export function challengeSetupUrl(selection: Pick<ResultView, "mode" | "difficulty" | "categories" | "country" | "questionCount">) {
  const params = new URLSearchParams({ mode: selection.mode, difficulty: selection.difficulty });
  if (selection.categories?.length) params.set("category", selection.categories[0]);
  if (selection.country) params.set("country", selection.country);
  if (selection.questionCount) params.set("count", String(selection.questionCount));
  return `/quiz?${params.toString()}`;
}

export type Summary = {
  id: string;
  mode: Mode;
  difficulty: Difficulty;
  status: State;
  score: number;
  correct: number;
  incorrect: number;
  createdAt: string;
};

export type Profile = {
  username: string;
  avatar: number;
  favorites: string[];
  xp: number;
  admin?: boolean;
};

export type Dashboard = {
  profile: Profile;
  totals: { games: number; correct: number; incorrect: number };
  best: Partial<Record<Mode, number>>;
  sessions: Summary[];
};

export type LeaderboardPeriod = "all" | "week";
export type LeaderboardPlayer = {
  rank: number | null;
  username: string;
  avatar: number;
  xp: number;
  /** XP that decides the ranking: all-time XP, or XP earned in the last 7 days. */
  points: number;
  level: number;
  games: number;
  accuracy: number | null;
  bestStreak: number;
  dailyStreak: number;
  lastPlayedAt: string | null;
  isYou: boolean;
};
export type Leaderboard = {
  period: LeaderboardPeriod;
  totalPlayers: number;
  currentRank: number | null;
  players: LeaderboardPlayer[];
  you: LeaderboardPlayer | null;
  ahead: { rank: number; username: string; gap: number } | null;
};

export type Country = {
  code: string;
  name: string;
  officialName: string;
  capital: string;
  region: string;
  currency: string;
  flag: string;
  difficulty: Difficulty;
  source: string;
};

export const rank = (d: Difficulty) => difficulties.indexOf(d);
/** Player level for a total XP amount; the curve lives in progression.ts (same as private.level_for_xp). */
export const level = (xp: number) => levelFor(xp);

export function score(
  correct: boolean,
  difficulty: Difficulty,
  newStreak: number,
  remainingMs?: number,
  questionLimitMs?: number
) {
  if (!correct) return 0;
  const multiplier = [1, 1.25, 1.5, 2][rank(difficulty)];
  const speed = questionLimitMs && remainingMs !== undefined
    ? Math.round(50 * Math.max(0, Math.min(1, remainingMs / questionLimitMs)))
    : 0;
  return Math.round(100 * multiplier)
    + speed
    + Math.min(50, 10 * Math.max(0, newStreak - 1));
}

/**
 * XP rules version 1 (20 + 10 per correct answer). Only used for demo rounds finished before the XP rules changed;
 * new rounds use quizRoundXp() from progression.ts, like the server.
 */
export const eligibleXP = (mode: Mode, correct: number, answered: number) =>
  mode === "practice" || answered === 0 ? 0 : 20 + correct * 10;

export function canTransition(from: State, to: State) {
  const allowed: Record<State, State[]> = {
    awaiting_answer: ["showing_feedback", "completed", "abandoned"],
    showing_feedback: ["awaiting_answer", "completed", "abandoned"],
    completed: [],
    abandoned: []
  };
  return allowed[from].includes(to);
}

export const expired = (deadline: number | null, now: number) =>
  deadline !== null && now >= deadline;

export function validateOption(q: PlayableQuestion, optionId: string) {
  return q.options.some(o => o.id === optionId);
}

export function eligibleDifficulty(
  actual: Difficulty,
  requested: Difficulty,
  mode: Mode,
  answered = 0
) {
  return mode === "endless"
    ? rank(actual) >= rank(requested)
      && rank(actual) <= Math.min(3, rank(requested) + Math.floor(answered / 5))
    : actual === requested;
}

export function shuffle<T>(values: T[], random = Math.random): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export type ExplorerCountry = {
  code: string;
  name: string;
  capital: string | null;
  region: string;
  currency: string | null;
  flag: string | null;
  difficulty: Difficulty;
  officialName?: string | null;
  catalogKind?: "iso_alpha2" | "non_iso";
  flagEmoji?: string | null;
  flagSvgUrl?: string | null;
  flagPngUrl?: string | null;
  population?: number | null;
  codeAlpha3?: string | null;
  borders?: string[] | null;
  areaKm2?: number | null;
  languages?: string[];
  translations?: Record<string, string>;
  currencies?: { code: string | null; name: string; symbol: string | null }[];
  neighbors?: ExplorerNeighbor[];
  memberships?: { name: string; member: boolean }[] | null;
  callingCodes?: string[];
  topLevelDomains?: string[];
  wikipediaUrl?: string | null;
  googleMapsUrl?: string | null;

  // Published questions matching the country's practice difficulty.
  practiceQuestionCount?: number;
};

export type ExplorerNeighbor = {
  alpha3: string;
  code: string | null;
  name: string | null;
};

export type FlagsDirection = "country_to_flag" | "flag_to_country";
export type FlagsPoolTier = "easy" | "all" | "manual";
export type SetupScope = "un" | "all";
/** Extra round options shared by Flags, Capitals and Recall. */
export type RoundOptions = {
  scope: SetupScope; picks: string[]; size: number | null; limit: number | null;
  /** Flags and Capitals: the whole set, untimed, ending at the first miss (ranked separately). */
  survival?: boolean;
};
/** Fields every timed or sampled Flags/Capitals round reports. */
export type RoundExtras = {
  scope?: SetupScope; timeLimitSeconds?: number | null; deadlineAt?: string | null; sampleSize?: number | null;
  ranked?: boolean; timeUp?: boolean;
  /** Survival round: ends at the first miss; places never reached are left out of `entries`. */
  survival?: boolean;
  /** XP the server awarded for this round (0 for practice samples and unfinished rounds). */
  xpGained?: number;
  xpDetails?: XpDetails;
};
export type FlagsOutcome = "pending" | "correct" | "incorrect" | "skipped";
export type FlagsEntry = {
  id: string; position: number; choicePosition?: number; name: string | null; region: string | null;
  outcome: FlagsOutcome; attempts: number; wrongChoiceIds: string[]; hintUsed: boolean;
  points: number; flagSvgUrl: string | null; flagPngUrl: string | null;
  flagDescription: string | null; correctChoiceId: string | null;
  choices?: FlagsChoice[] | null;
};
export type FlagsChoice = Pick<FlagsEntry, "id" | "flagSvgUrl" | "flagPngUrl" | "flagDescription"> & {
  choicePosition?: number;
  name?: string | null;
};
export type FlagsAnswerOption = { alpha2: string | null; name: string };
export type FlagsRegion = {
  id: string; name: string; easyCount: number; allCount: number;
  easyMissingAssets: number; allMissingAssets: number; easyTierExcluded: number;
  unsupportedDifficulty: number;
};
export type FlagsPlace = { code: string; name: string; region: string; un: boolean; easy: boolean; alpha2: string | null };
export type FlagsSetup = {
  regions: FlagsRegion[];
  summary: Partial<Omit<FlagsRegion, "id" | "name">>;
  countries: FlagsPlace[];
  activeSessions: ({ id: string; direction: FlagsDirection; region: string | null; poolTier: FlagsPoolTier; total: number; answered: number; score: number; createdAt: string; paused: boolean; selectedCount?: number } & RoundExtras)[];
  rulesVersion: number; competitiveXp: false;
};
export type FlagsSession = RoundExtras & {
  selectedCount?: number; selectedCodes?: string[];
  id: string; direction: FlagsDirection; region: string | null; poolTier: FlagsPoolTier;
  poolSignature: string; rulesVersion: number; state: "active" | "paused" | "completed" | "abandoned"; paused: boolean;
  pausedAt?: string | null; pausedTotalMs?: number;
  createdAt: string; completedAt: string | null; elapsedMs: number | null; serverNow: string;
  total: number; maxScore: number; currentPosition?: number; answered: number; score: number; correct: number; incorrect: number;
  skipped: number; hintsUsed: number; current: FlagsEntry | null; entries: FlagsEntry[];
  answerOptions?: FlagsAnswerOption[];
  finalBadge: "first_run" | "new_best" | "not_best" | "unranked" | null;
  topFive: { id: string; score: number; maxScore: number; elapsedMs: number; correct: number; incorrect: number; skipped: number; completedAt: string }[];
  choices?: FlagsChoice[] | null;
  actionResult?: { type: string; outcome: string; remainingAttempts: number };
};

export type FlagsBestBoard = {
  direction: FlagsDirection;
  region: string | null;
  poolTier: FlagsPoolTier;
  poolVersion: number;
  total: number;
  runCount: number;
  topFive: {
    score: number;
    maxScore: number;
    elapsedMs: number;
    correct: number;
    incorrect: number;
    skipped: number;
    hintsUsed: number;
    completedAt: string;
  }[];
};

export type CapitalDirection = "country_to_capital" | "capital_to_country";
export type CapitalPoolMode = "all" | "easy" | "manual";
export type CapitalCountry = {
  code: string;
  name: string;
  officialName: string | null;
  region: string | null;
  difficulty: string;
  catalogKind: "iso_alpha2" | "non_iso";
  codeAlpha2: string | null;
  codeAlpha3: string | null;
  flagSvgUrl: string | null;
  un?: boolean;
  unCapitalToCountryEligible?: boolean;
  countryToCapitalEligible: boolean;
  countryToCapitalReason: string | null;
  capitalToCountryEligible: boolean;
  capitalToCountryReason: string | null;
};
export type CapitalSetup = { countries: CapitalCountry[]; regions: string[]; activeSessions: ({ id: string; direction: CapitalDirection; poolMode: CapitalPoolMode; region: string | null; total: number; answered: number; score: number; createdAt: string; selectedCount?: number } & RoundExtras)[] };
export type CapitalBest = {
  direction: CapitalDirection; poolMode: CapitalPoolMode; region: string | null; selectedCount: number;
  total: number; score: number; maxScore: number; correct: number; elapsedMs: number; completedAt: string; runCount: number;
  scope?: SetupScope; timeLimitSeconds?: number | null;
};
export type CapitalVocabularyOption = { id: string; label: string };
export type CapitalAcceptedAnswer = { name: string; roles: string[]; primary: boolean };
export type CapitalEntry = {
  id: string; position: number; countryCode: string; countryName: string; region: string | null;
  catalogKind: "iso_alpha2" | "non_iso"; codeAlpha2: string | null; codeAlpha3: string | null;
  prompt: string; selectedCapital: string | null; acceptedAnswers: CapitalAcceptedAnswer[] | null;
  submittedAnswer: string | null; outcome: "pending" | "correct" | "incorrect" | "skipped";
  points: number; sourceLinks: { label: string; url: string }[];
};
export type CapitalSession = RoundExtras & {
  id: string; direction: CapitalDirection; poolMode: CapitalPoolMode; region: string | null;
  poolSignature: string;
  state: "active" | "completed" | "abandoned"; createdAt: string; completedAt: string | null;
  serverNow: string; elapsedMs: number | null; total: number; answered: number; score: number;
  currentPosition: number;
  correct: number; incorrect: number; skipped: number; current: CapitalEntry | null;
  entries: CapitalEntry[]; vocabulary: CapitalVocabularyOption[]; finalBadge: "first_run" | "new_best" | "not_best" | "unranked" | null;
  topFive: { score: number; elapsedMs: number; completedAt: string }[];
  selectedCodes: string[]; rulesVersion: number;
  actionResult?: { outcome: "correct" | "incorrect" | "skipped" | "ambiguous"; lang?: "en" | "de" | "fr" | null };
};

// Daily challenge, Review my mistakes and Achievements (server-only features).
export type DailyStatus = {
  day: string; available: boolean; sessionId: string | null; state: State | null; score: number | null; correct: number | null;
  rank: number | null; players: number; streak: { current: number; best: number };
  /** Quiz XP and daily bonus of today's challenge (null until finished) and the bonus it pays when finished. */
  xp?: { quiz: number | null; bonus: number | null; bonusIfCompleted: number };
  top: { rank: number; username: string; avatar: number; score: number; correct: number; isYou: boolean }[];
};
export type ReviewSummary = { open: number; byKind: Partial<Record<"quiz" | "flag" | "capital", number>>; activeId: string | null; cleared: number };
export type ReviewItem = {
  position: number; kind: "quiz" | "flag" | "capital"; prompt: string; options?: Option[]; difficulty?: Difficulty;
  alpha2?: string | null; flagSvgUrl?: string | null; country?: string;
  answered: boolean; answer: string | null; correct: boolean | null; solution: string | null; explanation: string | null; correctOption: string | null;
};
export type ReviewSession = { id: string; total: number; correct: number; answered: number; completed: boolean; createdAt: string; items: ReviewItem[] };
export type AchievementTier = "bronze" | "silver" | "gold" | "platinum";
export type AchievementCategory = "quiz" | "progress" | "daily" | "flags" | "capitals" | "recall" | "review";
export type Achievement = {
  id: string; category: AchievementCategory; tier: AchievementTier; icon: string;
  title: string; description: string; current: number; target: number; earned: boolean;
};
export type QuizCatalogRow = { topic: string; difficulty: Difficulty; kind: "mc" | "tf"; count: number };

// Category Elimination: four colour groups of clue chains; every revealed clue must fit the named place.
export type EliminationDifficulty = "easy" | "medium" | "hard";
export type EliminationColour = "green" | "orange" | "blue" | "purple";
export type EliminationPlace = { code: string; name: string };
export type EliminationPuzzle = {
  id: string; difficulty: EliminationDifficulty; number: number; pool: "un" | "all"; timeLimitSeconds: number;
  groups: number; total: number; plays: number; best: { solved: number; elapsedMs: number } | null; activeId: string | null;
};
export type EliminationStep = { label: string; remaining: number; answer: EliminationPlace | null };
export type EliminationGroup = { colour: EliminationColour; size: number; solved: number; answer: EliminationPlace | null; steps: EliminationStep[] };
export type EliminationView = {
  id: string; puzzleId: string; difficulty: EliminationDifficulty; number: number; pool: "un" | "all";
  state: "active" | "completed" | "abandoned"; endReason: "all_solved" | "time_up" | "gave_up" | null;
  timeLimitSeconds: number; deadlineAt: string; serverNow: string; elapsedMs: number;
  solved: number; total: number; guesses: number; wrong: number; groups: EliminationGroup[];
  /** True once the player has used a hint: the round still finishes but never counts as a personal best. */
  hinted: boolean;
  hintsUsed: number;
  hintsLeft: number;
  hintLimit: number;
  /** Hints already paid for (1-based group and clue step); re-opening one of these is free. */
  hints: EliminationHintKey[];
  /** XP the server awarded for this round (each puzzle pays once; hinted rounds earn none). */
  xpGained?: number;
  xpDetails?: XpDetails;
};
export type EliminationHintKey = { group: number; step: number };
/** A place that fits clue 1 of a group; `depth` is the last clue step (1-based) it still fits. */
export type EliminationCandidate = EliminationPlace & { depth: number };
/** Every place behind the counts of one group – only sent by the server once the round is over. */
export type EliminationCandidates = {
  group: number;
  colour: EliminationColour;
  answer: EliminationPlace | null;
  steps: { label: string; remaining: number; pick: EliminationPlace | null }[];
  places: EliminationCandidate[];
};
/**
 * A mid-round hint: the candidate list for the current open clue step of one group, cut to that step.
 * `steps` holds clues 1..step only, every place fits all of them (depth = step) and `answer` is always null.
 */
export type EliminationHint = EliminationCandidates & {
  step: number;
  size: number;
  /** True when this hint had already been paid for, so nothing was spent. */
  free: boolean;
  view: EliminationView;
};
export type EliminationGuess = {
  result: "advanced" | "no_match" | "unknown" | "ambiguous" | "empty" | "finished";
  place?: EliminationPlace; advanced?: EliminationColour[]; view: EliminationView;
};

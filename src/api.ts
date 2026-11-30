import { createClient } from "@supabase/supabase-js";
import { recallDemo } from "./recall-demo";
import type { RecallAnswerResult, RecallChoice, RecallSession, RecallSetup } from "./recall-domain";
import { demo } from "./demo";
import { Country, ExplorerCountry, Dashboard, Difficulty, Leaderboard, LeaderboardPeriod, Mode, Profile, ResultView, View } from "./domain";
import { CapitalDirection, CapitalPoolMode, CapitalSession, CapitalBest, CapitalSetup, FlagsBestBoard, FlagsDirection, FlagsPoolTier, FlagsSession, FlagsSetup } from "./domain";
import type { Achievement, DailyStatus, EliminationCandidates, EliminationGuess, EliminationHint, EliminationPuzzle, EliminationView, QuizCatalogRow, ReviewSession, ReviewSummary, RoundOptions } from "./domain";
import type { GameStats, PersonalBest } from "./game-setup";
import { demoGameStats, demoPersonalBests } from "./bests-demo";
import type { Discovered } from "./discovered";
import { demoDiscovered } from "./discovered-demo";
import type { AdminQuestionInfo } from "./QuestionEditor";
import { flagsDemo } from "./flags-demo";
import { capitalsDemo } from "./capitals-demo";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configurationError = Boolean(url) !== Boolean(key)
  ? "Set both Supabase environment variables, or leave both empty for local demo."
  : null;
export const isDemo = !url && !key;
export const DEMO_UNAVAILABLE = "ONLINE_ONLY";
const onlineOnly = <T,>(feature: string): Promise<T> =>
  Promise.reject(new Error(`${DEMO_UNAVAILABLE}: ${feature} needs an online account and isn't available in the local demo.`));
const defaultRound: RoundOptions = { scope: "all", picks: [], size: null, limit: null };
/**
 * The URL this page was opened with, captured before supabase-js reads (and clears) auth tokens in the hash,
 * so the sign-in screens can still tell that they were opened from an email link.
 */
export const initialAuthUrl: { pathname: string; search: string; hash: string } | null =
  typeof window === "undefined"
    ? null
    : { pathname: window.location.pathname, search: window.location.search, hash: window.location.hash };
export const supabase = url && key ? createClient(url, key) : null;

/** Which app sent an auth email: its links open the same app again. */
export type AuthApp = "phone" | "desktop";
/** "confirm": sign-up or email-change confirmation; "recovery": password reset. */
export type AuthLinkKind = "confirm" | "recovery";
export type AuthAppOption = { app?: AuthApp };

/**
 * Where a Supabase email link returns to. Built only from this page's origin (never from user input).
 * Desktop: /auth (confirm) and /auth?recovery=1. Phone: /phone/sign-in?auth=callback and /phone/sign-in?recovery=1.
 * Every URL must be in Supabase Auth → URL Configuration → Redirect URLs, otherwise the link opens the Site URL.
 */
export function authRedirectUrl(kind: AuthLinkKind, app: AuthApp = "desktop") {
  const path = app === "phone" ? "/phone/sign-in" : "/auth";
  const query = kind === "recovery" ? "?recovery=1" : app === "phone" ? "?auth=callback" : "";
  return window.location.origin + path + query;
}

async function rpc<T>(name: string, params = {}): Promise<T> {
  if (!supabase) throw new Error(configurationError ?? "Supabase is not configured.");
  await requireSession();
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Wait for Supabase auth storage to finish restoring before any protected RPC. */
async function requireSession() {
  if (!supabase) throw new Error(configurationError ?? "Supabase is not configured.");
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(`Could not restore your session: ${error.message}`);
  if (!data.session) {
    throw new Error("AUTH_REQUIRED: No guest session is active. Continue as guest to load your progress.");
  }
  return data.session;
}

export const api = {
  guest: async () => {
    if (isDemo) { localStorage.removeItem("atlas-demo-signed-out"); return demo.guest(); }
    const { data, error: restoreError } = await supabase!.auth.getSession();
    if (restoreError) throw new Error(`Could not restore your session: ${restoreError.message}`);
    if (!data.session) {
      const { data: signedIn, error } = await supabase!.auth.signInAnonymously();
      if (error) throw error;
      if (!signedIn.session) throw new Error("Guest sign-in completed without an active session. Please retry.");
    }
    await requireSession();
  },
  play: (mode: Mode, cats: string[], difficulty: Difficulty, country?: string, count = 10) =>
    isDemo ? demo.play(mode, cats, difficulty, country, count)
      : rpc<View>("arena_start_saved", {
        p_mode: mode, p_categories: cats, p_difficulty: difficulty,
        p_country: country ?? null, p_count: count
      }),
  view: (id: string) => isDemo ? demo.view(id) : rpc<View>("arena_view", { p_id: id }),
  result: (id: string) => isDemo ? demo.result(id) : rpc<ResultView>("arena_result", { p_id: id }),
  answer: (id: string, questionId: string, optionId: string) =>
    isDemo ? demo.answer(id, questionId, optionId)
      : rpc<View>("arena_answer", { p_id: id, p_question: questionId, p_option: optionId }),
  next: (id: string) =>
    isDemo ? demo.next(id) : rpc<View>("arena_next", { p_id: id }),
  abandon: (id: string) =>
    isDemo ? demo.abandon(id) : rpc<void>("arena_abandon", { p_id: id }),
  deleteRun: (id: string) =>
    isDemo ? demo.deleteRun(id) : rpc<void>("arena_delete_run", { p_id: id }),
  dashboard: (offset = 0) =>
    isDemo ? demo.dashboard(offset) : rpc<Dashboard>("arena_dashboard", { p_offset: offset }),
  leaderboard: (period: LeaderboardPeriod = "all"): Promise<Leaderboard> => isDemo
    ? demo.leaderboard(period)
    : rpc<Leaderboard>("arena_leaderboard", { p_period: period }),
  usernameConfirmed: () => rpc<boolean>("arena_username_confirmed"),
  saveProfile: async (profile: Omit<Profile, "xp" | "admin">) => {
    if (isDemo) return demo.saveProfile(profile);
    await rpc<void>("arena_profile", {
      p_username: profile.username.trim(), p_avatar: profile.avatar, p_favorites: profile.favorites
    });
    const username = profile.username.trim();
    const { error } = await supabase!.auth.updateUser({ data: { username, display_name: username, full_name: username, avatar: profile.avatar } });
    if (error) throw error;
  },
  explore: () =>
    isDemo ? demo.explore() : rpc<ExplorerCountry[]>("arena_explore"),
  flagsSetup: () => isDemo ? flagsDemo.setup() : rpc<FlagsSetup>("arena_flags_setup"),
  flagsBests: () => isDemo ? flagsDemo.bests() : rpc<FlagsBestBoard[]>("arena_flags_bests"),
  flagsStart: (direction: FlagsDirection, region: string | null, poolTier: FlagsPoolTier, requestId: string, options: RoundOptions = defaultRound) =>
    isDemo ? flagsDemo.start(direction, region, poolTier, requestId, options) : rpc<FlagsSession>("arena_flags_start", {
      p_direction: direction, p_region: region, p_pool_tier: poolTier, p_request_id: requestId, p_scope: options.scope,
      p_selected_codes: poolTier === "manual" ? options.picks : null, p_size: options.size, p_time_limit_seconds: options.limit,
      ...(options.survival ? { p_survival: true } : {}) }),
  flagsView: (id: string) => isDemo ? flagsDemo.view(id) : rpc<FlagsSession>("arena_flags_view", { p_session_id: id }),
  flagsAnswer: (id: string, entryId: string, choiceId: string | null, answer: string | null, requestId: string) =>
    isDemo ? flagsDemo.answer(id, entryId, choiceId, answer, requestId) : rpc<FlagsSession>("arena_flags_answer", {
      p_session_id: id, p_entry_id: entryId, p_choice_id: choiceId, p_answer: answer, p_request_id: requestId
    }),
  flagsHint: (id: string, entryId: string, requestId: string) => isDemo
    ? flagsDemo.hint(id, entryId, requestId) : rpc<FlagsSession>("arena_flags_hint", { p_session_id: id, p_entry_id: entryId, p_request_id: requestId }),
  flagsSkip: (id: string, entryId: string, requestId: string) => isDemo
    ? flagsDemo.skip(id, entryId, requestId) : rpc<FlagsSession>("arena_flags_skip", { p_session_id: id, p_entry_id: entryId, p_request_id: requestId }),
  flagsNext: (id: string, requestId: string) => isDemo
    ? flagsDemo.next(id, requestId) : rpc<FlagsSession>("arena_flags_next", { p_session_id: id, p_request_id: requestId }),
  flagsPause: (id: string, requestId: string) => isDemo
    ? flagsDemo.pause(id, requestId) : rpc<FlagsSession>("arena_flags_pause", { p_session_id: id, p_request_id: requestId }),
  flagsResume: (id: string, requestId: string) => isDemo
    ? flagsDemo.resume(id, requestId) : rpc<FlagsSession>("arena_flags_resume", { p_session_id: id, p_request_id: requestId }),
  flagsDelete: (id: string, requestId: string) => isDemo
    ? flagsDemo.delete(id, requestId) : rpc<{deleted:boolean}>("arena_flags_delete", { p_session_id: id, p_request_id: requestId }),
  flagsAbandon: (id: string, requestId: string) => isDemo
    ? flagsDemo.abandon(id, requestId) : rpc<FlagsSession>("arena_flags_abandon", { p_session_id: id, p_request_id: requestId }),
  flagsResults: (id: string) => isDemo ? flagsDemo.results(id) : rpc<FlagsSession>("arena_flags_results", { p_session_id: id }),
  capitalsSetup: () => isDemo ? capitalsDemo.setup() : rpc<CapitalSetup>("arena_capitals_setup"),
  capitalsStart: (direction: CapitalDirection, poolMode: CapitalPoolMode, selectedCodes: string[], region: string | null, requestId: string, options: RoundOptions = defaultRound) => isDemo
    ? capitalsDemo.start(direction, poolMode, selectedCodes, region, requestId, options)
    : rpc<CapitalSession>("arena_capitals_start", { p_direction: direction, p_pool_mode: poolMode, p_selected_codes: selectedCodes, p_region: region,
      p_request_id: requestId, p_scope: options.scope, p_size: options.size, p_time_limit_seconds: options.limit,
      ...(options.survival ? { p_survival: true } : {}) }),
  capitalsView: (id: string) => isDemo ? capitalsDemo.view(id) : rpc<CapitalSession>("arena_capitals_view", { p_session_id: id }),
  capitalsAnswer: (id: string, entryId: string, answer: string, candidateId: string | null, requestId: string) => isDemo
    ? capitalsDemo.answer(id, entryId, answer, candidateId, requestId)
    : rpc<CapitalSession>("arena_capitals_answer", { p_session_id: id, p_entry_id: entryId, p_answer: answer, p_candidate_id: candidateId, p_request_id: requestId }),
  capitalsSkip: (id: string, entryId: string, requestId: string) => isDemo
    ? capitalsDemo.skip(id, entryId, requestId)
    : rpc<CapitalSession>("arena_capitals_skip", { p_session_id: id, p_entry_id: entryId, p_request_id: requestId }),
  capitalsNext: (id: string, requestId: string) => isDemo ? capitalsDemo.next(id, requestId)
    : rpc<CapitalSession>("arena_capitals_next", { p_session_id: id, p_request_id: requestId }),
  capitalsAbandon: (id: string, requestId: string) => isDemo ? capitalsDemo.abandon(id, requestId)
    : rpc<CapitalSession>("arena_capitals_abandon", { p_session_id: id, p_request_id: requestId }),
  capitalsBests: () => isDemo ? capitalsDemo.bests() : rpc<CapitalBest[]>("arena_capitals_bests"),
  capitalsResults: (id: string) => isDemo ? capitalsDemo.results(id) : rpc<CapitalSession>("arena_capitals_results", { p_session_id: id }),
  recallSetup: () => isDemo ? recallDemo.setup() : rpc<RecallSetup>("arena_recall_setup"),
  recallStart: (choice: RecallChoice, requestId: string) => isDemo ? recallDemo.start(choice, requestId)
    : rpc<RecallSession>("arena_recall_start", { p_kind: choice.kind, p_scope: choice.scope, p_region: choice.region,
      p_size: choice.size, p_time_limit_seconds: choice.timeLimitSeconds, p_request_id: requestId,
      p_pool: choice.pool, p_selected_codes: choice.pool === "manual" ? choice.picks : null }),
  recallView: (id: string) => isDemo ? recallDemo.view(id) : rpc<RecallSession>("arena_recall_view", { p_session_id: id }),
  recallAnswer: (id: string, position: number, answer: string) => isDemo ? recallDemo.answer(id, position, answer)
    : rpc<RecallAnswerResult>("arena_recall_answer", { p_session_id: id, p_position: position, p_answer: answer }),
  recallFinish: (id: string) => isDemo ? recallDemo.finish(id) : rpc<RecallSession>("arena_recall_finish", { p_session_id: id }),
  recallAbandon: (id: string) => isDemo ? recallDemo.abandon(id) : rpc<void>("arena_recall_abandon", { p_session_id: id }),
  quizCatalog: () => isDemo ? demo.quizCatalog() : rpc<QuizCatalogRow[]>("arena_quiz_catalog"),
  dailyStatus: () => isDemo ? onlineOnly<DailyStatus>("The daily challenge") : rpc<DailyStatus>("arena_daily_status"),
  dailyStart: () => isDemo ? onlineOnly<View>("The daily challenge") : rpc<View>("arena_daily_start"),
  reviewSummary: () => isDemo ? onlineOnly<ReviewSummary>("Review my mistakes") : rpc<ReviewSummary>("arena_review_summary"),
  reviewStart: (requestId: string) => isDemo ? onlineOnly<ReviewSession>("Review my mistakes")
    : rpc<ReviewSession>("arena_review_start", { p_request_id: requestId }),
  reviewView: (id: string) => isDemo ? onlineOnly<ReviewSession>("Review my mistakes") : rpc<ReviewSession>("arena_review_view", { p_session_id: id }),
  reviewAnswer: (id: string, position: number, answer: string) => isDemo ? onlineOnly<ReviewSession>("Review my mistakes")
    : rpc<ReviewSession>("arena_review_answer", { p_session_id: id, p_position: position, p_answer: answer }),
  elimCatalog: () => isDemo ? onlineOnly<EliminationPuzzle[]>("Category Elimination") : rpc<EliminationPuzzle[]>("arena_elim_catalog"),
  elimStart: (puzzle: string, requestId: string) => isDemo ? onlineOnly<EliminationView>("Category Elimination")
    : rpc<EliminationView>("arena_elim_start", { p_puzzle: puzzle, p_request_id: requestId }),
  elimView: (id: string) => isDemo ? onlineOnly<EliminationView>("Category Elimination") : rpc<EliminationView>("arena_elim_view", { p_id: id }),
  elimGuess: (id: string, text: string) => isDemo ? onlineOnly<EliminationGuess>("Category Elimination")
    : rpc<EliminationGuess>("arena_elim_guess", { p_id: id, p_text: text }),
  /** Full candidate lists for one group (1-based); the server refuses while the round is active. */
  elimCandidates: (id: string, group: number) =>
    isDemo
      ? onlineOnly<EliminationCandidates>("Category Elimination")
      : rpc<EliminationCandidates>("arena_elim_candidates", { p_id: id, p_group: group }),
  /** Spends (or re-opens for free) a hint for the open clue of one group (1-based); online only. */
  elimHint: (id: string, group: number) =>
    isDemo
      ? onlineOnly<EliminationHint>("Category Elimination")
      : rpc<EliminationHint>("arena_elim_hint", { p_id: id, p_group: group }),
  elimGiveUp: (id: string) => isDemo ? onlineOnly<EliminationView>("Category Elimination") : rpc<EliminationView>("arena_elim_give_up", { p_id: id }),
  achievements: () => isDemo ? onlineOnly<Achievement[]>("Achievements") : rpc<Achievement[]>("arena_achievements"),
  personalBests: () => isDemo ? demoPersonalBests() : rpc<PersonalBest[]>("arena_personal_bests"),
  gameStats: () => isDemo ? demoGameStats() : rpc<GameStats>("arena_game_stats"),
  discovered: (): Promise<Discovered> => isDemo ? demoDiscovered() : rpc<Discovered>("arena_discovered"),
  exportData: () =>
    isDemo ? demo.exportData() : rpc<unknown>("arena_export"),
  deleteAccount: async () => {
    if (isDemo) { await demo.deleteAccount(); localStorage.setItem("atlas-demo-signed-out", "yes"); return; }
    const { error } = await supabase!.functions.invoke("delete-account", { method: "DELETE" });
    if (error) throw error;
    await supabase!.auth.signOut({ scope: "local" });
  },
  signOut: async () => {
    if (isDemo) { localStorage.setItem("atlas-demo-signed-out", "yes"); return demo.signOut(); }
    const { error } = await supabase!.auth.signOut({ scope: "local" });
    if (error) throw error;
  },
  signIn: async (email: string, password: string) => {
    if (!supabase) throw new Error("Accounts require Supabase configuration.");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  },
  signUp: async (email: string, password: string, username: string, options: AuthAppOption = {}) => {
    if (!supabase) throw new Error("Accounts require Supabase configuration.");
    const requestedUsername = username.trim();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: authRedirectUrl("confirm", options.app),
        data: { requested_username: requestedUsername, display_name: requestedUsername, full_name: requestedUsername },
      },
    });
    if (error) throw error;
    return { needsConfirmation: !data.session };
  },
  currentUser: async () => {
    if (isDemo) return { id: "demo", isAnonymous: true, email: null as string | null };
    await requireSession();
    const { data, error } = await supabase!.auth.getUser();
    if (error) throw error;
    return { id: data.user.id, isAnonymous: Boolean(data.user.is_anonymous), email: data.user.email ?? null, requestedUsername: String(data.user.user_metadata?.requested_username ?? "") };
  },
  claimUsername: async (username: string) => {
    const existing = await api.dashboard();
    return api.saveProfile({ username: username.trim(), avatar: existing.profile.avatar, favorites: existing.profile.favorites });
  },
  link: async (email: string, password: string, options: AuthAppOption = {}) => {
    if (!supabase) throw new Error("Accounts require Supabase configuration.");
    await requireSession();
    if (!(await api.currentUser()).isAnonymous) throw new Error("This session already belongs to a permanent account.");
    // Desktop keeps the original call (the confirmation opens the Site URL); the phone app asks for its own page.
    const { error } =
      options.app === "phone"
        ? await supabase.auth.updateUser({ email, password }, { emailRedirectTo: authRedirectUrl("confirm", "phone") })
        : await supabase.auth.updateUser({ email, password });
    if (error) throw error;
  },
  resetPassword: async (email: string, options: AuthAppOption = {}) => {
    if (!supabase) throw new Error("Accounts require Supabase configuration.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl("recovery", options.app),
    });
    if (error) throw error;
  },
  changePassword: async (password: string) => {
    if (!supabase) throw new Error("Accounts require Supabase configuration.");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  },
  adminList: (filters: {
    search: string; offset: number; category: string; topic: string;
    difficulty: string; reviewStatus: string; sourceVerified: boolean | null;
    type: string; countryCode: string; referenceYear: number | null;
    published: boolean | null
  }) =>
    rpc<{
      items: Record<string, unknown>[];
      total: number;
      topics: string[];
      categories: string[];
      difficulties: string[];
    }>("arena_admin_list_filtered", {
      p_search: filters.search,
      p_offset: filters.offset,
      p_category: filters.category || null,
      p_subcategory: filters.topic || null,
      p_difficulty: filters.difficulty || null,
      p_review_status: filters.reviewStatus || null,
      p_source_verified: filters.sourceVerified,
      p_type: filters.type || null,
      p_country_code: filters.countryCode || null,
      p_reference_year: filters.referenceYear,
      p_published: filters.published
    }),
  adminCountries: () =>
    rpc<{ items: { code: string; name: string }[] }>("arena_admin_countries"),
  adminImport: (
    records: unknown[], dryRun: boolean, policy: "reject" | "version", publish: boolean
  ) => rpc<{ ok: boolean; errors: { row: number; message: string }[]; count: number }>(
    "arena_admin_import",
    { p_records: records, p_dry_run: dryRun, p_policy: policy, p_publish: publish }
  ),
  adminQuestion: (questionId: string) => isDemo
    ? Promise.reject(new Error("Editing questions is not available in the demo."))
    : rpc<AdminQuestionInfo>("arena_admin_question", { p_question_id: questionId }),
  adminReviewNext: (offset: number) =>
    rpc<{ remaining: number; offset: number; item: (AdminQuestionInfo["record"] & { questionId: string; countryName: string | null }) | null }>(
      "arena_admin_review_next", { p_offset: offset }),
  adminReviewApprove: (stableId: string, version: number, confirmChecked: boolean) =>
    rpc<unknown>("arena_admin_review_approve", { p_stable_id: stableId, p_version: version, p_confirm_checked: confirmChecked }),
  unpublish: (stableId: string) =>
    rpc<void>("arena_admin_unpublish", { p_stable_id: stableId })
};

// Atlas Quiz: setup (mode cards, difficulty, topic, resume), the game inside GameShell and the results screen.
// The server decides correctness, score, streak, XP and the timed deadline; this file only displays them.
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { GuestSessionRecovery } from "./Auth";
import { ConfirmDialog } from "./ConfirmDialog";
import { EditQuestionButton } from "./QuestionEditor";
import { track } from "./analytics";
import { api, isDemo } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import {
  Difficulty,
  Mode,
  PlayableQuestion,
  Review,
  View,
  categories,
  challengeSetupUrl,
  difficulties,
  rank,
  modes,
  setsNewPersonalBest,
} from "./domain";
import { IconTile } from "./icons";
import { autoContinueMs, haptic, isIOS, loadSetup, oneOf, saveSetup, useLeaveGuard, usePrefs } from "./prefs";
import { cue } from "./sound";
import { hasModifier, isContinueKey, isTypingTarget, modalOpen, numberKeyIndex } from "./keys";
import {
  accuracy,
  averageSeconds,
  difficultyLabel,
  modeCardTitles,
  modeDescriptions,
  modeFacts,
  modeIcons,
  modeNames,
} from "./quiz-meta";
import { AutoContinueBar, Chips, ModePage, ResumeList, SetupForm, SideCard, StartBar, Step } from "./setup-ui";
import { AnswerCard, FeedbackBanner, GameShell, ResultsScreen, ReviewList, type AnswerState, type ReviewItem } from "./ui";
import "./styles/quiz.css";

/** Length of a timed round on the server (arena_start sets the deadline 60 s after the start). */
const TIMED_ROUND_MS = 60_000;
const ENDLESS_LIVES = 3;

/** True for signed-in admins; the server checks again on every admin call. */
function useIsAdmin() {
  const context = useOutletContext<{ isAdmin?: boolean } | undefined>();
  return Boolean(context?.isAdmin);
}

function accuracyLine(correct: number, incorrect: number) {
  const total = correct + incorrect;
  if (incorrect === 0 && correct > 0) return "Flawless!";
  const share = total ? correct / total : 0;
  return share >= 0.8 ? "Great run!" : share >= 0.5 ? "Solid run." : total ? "Keep practising." : "Run complete.";
}

export function friendlyQuizError(message: string) {
  if (/not enough|insufficient|empty|no eligible|pool/i.test(message))
    return "There aren't enough questions for that combination yet. Try another difficulty or topic.";
  return message;
}

/* ------------------------------------------------------------------------------------------------ */
/* Setup                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

function ModeChoice({
  value,
  onChange,
  best,
}: {
  value: Mode;
  onChange: (mode: Mode) => void;
  best: Partial<Record<Mode, number>> | undefined;
}) {
  return (
    <div className="quiz-mode-grid tone-quiz">
      {modes.map((m) => {
        const checked = value === m;
        const bestScore = m !== "practice" ? best?.[m] : undefined;
        return (
          <label key={m} className="quiz-mode-card" data-checked={checked || undefined}>
            <input
              className="quiz-mode-input"
              type="radio"
              name="mode"
              value={m}
              checked={checked}
              onChange={() => onChange(m)}
            />
            <span className="quiz-mode-top">
              <IconTile name={modeIcons[m]} tone="quiz" />
              {checked && <span className="quiz-mode-selected">Selected</span>}
            </span>
            <span className="quiz-mode-title">{modeCardTitles[m]}</span>
            <span className="quiz-mode-text">{modeDescriptions[m]}</span>
            <span className="quiz-mode-facts">
              {modeFacts[m].map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            </span>
            <span className="quiz-mode-best">
              {m === "practice" ? "Practice rounds never set a best" : `Best: ${bestScore != null ? bestScore.toLocaleString("en-US") : "—"}`}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function QuizSetup() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const saved = useMemo(() => loadSetup("quiz"), []);
  const [mode, setMode] = useState<Mode>(oneOf(params.get("mode") ?? saved.mode, modes, "classic"));
  const [difficulty, setDifficulty] = useState<Difficulty>(
    oneOf(params.get("difficulty") ?? saved.difficulty, difficulties, "easy"),
  );
  const [category, setCategory] = useState<string>(
    oneOf(params.get("category") ?? saved.category, ["all", ...categories], "all"),
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { data, error: loadError, reload } = useLoad(() => api.dashboard());
  const catalog = useLoad(() => api.quizCatalog().catch(() => null));
  const country = params.get("country") ?? undefined;
  const countParam = Number(params.get("count"));
  const questionCount =
    Number.isInteger(countParam) && countParam >= 1 && countParam <= 10
      ? countParam
      : country && mode === "practice"
        ? 4
        : 10;

  useEffect(() => {
    const target = location.hash ? document.querySelector(location.hash) : null;
    target?.scrollIntoView({ block: "center" });
  }, []);

  async function start(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    saveSetup("quiz", { mode, difficulty, category });
    try {
      const s = await api.play(mode, category === "all" ? [] : [category], difficulty, country, questionCount);
      track("game_started", { mode, category, difficulty });
      navigate("/play/" + s.id);
    } catch (e) {
      setError(friendlyQuizError((e as Error).message));
    } finally {
      setPending(false);
    }
  }

  const unfinished =
    data?.sessions.filter((s) => s.status === "awaiting_answer" || s.status === "showing_feedback") ?? [];
  // Published question counts per topic, difficulty and type (null until loaded or when unavailable).
  // Same filter as arena_start: endless draws from the chosen tier and above, classic only from multiple choice.
  const rows = Array.isArray(catalog.data) ? catalog.data : null;
  const needed = mode === "classic" ? 10 : mode === "practice" ? questionCount : 1;
  const available = (topic: string, level: Difficulty) =>
    rows
      ? rows
          .filter(
            (row) =>
              (topic === "all" || row.topic === topic) &&
              (mode === "endless" ? rank(row.difficulty) >= rank(level) : row.difficulty === level) &&
              (mode !== "classic" || row.kind === "mc"),
          )
          .reduce((sum, row) => sum + row.count, 0)
      : null;
  const enough = (topic: string, level: Difficulty) => {
    const count = available(topic, level);
    return count === null || count >= needed;
  };
  const roundSize =
    mode === "timed"
      ? { count: 60, unit: "seconds" }
      : mode === "endless"
        ? { count: ENDLESS_LIVES, unit: "lives" }
        : { count: questionCount, unit: "questions" };
  const side = (
    <>
      <SideCard title="Unfinished games">
        <ResumeList
          empty="None – a game you leave is kept here until you finish it."
          items={unfinished.map((s) => ({
            id: s.id,
            title: modeNames[s.mode],
            detail: `${difficultyLabel(s.difficulty)} · ${s.correct + s.incorrect} answered · ${s.score} pts`,
            to: "/play/" + s.id,
            done: s.correct + s.incorrect,
            total: s.mode === "classic" || s.mode === "practice" ? 10 : s.correct + s.incorrect,
          }))}
        />
      </SideCard>
      {data && (
        <SideCard title="Your quiz record">
          <ul className="side-list">
            <li>
              <span className="muted">Games finished</span>
              <strong className="num">{data.totals.games}</strong>
            </li>
            <li>
              <span className="muted">Accuracy</span>
              <strong className="num">{accuracy(data.totals.correct, data.totals.incorrect)}</strong>
            </li>
            {modes
              .filter((m) => m !== "practice")
              .map((m) => (
                <li key={m}>
                  <span className="muted">{modeNames[m]} best</span>
                  <strong className="num">{data.best[m]?.toLocaleString("en-US") ?? "—"}</strong>
                </li>
              ))}
          </ul>
        </SideCard>
      )}
    </>
  );

  return (
    <ModePage
      eyebrow="Atlas Quiz"
      title="Ready for a round?"
      intro="Pick a mode, a difficulty and a topic. Your last setup is remembered on this device."
      side={side}
    >
      <SetupForm onSubmit={start}>
        <ErrorBox message={loadError} retry={reload} />
        {loadError.includes("AUTH_REQUIRED") && <GuestSessionRecovery retry={reload} />}
        <Step n={1} title="Choose a mode">
          <ModeChoice value={mode} onChange={setMode} best={data?.best} />
        </Step>
        <Step
          n={2}
          title={mode === "endless" ? "Starting difficulty" : "Difficulty"}
          hint={mode === "endless" ? "Endless unlocks the next tier after every five correct answers." : undefined}
        >
          <div id="difficulty-picker">
            <Chips
              label="Difficulty"
              value={difficulty}
              onChange={setDifficulty}
              options={difficulties.map((d) => ({
                value: d,
                label: difficultyLabel(d),
                count: available(category, d) ?? undefined,
                disabled: !enough(category, d) && d !== difficulty,
              }))}
            />
          </div>
        </Step>
        <Step
          n={3}
          title="Topic"
          hint={
            rows && !country
              ? `Numbers show the published questions for this mode and difficulty${needed > 1 ? ` – a round needs ${needed}` : ""}.`
              : undefined
          }
        >
          <Chips
            label="Topic"
            value={category}
            onChange={setCategory}
            options={[
              { value: "all", label: "Everything", count: available("all", difficulty) ?? undefined },
              ...categories
                .filter((c) => !rows || c === category || rows.some((row) => row.topic === c))
                .map((c) => ({
                  value: c,
                  label: difficultyLabel(c),
                  count: available(c, difficulty) ?? undefined,
                  disabled: !enough(c, difficulty) && c !== category,
                })),
            ]}
          />
        </Step>
        {country && (
          <p className="muted text-sm">
            Practising one country: <strong className="text-paper">{country}</strong>.{" "}
            <Link className="text-mint underline" to="/quiz">
              Practise everything instead
            </Link>
          </p>
        )}
        <StartBar
          count={roundSize.count}
          unit={roundSize.unit}
          busy={pending}
          disabled={!!loadError || (!country && !enough(category, difficulty))}
          label="Start game"
          summary={`${modeNames[mode]} · ${difficultyLabel(difficulty)} · ${category === "all" ? "all topics" : category}`}
        />
        {!country && !enough(category, difficulty) && (
          <p className="muted" role="status">
            Not enough questions for this combination yet – pick another difficulty or topic.
          </p>
        )}
        <ErrorBox message={error} />
      </SetupForm>
    </ModePage>
  );
}

/* ------------------------------------------------------------------------------------------------ */
/* Game                                                                                             */
/* ------------------------------------------------------------------------------------------------ */

function answerState(view: View, label: string): AnswerState {
  if (view.status !== "showing_feedback" || !view.feedback) return "idle";
  if (label === view.feedback.correctAnswer) return view.feedback.correct ? "correct" : "missed";
  if (label === view.feedback.chosen && !view.feedback.correct) return "wrong";
  return "idle";
}

/**
 * Milliseconds left in a timed run, from the server deadline and the server clock offset.
 * While feedback is open the server pauses the clock (arena_next moves the deadline forward by the time spent on
 * feedback), so the bar freezes at the value the server had when it accepted the answer.
 */
export function timedRemaining(view: Pick<View, "deadline" | "status" | "serverNow">, now: number, offset: number) {
  if (!view.deadline) return null;
  const deadline = Date.parse(view.deadline);
  if (view.status === "showing_feedback") return Math.max(0, deadline - Date.parse(view.serverNow));
  return Math.max(0, deadline - now - offset);
}

export function Game() {
  const { id = "" } = useParams();
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const [view, setView] = useState<View>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [dialog, setDialog] = useState<"leave" | "delete" | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const pendingRef = useRef(false);
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  const finalizedEvent = useRef(false);
  const prefs = usePrefs();
  const lastFeedbackKey = useRef("");
  // The last answer finishes the run on the server; keep its feedback on screen until the player finishes the round.
  const [finalHold, setFinalHold] = useState<{ current: PlayableQuestion; feedback: Review } | null>(null);
  useLeaveGuard(Boolean(view && view.status !== "completed" && view.status !== "abandoned"));

  function accept(v: View) {
    offset.current = Date.parse(v.serverNow) - Date.now();
    setView((old) => (!old || old.id !== v.id || v.version >= old.version ? v : old));
  }
  async function refresh() {
    try {
      accept(await api.view(id));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    setView(undefined);
    finalizedEvent.current = false;
    void refresh();
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);

  // While the final answer is held on screen, show the finished run as if it were still giving feedback.
  const shown: View | undefined =
    view && finalHold && view.status === "completed"
      ? { ...view, status: "showing_feedback", current: finalHold.current, feedback: finalHold.feedback }
      : view;
  const finalAnswer = Boolean(finalHold && view?.status === "completed");
  const remaining = shown ? timedRemaining(shown, now, offset.current) : null;
  const timeUp = remaining === 0 && shown?.status === "awaiting_answer";

  // The server completes an expired timed run on its next call: ask until it says so.
  useEffect(() => {
    if (view?.deadline && timeUp && view.status !== "completed" && view.status !== "abandoned") {
      void refresh();
      const retry = setInterval(() => void refresh(), 2000);
      return () => clearInterval(retry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, view?.status, id]);

  useEffect(() => {
    if (view?.status === "completed") {
      if (!finalizedEvent.current) {
        finalizedEvent.current = true;
        track("game_completed", {
          mode: view.mode,
          correct: view.stats.correct,
          incorrect: view.stats.incorrect,
          responseDurationMs: Math.round(view.stats.averageMs * view.answered),
        });
      }
      if (!finalHold) navigate("/results/" + view.id, { replace: true });
    }
  }, [view, navigate, finalHold]);

  function finishRound() {
    if (view) navigate("/results/" + view.id, { replace: true });
  }

  async function action(kind: "answer" | "next", option?: string) {
    if (!view || pendingRef.current) return;
    if (kind === "answer" && isIOS) haptic("tap");
    pendingRef.current = true;
    setPending(true);
    setError("");
    try {
      const before = view.current;
      const next = kind === "answer" ? await api.answer(id, view.current!.id, option!) : await api.next(id);
      if (kind === "answer" && next.status === "completed" && before) {
        const review =
          next.reviews.find((item) => item.questionId === before.id) ?? next.feedback ?? next.reviews.at(-1);
        if (review) setFinalHold({ current: before, feedback: review });
      }
      accept(next);
    } catch (e) {
      setError((e as Error).message + " If the connection failed, reload state before retrying.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  async function deleteCurrentRun() {
    setDeletePending(true);
    setError("");
    try {
      await api.deleteRun(id);
      navigate("/home", { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setDialog(null);
    } finally {
      setDeletePending(false);
    }
  }

  function continueOn() {
    if (finalAnswer) finishRound();
    else void action("next");
  }

  const feedbackKey = shown?.status === "showing_feedback" && shown.feedback ? `${shown.id}:${shown.answered}` : "";
  useEffect(() => {
    if (!feedbackKey || feedbackKey === lastFeedbackKey.current || !shown?.feedback) return;
    lastFeedbackKey.current = feedbackKey;
    cue(shown.feedback.correct ? "correct" : "wrong");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedbackKey]);
  const autoContinue = Boolean(feedbackKey && prefs.autoContinue && shown?.feedback?.correct);
  useEffect(() => {
    if (!autoContinue) return;
    const timer = window.setTimeout(() => continueOn(), autoContinueMs(prefs.autoContinueSpeed));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoContinue, feedbackKey]);

  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || modalOpen() || isTypingTarget(e.target) || hasModifier(e)) return;
      const target = e.target as HTMLElement;
      if (shown?.status === "showing_feedback" && isContinueKey(e, prefs.continueKeys)) {
        // Enter/Space on another control (link, admin edit, exit) keeps its own meaning.
        if (target.closest("a,button:not(.game-next-button),summary")) return;
        e.preventDefault();
        if (!pending && !e.repeat) continueOn();
        return;
      }
      if (!prefs.numberKeys || e.repeat || shown?.status !== "awaiting_answer" || timeUp) return;
      const option = shown.current?.options[numberKeyIndex(e, shown.current.options.length)];
      if (option) {
        e.preventDefault();
        void action("answer", option.id);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  // A new question: put keyboard focus on its prompt, so Tab reaches the answers next.
  const currentQuestionId = shown?.status === "awaiting_answer" ? shown.current?.id : undefined;
  useEffect(() => {
    if (!currentQuestionId) return;
    const active = document.activeElement;
    if (!active || active === document.body || !active.closest("button:not(:disabled),a,input,select,textarea"))
      promptRef.current?.focus({ preventScroll: true });
  }, [currentQuestionId]);

  if (!shown) return error ? <ErrorBox message={error} retry={refresh} /> : <Loading />;
  if (shown.status === "abandoned")
    return (
      <section className="card">
        <h1 tabIndex={-1} className="heading">
          This run was abandoned.
        </h1>
        <Link className="primary mt-5" to="/quiz">
          Choose a new challenge
        </Link>
      </section>
    );

  // "answered" already counts the current question while its feedback is on screen.
  const currentNumber = shown.status === "showing_feedback" ? Math.max(1, shown.answered) : shown.answered + 1;
  const questionNumber = Math.min(currentNumber, shown.total);
  const remainingLives = Math.max(0, ENDLESS_LIVES - shown.stats.incorrect);
  const feedback = shown.status === "showing_feedback" ? shown.feedback : null;
  const level = shown.current?.difficulty ?? shown.difficulty;
  const nextLabel = pending ? "Loading…" : finalAnswer ? "Finish round · See results →" : "Next question →";

  return (
    <>
      <GameShell
        game="quiz"
        className="quiz-game"
        mode={modeNames[shown.mode]}
        difficulty={difficultyLabel(level)}
        titleLevel={2}
        progress={
          shown.mode === "endless"
            ? undefined
            : { done: shown.answered, total: shown.total, label: "Question progress" }
        }
        lives={shown.mode === "endless" ? { left: remainingLives, max: ENDLESS_LIVES } : undefined}
        score={shown.stats.score.toLocaleString("en-US")}
        streak={shown.stats.streak}
        timer={
          remaining !== null
            ? {
                msLeft: remaining,
                totalMs: TIMED_ROUND_MS,
                label: feedback ? "Paused while you review" : "Time left",
                feedback: !feedback,
              }
            : undefined
        }
        actions={isAdmin && shown.current ? <EditQuestionButton key={shown.current.id} questionId={shown.current.id} /> : undefined}
        onExit={finalAnswer ? undefined : () => setDialog("leave")}
        exitLabel="Leave run"
      >
        {shown.current && (
          <section
            key={shown.current.id}
            className="quiz-stage map-grid"
            data-outcome={feedback ? (feedback.correct ? "correct" : "incorrect") : undefined}
          >
            <p className="quiz-stage-meta">
              {shown.mode === "endless" ? (
                <span className="num">Question {currentNumber}</span>
              ) : (
                <span className="num">
                  Question {questionNumber} of {shown.total}
                </span>
              )}
              {level === "expert" && <span className="quiz-expert-tag">Expert</span>}
            </p>
            <h1 ref={promptRef} tabIndex={-1} className="game-prompt quiz-prompt">
              {shown.current.prompt}
            </h1>
            <div className="quiz-answers">
              {shown.current.options.map((o, i) => (
                <AnswerCard
                  key={o.id}
                  index={i}
                  label={o.label}
                  keycap={prefs.numberKeys && i < 9 ? String(i + 1) : null}
                  state={answerState(shown, o.label)}
                  chosen={feedback ? o.label === feedback.chosen : false}
                  disabled={pending || shown.status !== "awaiting_answer" || timeUp}
                  onSelect={() => void action("answer", o.id)}
                />
              ))}
            </div>
            {!feedback && prefs.keyboardHints && prefs.numberKeys && (
              <p className="keyboard-hint muted text-sm">
                <span className="keycap">1</span>–<span className="keycap">{Math.min(9, shown.current.options.length)}</span>{" "}
                to answer
              </p>
            )}
            {feedback && (
              <FeedbackBanner
                className="quiz-feedback"
                outcome={feedback.correct ? "correct" : "incorrect"}
                points={feedback.points}
                correctAnswer={feedback.correctAnswer}
                yourAnswer={feedback.chosen}
                action={
                  <>
                    <button
                      type="button"
                      autoFocus
                      className="primary btn-lg game-next-button"
                      disabled={pending}
                      onClick={() => continueOn()}
                    >
                      {nextLabel}
                    </button>
                    {autoContinue && !pending && (
                      <AutoContinueBar ms={autoContinueMs(prefs.autoContinueSpeed)} onSkip={() => continueOn()} />
                    )}
                    {prefs.keyboardHints && (
                      <p className="game-keyboard-hint muted text-sm">
                        Press <kbd>Enter</kbd>
                        {prefs.continueKeys === "enter-space" && (
                          <>
                            {" "}
                            or <kbd>Space</kbd>
                          </>
                        )}{" "}
                        {finalAnswer ? "to finish the round" : "for the next question"}
                      </p>
                    )}
                  </>
                }
              >
                <p>{feedback.explanation}</p>
                <a className="quiz-source" href={feedback.source} target="_blank" rel="noopener noreferrer">
                  Source reference <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </FeedbackBanner>
            )}
          </section>
        )}
        <ErrorBox message={error} retry={refresh} />
        {timeUp && (
          <p className="quiz-notice" role="status">
            Time is up. Confirming the final result…
          </p>
        )}
        <p className="quiz-best-streak muted text-sm">
          Best streak this run: <strong className="num">{shown.stats.bestStreak}</strong>
        </p>
      </GameShell>
      {dialog === "leave" && (
        <ConfirmDialog
          id="leave-run"
          title="Leave this run?"
          confirmLabel="Save and leave"
          cancelLabel="Continue playing"
          onCancel={() => setDialog(null)}
          onConfirm={() => navigate("/home")}
        >
          Your progress is saved – resume it from Home or the quiz setup.
          {shown.deadline && " This timed challenge keeps running while you are away."}{" "}
          <button type="button" className="text-button quiz-delete-run" onClick={() => setDialog("delete")}>
            Delete this run instead
          </button>
        </ConfirmDialog>
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          id="delete-run"
          title="Delete this run?"
          confirmLabel={deletePending ? "Deleting…" : "Delete run"}
          cancelLabel="Keep it"
          busy={deletePending}
          onCancel={() => setDialog(null)}
          onConfirm={() => void deleteCurrentRun()}
        >
          The run and its progress are removed. This can't be undone.
        </ConfirmDialog>
      )}
    </>
  );
}

/* ------------------------------------------------------------------------------------------------ */
/* Results                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

/** Review rows for the results screen: every accepted answer, as the server reported it. */
export function quizReviewItems(reviews: Review[], isAdmin: boolean): ReviewItem[] {
  return reviews.map((review, index) => ({
    id: `${review.questionId}:${index}`,
    prompt: (
      <>
        <span className="quiz-review-number num" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>{" "}
        {review.prompt}
      </>
    ),
    outcome: review.correct ? "correct" : "incorrect",
    yourAnswer: review.chosen,
    correctAnswer: review.correctAnswer,
    detail: (
      <>
        <p>{review.explanation}</p>
        <p className="quiz-review-meta">
          <span className="num">+{review.points} points</span>
          <span aria-hidden="true"> · </span>
          <span className="num">{(review.responseMs / 1000).toFixed(1)}s</span>
          <span aria-hidden="true"> · </span>
          <a className="quiz-source" href={review.source} target="_blank" rel="noopener noreferrer">
            Source reference<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
        {isAdmin && <EditQuestionButton questionId={review.questionId} className="mt-3" />}
      </>
    ),
  }));
}

export function Results() {
  const { id = "" } = useParams();
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const { data: v, error, reload } = useLoad(() => api.result(id), id);
  // Total XP after the round (server) for the level bar; the results still show without it.
  const profile = useLoad(() => api.dashboard().then((d) => d.profile.xp).catch(() => null), id);
  const [replayPending, setReplayPending] = useState(false);
  const [replayError, setReplayError] = useState("");
  if (!v) return error ? <ErrorBox message={error} retry={reload} /> : <Loading />;
  if (v.status !== "completed")
    return (
      <section className="card">
        <h1 tabIndex={-1} className="heading">
          This run has not completed.
        </h1>
        <Link className="primary mt-4" to={"/play/" + id}>
          Resume run
        </Link>
      </section>
    );
  const result = v;
  const ranked = result.mode !== "practice";
  const newBest = setsNewPersonalBest(result.mode, result.stats.score, result.previousBest);
  const setupUrl = challengeSetupUrl(result);
  const total = result.stats.correct + result.stats.incorrect;
  const xpTotal = typeof profile.data === "number" ? profile.data : null;
  async function playAgain() {
    if (!result.contextSaved) {
      navigate(setupUrl);
      return;
    }
    setReplayPending(true);
    setReplayError("");
    try {
      const next = await api.play(
        result.mode,
        result.categories ?? [],
        result.difficulty,
        result.country ?? undefined,
        result.questionCount ?? 10,
      );
      navigate(`/play/${next.id}`);
    } catch (e) {
      setReplayError(friendlyQuizError((e as Error).message));
    } finally {
      setReplayPending(false);
    }
  }
  const topics = result.contextSaved
    ? result.categories?.length
      ? result.categories.join(", ")
      : "All topics"
    : "Original filters unavailable";

  return (
    <div className="quiz-results">
      <ResultsScreen
        game="quiz"
        title={`${modeNames[result.mode]} results`}
        headline={accuracyLine(result.stats.correct, result.stats.incorrect)}
        score={result.stats.score}
        correct={result.stats.correct}
        incorrect={result.stats.incorrect}
        total={total}
        ranked={ranked}
        newBest={newBest}
        previousBest={result.previousBest}
        xpGained={result.xpGained ?? result.stats.xp}
        xpTotal={xpTotal}
        extra={[
          { label: "Average response", value: averageSeconds(result.stats.averageMs, result.answered), icon: "timer" },
          { label: "Best streak", value: result.stats.bestStreak, icon: "flame", tone: "daily" },
        ]}
        onPlayAgain={() => void playAgain()}
        playAgainBusy={replayPending}
        reviewMistakesTo={isDemo ? undefined : "/review"}
        secondary={
          <>
            <Link className="secondary" to={`${setupUrl}#difficulty-picker`}>
              Change difficulty
            </Link>
            <Link className="secondary" to="/games">
              Other games
            </Link>
          </>
        }
        review={
          result.reviews.length ? (
            <ReviewList items={quizReviewItems(result.reviews, isAdmin)} />
          ) : (
            <section className="quiz-review-empty">
              <h2>Your answer review</h2>
              <p className="muted">No answers were accepted in this run.</p>
            </section>
          )
        }
      >
        <p className="quiz-selection">
          <span className="quiz-selection-label">Your selection</span>
          <strong>
            {modeNames[result.mode]} · {difficultyLabel(result.difficulty)}
          </strong>
          <span>
            {topics}
            {result.country ? ` · ${result.country}` : ""}
          </span>
        </p>
        {result.stats.xp === 0 && result.mode === "practice" && (
          <p className="muted text-sm">Practice games don't earn XP.</p>
        )}
        {!result.contextSaved && (
          <p className="quiz-notice" role="status">
            This run predates saved filter settings. Choose its category and country again in the setup screen before
            starting.
          </p>
        )}
        <ErrorBox message={replayError} />
      </ResultsScreen>
    </div>
  );
}

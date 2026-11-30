// Atlas Capitals: setup (shared GameSetup), the typed-answer play screen inside GameShell and the results screen.
// Players type from memory: no autocomplete, no suggestions (the server matches EN/DE/FR names).
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, isDemo } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import { CALM_ROUND_MS, autoContinueMs, haptic, isIOS, useLeaveGuard, usePrefs } from "./prefs";
import { cue } from "./sound";
import { AutoContinueBar, ContinueHint } from "./setup-ui";
import { ConfirmDialog } from "./ConfirmDialog";
import { XpEarned, roundNoXpReason } from "./XpEarned";
import { isContinueKey, useGameKeys } from "./keys";
import { Icon, IconTile } from "./icons";
import { CapitalDirection, CapitalSession, CapitalSetup } from "./domain";
import {
  acceptedNames, capitalPercentage, confirmedStreak, nextStepLabel, previousBestScore, reviewOutcome, survivalMissed,
} from "./capitals-domain";
import {
  GameChoice, GameSetup, PersonalBest, RoundTags, SetupPlace, badgeText, describeSetup, endedOnTime, initialChoice,
  regionLabel, roundOptions, setupUrl, useTimeLeft,
} from "./game-setup";
import { FeedbackBanner, GameShell, ResultsScreen, ReviewList, type ReviewItem } from "./ui";
import "./styles/geo.css";

const requestId = () => crypto.randomUUID();
const directions: { id: CapitalDirection; title: string; description: string }[] = [
  { id: "country_to_capital", title: "Country → Capital", description: "See a country. Name one of its capitals." },
  { id: "capital_to_country", title: "Capital → Country", description: "See a capital. Identify its country." },
];
const choiceOf = (s: CapitalSession): GameChoice => ({
  mode: s.direction, scope: s.scope ?? "all", region: s.region, pool: s.poolMode, picks: s.poolMode === "manual" ? s.selectedCodes : [],
  size: s.sampleSize ?? null, limit: s.timeLimitSeconds ?? null, ...(s.survival ? { survival: true } : {}),
});

function Setup() {
  const { data, error, reload } = useLoad<CapitalSetup>(() => api.capitalsSetup());
  const bests = useLoad<PersonalBest[]>(() => api.personalBests());
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = useMemo(() => initialChoice("capitals", params, directions.map((item) => item.id)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [message, setMessage] = useState("");
  const [pendingReplay, setPendingReplay] = useState<string | null>(params.get("replay"));

  useEffect(() => {
    if (!pendingReplay || !data) return;
    const saved = data.activeSessions.find((session) => session.id === pendingReplay);
    if (saved) {
      navigate("/capitals/session/" + saved.id, { replace: true });
      return;
    }
    setPendingReplay(null);
    setMessage("That saved Capitals round could not be found. Choose settings and start a new round.");
  }, [pendingReplay, data, navigate]);

  if (error)
    return (
      <div className="mode-shell">
        <ErrorBox message={error} retry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  const places: SetupPlace[] = data.countries.map((country) => {
    const modes = [
      ...(country.countryToCapitalEligible ? ["country_to_capital"] : []),
      ...(country.capitalToCountryEligible ? ["capital_to_country"] : []),
    ];
    return {
      code: country.code, name: country.name, region: country.region, un: Boolean(country.un),
      easy: country.difficulty === "easy" || country.difficulty === "medium",
      alpha2: country.catalogKind === "iso_alpha2" ? country.codeAlpha2 : null,
      modes,
      unModes: [
        ...(country.countryToCapitalEligible ? ["country_to_capital"] : []),
        ...((country.unCapitalToCountryEligible ?? country.capitalToCountryEligible) ? ["capital_to_country"] : []),
      ],
    };
  });

  return (
    <GameSetup
      game="capitals"
      eyebrow="Atlas Capitals"
      title="Capital cities, one by one."
      intro="Each country (or capital) in your set comes up once. Type each answer from memory – there are no suggestions."
      modes={directions.map((option) => ({
        value: option.id,
        icon: <IconTile name={option.id === "country_to_capital" ? "capital" : "map"} tone="capitals" />,
        title: option.title,
        text: option.description,
      }))}
      places={places}
      regions={data.regions.map((region) => ({ id: region, name: region }))}
      unit={(count) => (count === 1 ? "question" : "questions")}
      summaryNote="100 points each"
      initial={initial}
      bests={bests.error ? null : bests.data ?? []}
      resumeEmpty="None – rounds are saved automatically, so you can stop any time."
      resume={data.activeSessions.map((session) => ({
        id: session.id,
        title: directions.find((item) => item.id === session.direction)?.title ?? "Capitals",
        detail: describeSetup({ scope: session.scope ?? "all", region: session.region, pool: session.poolMode, picks: session.selectedCount,
          size: session.sampleSize, limit: session.timeLimitSeconds ?? null, survival: session.survival }) + ` · ${session.score} pts`,
        to: "/capitals/session/" + session.id,
        done: session.answered,
        total: session.total,
      }))}
      error={message}
      onStart={async (choice) => {
        const session = await api.capitalsStart(choice.mode as CapitalDirection, choice.pool, choice.pool === "manual" ? choice.picks : [],
          choice.region, requestId(), roundOptions(choice));
        navigate("/capitals/session/" + session.id);
      }}
    />
  );
}

/** Elapsed server time of an untimed round, ticking locally between server responses (display only). */
function RoundClock({ elapsedMs, serverNow, running }: { elapsedMs: number | null; serverNow: string; running: boolean }) {
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const ms = running ? Math.max(0, (elapsedMs ?? 0) + tick - Date.parse(serverNow)) : (elapsedMs ?? 0);
  return <span className="num">{formatTime(ms)}</span>;
}

function CapitalsAside({ session }: { session: CapitalSession }) {
  const recent = session.entries
    .filter((entry) => entry.outcome !== "pending")
    .slice(-5)
    .reverse();
  return (
    <section className="geo-aside-card" aria-labelledby="capitals-status-title">
      <h2 id="capitals-status-title" className="geo-aside-title">
        Round status
      </h2>
      <dl className="geo-aside-stats">
        <div>
          <dt>Correct</dt>
          <dd className="num">{session.correct}</dd>
        </div>
        <div>
          <dt>Incorrect</dt>
          <dd className="num">{session.incorrect}</dd>
        </div>
        <div>
          <dt>Skipped</dt>
          <dd className="num">{session.skipped}</dd>
        </div>
        {!session.timeLimitSeconds && (
          <div>
            <dt>Elapsed</dt>
            <dd>
              <RoundClock elapsedMs={session.elapsedMs} serverNow={session.serverNow} running={session.state === "active"} />
            </dd>
          </div>
        )}
      </dl>
      <RoundTags scope={session.scope} pool={session.poolMode} picks={session.selectedCodes.length} sample={session.sampleSize} limit={session.timeLimitSeconds} survival={session.survival} />
      <p className="geo-aside-note muted">
        {session.timeLimitSeconds
          ? "When the time runs out, every unanswered question counts as skipped."
          : session.survival
            ? "Survival: the round ends at your first miss."
            : "No time limit – the clock just records how long the round took."}
      </p>
      {recent.length > 0 && (
        <div className="geo-recent">
          <h3 className="geo-aside-subtitle">Recent answers</h3>
          <ol>
            {recent.map((entry) => (
              <li key={entry.id}>
                <span>
                  <span className="num">Q{entry.position}</span> · {entry.countryName}
                </span>
                <b className={"outcome-" + entry.outcome}>
                  {entry.outcome === "correct" ? "Correct" : entry.outcome === "skipped" ? "Skipped" : "Incorrect"}
                </b>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function Game() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<CapitalSession | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<null | "abandon" | "leave">(null);
  const [fx, setFx] = useState<{ kind: "pop" | "shake" | null; n: number }>({ kind: null, n: 0 });
  const [acceptedLang, setAcceptedLang] = useState<"de" | "fr" | null>(null);
  const prefs = usePrefs();
  useLeaveGuard(session?.state === "active");
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const submitLock = useRef(false);
  const gameKeys = useGameKeys();
  gameKeys.current = null;
  const effect = (kind: "pop" | "shake") => setFx((previous) => ({ kind, n: previous.n + 1 }));
  async function load() {
    try {
      setError("");
      const result = await api.capitalsView(id);
      setSession(result);
      if (result.state === "completed") navigate("/capitals/results/" + id, { replace: true });
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, [id]);
  const current = session?.current;
  const finalized = Boolean(current && current.outcome !== "pending");
  const streak = useMemo(() => confirmedStreak(session?.entries ?? []), [session?.entries]);
  const timeLeft = useTimeLeft(session?.state === "active" ? session.deadlineAt : null, session?.serverNow);
  useEffect(() => {
    if (timeLeft !== 0 || !session) return;
    void api.capitalsView(session.id).then((result) => {
      if (result.state === "completed") navigate("/capitals/results/" + result.id, { replace: true });
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft === 0]);
  const autoContinue = Boolean(prefs.autoContinue && current?.outcome === "correct" && session?.state === "active");
  useEffect(() => {
    if (!autoContinue) return;
    const timer = window.setTimeout(() => void next(), autoContinueMs(prefs.autoContinueSpeed));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoContinue, current?.id]);
  // Reset the per-question state while rendering the new question (not in an effect): an effect runs after the
  // first paint and could wipe what the player already typed into the fresh input.
  const [shownId, setShownId] = useState(current?.id);
  if (shownId !== current?.id) {
    setShownId(current?.id);
    setAnswer("");
    setMessage("");
    setAcceptedLang(null);
    setFx((previous) => ({ kind: null, n: previous.n }));
  }
  useEffect(() => {
    if (current && current.outcome === "pending") window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [current?.id]);
  useEffect(() => {
    if (current && current.outcome !== "pending") window.setTimeout(() => nextRef.current?.focus(), 50);
  }, [current?.outcome]);
  async function act(action: () => Promise<CapitalSession>) {
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result.state === "completed") {
        cue("complete");
        navigate("/capitals/results/" + result.id);
        return;
      }
      setSession(result);
      const outcome = result.actionResult?.outcome;
      if (outcome === "ambiguous") {
        effect("shake");
        setMessage("That name fits more than one place – please be more specific. No attempt was used.");
        // The input is disabled until this request settles; select it after the re-render.
        window.setTimeout(() => inputRef.current?.select(), 0);
      } else {
        setMessage("");
        if (outcome === "correct") {
          cue("correct");
          effect("pop");
          const lang = result.actionResult?.lang;
          setAcceptedLang(lang === "de" || lang === "fr" ? lang : null);
        } else if (outcome === "incorrect") {
          cue("wrong");
          effect("shake");
        }
      }
    } catch (cause) {
      setError((cause as Error).message);
      void load();
    } finally {
      setBusy(false);
      submitLock.current = false;
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!answer.trim()) {
      setMessage("Enter an answer first.");
      effect("shake");
      inputRef.current?.focus();
      return;
    }
    if (!session || !current) return;
    if (isIOS) haptic("tap");
    void act(() => api.capitalsAnswer(session.id, current.id, answer, null, requestId()));
  }
  function skip() {
    if (!session || !current) return;
    void act(() => api.capitalsSkip(session.id, current.id, requestId()));
  }
  async function next() {
    if (!session || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api.capitalsNext(session.id, requestId());
      if (result.state === "completed") {
        cue("complete");
        navigate("/capitals/results/" + session.id);
        return;
      }
      setSession(result);
    } catch (cause) {
      setError((cause as Error).message);
      void load();
    } finally {
      setBusy(false);
      submitLock.current = false;
    }
  }
  function abandonNow() {
    if (!session) return;
    return act(async () => {
      const result = await api.capitalsAbandon(session.id, requestId());
      setDialog(null);
      navigate("/capitals");
      return result;
    });
  }
  if (error && !session)
    return (
      <div className="geo-page">
        <ErrorBox message={error} retry={load} />
        <Link to="/capitals" className="secondary">
          Back to Capitals
        </Link>
      </div>
    );
  if (!session) return <Loading />;
  if (session.state === "abandoned")
    return (
      <div className="geo-page">
        <section className="card">
          <h1>This round was abandoned</h1>
          <p>Abandoned rounds do not count toward personal bests.</p>
          <Link to="/capitals" className="primary">
            Back to Capitals
          </Link>
        </section>
      </div>
    );
  gameKeys.current = (event) => {
    if (!finalized || !isContinueKey(event, prefs.continueKeys)) return;
    // Enter/Space on another control keeps its own meaning (the Next button handles itself).
    if ((event.target as HTMLElement).closest("a,button,summary")) return;
    event.preventDefault();
    if (!busy && !event.repeat) void next();
  };
  const timed = Boolean(session.timeLimitSeconds);
  const toCapital = session.direction === "country_to_capital";
  const missed = Boolean(session.survival && survivalMissed(session.entries, current));
  const position = current?.position ?? Math.min(session.answered + 1, session.total);
  const nextLabel = nextStepLabel(session, current?.outcome, "Next question");
  const disabled = busy || finalized || !current;
  const accepted = acceptedNames(current?.acceptedAnswers);
  const rightAnswer = toCapital ? accepted.join(" · ") || "Not available" : (current?.countryName ?? "Not available");

  return (
    <>
      <GameShell
        game="capitals"
        className="geo-game geo-capitals"
        mode={directions.find((item) => item.id === session.direction)?.title ?? "Capitals"}
        difficulty={[regionLabel(session.region), session.poolMode === "easy" ? "Well-known" : null].filter(Boolean).join(" · ")}
        titleLevel={2}
        progress={{ done: session.answered, total: session.total, label: "Questions answered" }}
        score={session.score.toLocaleString("en-US")}
        scoreLabel="Points"
        streak={streak}
        lives={session.survival ? { left: missed ? 0 : 1, max: 1 } : undefined}
        timer={
          timeLeft !== null && session.timeLimitSeconds
            ? { msLeft: timeLeft, totalMs: session.timeLimitSeconds * 1000, warnAtMs: 30_000, calmFromMs: CALM_ROUND_MS }
            : undefined
        }
        onExit={() => (timed ? setDialog("leave") : navigate("/capitals"))}
        exitLabel={timed ? "Leave" : "Save and leave"}
        actions={
          <button
            type="button"
            className="secondary geo-abandon"
            disabled={busy}
            onClick={() => (prefs.confirmGiveUp ? setDialog("abandon") : void abandonNow())}
          >
            Abandon round
          </button>
        }
        aside={<CapitalsAside session={session} />}
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <section className="geo-stage map-grid" data-direction={session.direction} data-outcome={finalized ? current?.outcome : undefined}>
          <p className="geo-stage-meta">
            <span className="num">
              Question {position} of {session.total}
            </span>
            <span>{toCapital ? "Name its capital" : "Name the country"}</span>
            {session.survival && (
              <span className="geo-survival-tag">
                <Icon name="heart" size={14} /> Survival · first miss ends
              </span>
            )}
          </p>
          <h1 tabIndex={-1} className="geo-prompt geo-capitals-prompt">
            {current?.prompt}
          </h1>
          <form className="geo-answer-form" onSubmit={submit}>
            <label htmlFor="capital-answer" className="geo-answer-label">
              Your answer
            </label>
            <div className="geo-answer-row" data-fx={fx.kind ?? undefined} data-fx-n={fx.n % 2}>
              <input
                ref={inputRef}
                id="capital-answer"
                className="geo-answer-input"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                disabled={disabled}
                placeholder={toCapital ? "Type the capital" : "Type the country"}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="words"
                spellCheck={false}
                enterKeyHint="go"
                aria-describedby="capital-answer-hint"
                onKeyDown={(event) => {
                  if (event.key === "Escape" && answer) {
                    event.preventDefault();
                    setAnswer("");
                  }
                }}
              />
              <button type="submit" className="primary btn-lg" disabled={disabled}>
                {busy && !finalized ? "Checking…" : "Submit answer"}
              </button>
              <button type="button" className="secondary" onClick={skip} disabled={disabled}>
                Skip
              </button>
            </div>
            <p id="capital-answer-hint" className="geo-answer-hint muted">
              No suggestions – type it from memory in English, German or French and press Enter. Accents, capital letters,
              hyphens and spaces don't matter.
            </p>
          </form>
          {/* Reserved feedback slot: answering fills it instead of growing the stage, so nothing above it moves. */}
          <div className="geo-feedback-slot">
            <p className="geo-notice" role="status" aria-live="polite">
              {message}
            </p>
            {finalized && current && (
              <FeedbackBanner
                className="geo-feedback"
                outcome={current.outcome === "correct" ? "correct" : current.outcome === "skipped" ? "skipped" : "incorrect"}
                title={
                  current.outcome === "correct"
                    ? `Correct · ${current.points} points${acceptedLang === "de" ? " · accepted in German" : acceptedLang === "fr" ? " · accepted in French" : ""}.`
                    : current.outcome === "skipped"
                      ? "Skipped · 0 points."
                      : "Not quite · 0 points."
                }
                correctAnswer={current.outcome === "correct" ? undefined : rightAnswer}
                yourAnswer={current.outcome === "incorrect" ? (current.submittedAnswer ?? undefined) : undefined}
                action={
                  <>
                    <button
                      ref={nextRef}
                      type="button"
                      className="primary btn-lg capitals-next-question geo-next"
                      disabled={busy}
                      onClick={() => void next()}
                    >
                      {nextLabel}
                      <Icon name="arrowRight" size={18} />
                    </button>
                    {autoContinue && !busy && <AutoContinueBar ms={autoContinueMs(prefs.autoContinueSpeed)} onSkip={() => void next()} />}
                    <ContinueHint
                      className="geo-continue-hint"
                      action={nextLabel === "View results" ? "to see your results" : "for the next question"}
                    />
                  </>
                }
              >
                {session.survival && current.outcome !== "correct" && (
                  <p className="geo-survival-end">Survival round over – this was your first miss.</p>
                )}
                {current.acceptedAnswers?.length ? (
                  <div className="geo-accepted">
                    <b>{toCapital ? "Accepted capital names" : "Country"}</b>
                    <ul>
                      {current.acceptedAnswers.map((item, index) => (
                        <li key={item.name + "-" + index}>
                          <strong>{item.name}</strong>
                          {item.primary && <small>Primary</small>}
                          {item.roles.length > 0 && <small>{item.roles.join(" · ")}</small>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {current.catalogKind === "non_iso" && <p className="muted text-sm">This place has no official ISO country code.</p>}
                {current.sourceLinks.length > 0 && (
                  <p className="geo-sources text-sm">
                    <span className="muted">Catalog reference: </span>
                    {current.sourceLinks.map((link) => (
                      <a key={link.url + "-" + link.label} href={link.url} target="_blank" rel="noopener noreferrer">
                        {link.label}
                        <span aria-hidden="true"> ↗</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ))}
                  </p>
                )}
              </FeedbackBanner>
            )}
          </div>
        </section>
      </GameShell>
      {dialog === "abandon" && (
        <ConfirmDialog
          id="capitals-abandon"
          title="Abandon this round?"
          cancelLabel="Keep playing"
          confirmLabel="Abandon round"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() => void abandonNow()}
        >
          This ends the round permanently. It will not count toward personal bests.
        </ConfirmDialog>
      )}
      {dialog === "leave" && (
        <ConfirmDialog
          id="capitals-leave"
          title="Leave this timed round?"
          cancelLabel="Keep playing"
          confirmLabel="Leave"
          onCancel={() => setDialog(null)}
          onConfirm={() => navigate("/capitals")}
        >
          Timed rounds can't be paused: the clock keeps running while you are away.
        </ConfirmDialog>
      )}
    </>
  );
}

function capitalsReviewItems(data: CapitalSession): ReviewItem[] {
  const toCapital = data.direction === "country_to_capital";
  return data.entries.flatMap((entry) => {
    const outcome = reviewOutcome(entry.outcome);
    if (!outcome) return [];
    const accepted = acceptedNames(entry.acceptedAnswers);
    return [
      {
        id: entry.id,
        prompt: (
          <>
            <span className="muted num">Q{entry.position} · </span>
            {entry.prompt}
          </>
        ),
        outcome,
        yourAnswer: entry.submittedAnswer ?? (outcome === "skipped" ? "—" : undefined),
        correctAnswer: toCapital ? accepted.join(", ") || "Not available" : entry.countryName,
        detail: (
          <p className="muted text-sm">
            <span className="num">{entry.points}</span> points
            {entry.sourceLinks.map((link) => (
              <span key={link.label + "-" + link.url}>
                {" · "}
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.label} <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </span>
            ))}
          </p>
        ),
      },
    ];
  });
}

function Results() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(() => api.capitalsResults(id));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (error)
    return (
      <div className="geo-page">
        <ErrorBox message={error} retry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  if (data.state === "abandoned")
    return (
      <div className="geo-page">
        <section className="card">
          <p className="eyebrow">Round abandoned</p>
          <h1>Your round was abandoned</h1>
          <p>This round is not eligible for personal bests.</p>
          <Link to="/capitals" className="primary">
            Change settings
          </Link>
        </section>
      </div>
    );
  const round = data;
  const ranked = round.ranked !== false && round.finalBadge !== "unranked" && !round.sampleSize;
  const reached = round.entries.filter((entry) => entry.outcome !== "pending").length;
  async function replay() {
    setBusy(true);
    setMessage("");
    try {
      const session = await api.capitalsStart(
        round.direction,
        round.poolMode,
        round.poolMode === "manual" ? round.selectedCodes : [],
        round.region,
        requestId(),
        roundOptions(choiceOf(round)),
      );
      navigate("/capitals/session/" + session.id);
    } catch (cause) {
      setMessage((cause as Error).message);
      navigate(setupUrl("capitals", choiceOf(round)));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="geo-results">
      <ResultsScreen
        game="capitals"
        title="Capitals results"
        headline={`${directions.find((item) => item.id === round.direction)?.title} · ${regionLabel(round.region)} · ${badgeText(round.finalBadge, endedOnTime(round))}`}
        score={round.score}
        scoreLabel={`Points of ${(round.total * 100).toLocaleString("en-US")}`}
        correct={round.correct}
        total={round.total}
        incorrect={round.incorrect}
        skipped={round.skipped}
        timeMs={round.elapsedMs ?? 0}
        ranked={ranked}
        newBest={round.finalBadge === "new_best"}
        previousBest={previousBestScore(round.finalBadge, round.topFive)}
        extra={round.survival ? [{ label: "Capitals survived", value: round.correct, icon: "heart", tone: "capitals" }] : []}
        onPlayAgain={() => void replay()}
        playAgainBusy={busy}
        reviewMistakesTo={isDemo ? undefined : "/review"}
        secondary={
          <>
            <Link className="secondary" to={setupUrl("capitals", choiceOf(round))}>
              Change settings
            </Link>
            <Link className="secondary" to="/games">
              Other games
            </Link>
          </>
        }
        review={<ReviewList items={capitalsReviewItems(round)} />}
      >
        <div className="geo-results-meta">
          <RoundTags scope={round.scope} pool={round.poolMode} picks={round.selectedCodes.length} sample={round.sampleSize} limit={round.timeLimitSeconds} survival={round.survival} />
          <p className="muted text-sm">
            {capitalPercentage(round.correct, round.total).toFixed(1)}% correct. Incorrect and skipped questions stay in the
            denominator.
          </p>
          {round.survival && reached < round.total && (
            <p className="muted text-sm">
              Survival ended after {reached} of {round.total} questions. Questions you never reached are left out.
            </p>
          )}
        </div>
        <XpEarned xpGained={round.xpGained} xpDetails={round.xpDetails} noXpReason={roundNoXpReason(round)} />
        <section className="geo-top-five" aria-labelledby="capitals-top-five">
          <h2 id="capitals-top-five" className="geo-section-title">
            {ranked ? "Five best for this setup" : "Practice round"}
          </h2>
          {!ranked ? (
            <p className="muted">Random picks don't count for personal bests. Play the whole set to rank this setup.</p>
          ) : round.topFive.length ? (
            <ol className="geo-top-five-list">
              {round.topFive.map((run, index) => (
                <li key={run.completedAt + "-" + index} data-current={run.completedAt === round.completedAt || undefined}>
                  <b className="num">#{index + 1}</b>
                  <span className="num">{run.score} points</span>
                  <time className="num muted">{formatTime(run.elapsedMs)}</time>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">Complete a round to start your personal best list.</p>
          )}
        </section>
        {message && (
          <p role="alert" className="error">
            {message}
          </p>
        )}
      </ResultsScreen>
    </div>
  );
}

function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
export default function Capitals() {
  return (
    <Routes>
      <Route index element={<Setup />} />
      <Route path="session/:id" element={<Game />} />
      <Route path="results/:id" element={<Results />} />
    </Routes>
  );
}

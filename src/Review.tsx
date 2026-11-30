// Review my mistakes: up to ten questions, flags and capitals you got wrong, one at a time.
// A correct answer clears the mistake for good; a wrong one keeps it on your list. The server decides both.
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { api } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import type { ReviewItem, ReviewSession, ReviewSummary } from "./domain";
import { hasModifier, isTypingTarget, modalOpen, numberKeyIndex } from "./keys";
import { usePrefs } from "./prefs";
import { cue } from "./sound";
import {
  AnswerCard,
  FeedbackBanner,
  GameShell,
  ResultsScreen,
  ReviewList,
  StatGrid,
  StatTile,
  type AnswerState,
  type ReviewItem as ReviewRow,
} from "./ui";
import "./styles/quiz.css";

const requestId = () => crypto.randomUUID();
const kindLabel: Record<ReviewItem["kind"], string> = { quiz: "Quiz question", flag: "Flag", capital: "Capital" };

export function friendlyReviewError(message: string) {
  if (message.includes("NO_MISTAKES_TO_REVIEW")) return "Nothing to review – you have no open mistakes. Nice!";
  if (message.includes("ONLINE_ONLY")) return message.replace(/^.*ONLINE_ONLY:\s*/, "");
  if (message.includes("RATE_LIMIT")) return "Slow down a little – try again in a minute.";
  return message;
}

/** The label of the option the player picked (quiz items store option ids). */
function chosenLabel(item: ReviewItem) {
  if (item.kind !== "quiz") return item.answer ?? undefined;
  return item.options?.find((option) => option.id === item.answer)?.label ?? item.answer ?? undefined;
}

function optionState(item: ReviewItem, optionId: string): AnswerState {
  if (!item.answered) return "idle";
  if (optionId === item.correctOption) return item.correct ? "correct" : "missed";
  if (optionId === item.answer) return "wrong";
  return "idle";
}

function Start() {
  const { data, error, reload } = useLoad<ReviewSummary>(() => api.reviewSummary());
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (data?.activeId) navigate(`/review/${data.activeId}`, { replace: true });
  }, [data, navigate]);
  if (error)
    return (
      <div className="mode-shell">
        <ErrorBox message={friendlyReviewError(error)} retry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  async function start() {
    setBusy(true);
    setMessage("");
    try {
      const session = await api.reviewStart(requestId());
      navigate(`/review/${session.id}`);
    } catch (cause) {
      setMessage(friendlyReviewError((cause as Error).message));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mode-shell review-shell tone-review">
      <header className="mode-hero">
        <p className="eyebrow">Review my mistakes</p>
        <h1 className="heading mt-2" tabIndex={-1}>
          Turn mistakes into points.
        </h1>
        <p className="muted mt-3 max-w-2xl">
          Everything you got wrong in Quiz, Flags, Capitals and Recall lands here. Answer it right once and it's cleared
          for good.
        </p>
      </header>
      <section className="card review-start">
        <StatGrid label="Your mistakes" className="review-start-counts">
          <StatTile label="Open mistakes" value={data.open} icon="review" tone="review" />
          <StatTile label="Quiz questions" value={data.byKind.quiz ?? 0} icon="quiz" tone="quiz" />
          <StatTile label="Flags & countries" value={data.byKind.flag ?? 0} icon="flag" tone="flags" />
          <StatTile label="Capitals" value={data.byKind.capital ?? 0} icon="capital" tone="capitals" />
          <StatTile label="Cleared so far" value={data.cleared} icon="checkCircle" tone="review" />
        </StatGrid>
        {data.open > 0 ? (
          <button type="button" className="primary btn-lg start-button mt-5" disabled={busy} onClick={() => void start()}>
            {busy ? "Preparing…" : `Review ${Math.min(10, data.open)} mistakes`}
          </button>
        ) : (
          <p className="muted mt-5">No open mistakes right now – play a round and come back.</p>
        )}
        {message && (
          <p className="error mt-3" role="alert">
            {message}
          </p>
        )}
      </section>
    </div>
  );
}

function ItemCard({
  session,
  item,
  onAnswered,
  action,
}: {
  session: ReviewSession;
  item: ReviewItem;
  onAnswered: (next: ReviewSession) => void;
  action?: ReactNode;
}) {
  const prefs = usePrefs();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [flagBroken, setFlagBroken] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  // Each item gets its own ItemCard (keyed by position in Play), so the text, message and flag state start fresh
  // without a reset effect. A reset effect would run after the first paint and could wipe what was already typed.
  useEffect(() => {
    if (!item.answered) inputRef.current?.focus();
  }, [item.answered]);

  async function answer(value: string) {
    if (!value.trim() || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const next = await api.reviewAnswer(session.id, item.position, value);
      const result = next.items.find((entry) => entry.position === item.position);
      cue(result?.correct ? "correct" : "wrong");
      onAnswered(next);
    } catch (cause) {
      setMessage(friendlyReviewError((cause as Error).message));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Number keys 1–9 pick a quiz option (Settings → number keys), like in the quiz.
  useEffect(() => {
    if (item.kind !== "quiz" || item.answered || !prefs.numberKeys) return;
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || modalOpen() || isTypingTarget(e.target) || hasModifier(e)) return;
      const options = item.options ?? [];
      const option = options[numberKeyIndex(e, options.length)];
      if (option) {
        e.preventDefault();
        void answer(option.id);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void answer(text);
  };
  const flag = item.alpha2 && !flagBroken ? `/flags/${item.alpha2.toLowerCase()}.svg` : item.flagSvgUrl;
  const outcome = item.answered ? (item.correct ? "correct" : "incorrect") : undefined;

  return (
    <section className="quiz-stage review-item" data-outcome={outcome}>
      <p className="quiz-stage-meta">
        {kindLabel[item.kind]}
        {item.difficulty ? ` · ${item.difficulty}` : ""}
      </p>
      {item.kind === "flag" && flag && (
        <img className="review-stage-flag" src={flag} alt="Flag to identify" onError={() => setFlagBroken(true)} />
      )}
      {item.kind === "capital" && item.alpha2 && (
        <img className="review-stage-flag is-small" src={`/flags/${item.alpha2.toLowerCase()}.svg`} alt="" />
      )}
      <h1 className="game-prompt quiz-prompt" tabIndex={-1}>
        {item.prompt}
      </h1>

      {item.kind === "quiz" ? (
        <div className="quiz-answers">
          {(item.options ?? []).map((option, index) => (
            <AnswerCard
              key={option.id}
              index={index}
              label={option.label}
              keycap={prefs.numberKeys && index < 9 ? String(index + 1) : null}
              state={optionState(item, option.id)}
              chosen={item.answered ? option.id === item.answer : false}
              disabled={busy || item.answered}
              onSelect={() => void answer(option.id)}
            />
          ))}
        </div>
      ) : (
        <form className="review-stage-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="review-input">
            Your answer
          </label>
          <input
            id="review-input"
            ref={inputRef}
            value={item.answered ? (item.answer ?? "") : text}
            disabled={busy || item.answered}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder={item.kind === "flag" ? "Type the country" : "Type the capital"}
          />
          {!item.answered && (
            <button className="primary" disabled={busy || !text.trim()}>
              {busy ? "Checking…" : "Check"}
            </button>
          )}
        </form>
      )}
      {!item.answered && item.kind !== "quiz" && (
        <p className="muted text-sm">English, German or French – accents don't matter.</p>
      )}
      {item.answered && (
        <FeedbackBanner
          className="quiz-feedback"
          outcome={item.correct ? "correct" : "incorrect"}
          title={item.correct ? "Cleared – it won't come back." : "Not yet – it stays on your list."}
          correctAnswer={item.solution ?? undefined}
          yourAnswer={chosenLabel(item)}
          action={action}
        >
          {item.explanation && <p className="muted">{item.explanation}</p>}
        </FeedbackBanner>
      )}
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
    </section>
  );
}

/** Rows for the summary: every item of the round, as the server reported it. */
export function reviewRows(session: ReviewSession): ReviewRow[] {
  return session.items.map((entry) => ({
    id: String(entry.position),
    prompt: entry.kind === "quiz" ? entry.prompt : `${kindLabel[entry.kind]}: ${entry.prompt}`,
    outcome: entry.correct ? "correct" : entry.answered ? "incorrect" : "skipped",
    yourAnswer: chosenLabel(entry),
    correctAnswer: entry.solution ?? undefined,
    detail: entry.explanation ? <p className="muted">{entry.explanation}</p> : undefined,
    media: entry.alpha2 ? <img className="review-stage-flag is-small" src={`/flags/${entry.alpha2.toLowerCase()}.svg`} alt="" /> : undefined,
  }));
}

function Play() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<ReviewSession>(() => api.reviewView(id), id);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [position, setPosition] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!data) return;
    setSession(data);
    setPosition((current) => current ?? data.items.find((item) => !item.answered)?.position ?? null);
  }, [data]);

  if (error)
    return (
      <div className="mode-shell">
        <ErrorBox message={friendlyReviewError(error)} retry={reload} />
      </div>
    );
  if (!session) return <Loading />;
  const item = session.items.find((entry) => entry.position === position);
  const nextOpen = session.items.find((entry) => !entry.answered && entry.position !== position);

  async function more() {
    setBusy(true);
    setMessage("");
    try {
      const next = await api.reviewStart(requestId());
      setSession(null);
      setPosition(null);
      navigate(`/review/${next.id}`);
    } catch (cause) {
      setMessage(friendlyReviewError((cause as Error).message));
    } finally {
      setBusy(false);
    }
  }

  if (!item) {
    const answered = session.items.filter((entry) => entry.answered).length;
    return (
      <div className="quiz-results review-shell">
        <ResultsScreen
          game="review"
          title={`${session.correct} of ${session.total} cleared`}
          headline={
            session.correct === session.total
              ? "Every single one – well done!"
              : "The ones you missed stay on your list for next time."
          }
          score={session.correct}
          scoreLabel="Cleared"
          correct={session.correct}
          incorrect={answered - session.correct}
          skipped={session.total - answered}
          total={session.total}
          ranked={false}
          unrankedLabel="Review round · not ranked"
          onPlayAgain={() => void more()}
          playAgainLabel="Review more"
          playAgainBusy={busy}
          secondary={
            <Link className="secondary" to="/home">
              Back to Home
            </Link>
          }
          review={<ReviewList items={reviewRows(session)} title="This review" initialFilter="all" />}
        >
          {message && (
            <p className="muted" role="status">
              {message}
            </p>
          )}
        </ResultsScreen>
      </div>
    );
  }

  return (
    <GameShell
      game="review"
      className="quiz-game review-shell"
      mode="Review my mistakes"
      titleLevel={2}
      progress={{ done: session.answered, total: session.total, label: "Review progress" }}
      score={`${session.correct}`}
      scoreLabel="Cleared"
      onExit={() => navigate("/home")}
      exitLabel="Leave · progress is saved"
    >
      <p className="muted text-sm num">
        {item.position} of {session.total}
      </p>
      <ItemCard
        key={`${session.id}:${item.position}`}
        session={session}
        item={item}
        onAnswered={setSession}
        action={
          item.answered ? (
            <button
              type="button"
              className="primary btn-lg review-next"
              autoFocus
              onClick={() => setPosition(nextOpen?.position ?? -1)}
            >
              {nextOpen ? "Next →" : "See summary →"}
            </button>
          ) : undefined
        }
      />
    </GameShell>
  );
}

export default function Review() {
  return (
    <Routes>
      <Route index element={<Start />} />
      <Route path=":id" element={<Play />} />
    </Routes>
  );
}

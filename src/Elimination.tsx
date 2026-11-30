// Category Elimination: name places that fit a growing chain of clues until one place is left in each colour group.
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { DEMO_UNAVAILABLE, api, isDemo } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import { ConfirmDialog } from "./ConfirmDialog";
import type {
  EliminationCandidates,
  EliminationDifficulty,
  EliminationGroup,
  EliminationGuess,
  EliminationHint,
  EliminationPuzzle,
  EliminationView,
} from "./domain";
import { CandidatesSheet } from "./EliminationCandidates";
import {
  ELIMINATION_DIFFICULTIES,
  HintAvailability,
  completedChains,
  eliminationNoXpReason,
  rewardedChains,
  eliminationDifficultyLabel,
  eliminationHowItWorks,
  hintAvailability,
  hintErrorText,
} from "./elimination-domain";
import { formatClock, useTimeLeft } from "./game-setup";
import { Icon, IconTile } from "./icons";
import { CALM_ROUND_MS, haptic, usePrefs, useLeaveGuard } from "./prefs";
import { Meter } from "./setup-ui";
import { XpEarned } from "./XpEarned";
import { cue } from "./sound";
import { GameShell, ResultsScreen } from "./ui";
import "./styles/typing.css";

const requestId = () => crypto.randomUUID();
const colourNames = { green: "Green", orange: "Orange", blue: "Blue", purple: "Purple" } as const;
const flag = (code: string) => `/flags/${code.toLowerCase()}.svg`;

function Place({ code, name }: { code: string; name: string }) {
  return (
    <span className="elim-place">
      <img src={flag(code)} alt="" width={22} height={16} loading="lazy" onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />
      {name}
    </span>
  );
}

function HowItWorks() {
  return (
    <ol className="elim-how">
      {eliminationHowItWorks("desktop").map((step) => (
        <li key={step.lead}>
          <span>
            <strong>{step.lead}</strong>
            {step.text}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Setup() {
  const navigate = useNavigate();
  const catalog = useLoad(() => api.elimCatalog());
  const [difficulty, setDifficulty] = useState<EliminationDifficulty>(() => {
    try { return (localStorage.getItem("elim-difficulty") as EliminationDifficulty) || "easy"; } catch { return "easy"; }
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { try { localStorage.setItem("elim-difficulty", difficulty); } catch { /* storage unavailable */ } }, [difficulty]);

  async function start(puzzle: EliminationPuzzle) {
    if (puzzle.activeId) return navigate(`/elimination/play/${puzzle.activeId}`);
    setBusy(puzzle.id); setError("");
    try { const view = await api.elimStart(puzzle.id, requestId()); navigate(`/elimination/play/${view.id}`); }
    catch (cause) { setError((cause as Error).message); setBusy(null); }
  }

  const online = !isDemo && !catalog.error?.startsWith(DEMO_UNAVAILABLE);
  const puzzles = (catalog.data ?? []).filter((puzzle) => puzzle.difficulty === difficulty);
  const perfect = (catalog.data ?? []).filter((puzzle) => puzzle.best && puzzle.best.solved === puzzle.total).length;
  return (
    <div className="mode-shell">
      <header className="mode-hero">
        <p className="eyebrow">Atlas Elimination</p>
        <h1 className="heading mt-2" tabIndex={-1}>One clue at a time.</h1>
        <p className="muted mt-3 max-w-2xl">
          Four colour groups, each a chain of clues. Every place you name must fit all clues revealed so far –
          until a single place is left. Inspired by JetPunk's “Category Elimination”.
        </p>
      </header>
      <div className="mode-setup-grid">
        <div className="card mode-setup">
          <fieldset className="mode-step">
            <legend><span className="mode-step-number">1</span> Choose a difficulty</legend>
            <div className="elim-difficulties" role="group" aria-label="Difficulty">
              {ELIMINATION_DIFFICULTIES.map((item) => {
                const all = (catalog.data ?? []).filter((puzzle) => puzzle.difficulty === item.id);
                const done = all.filter((puzzle) => puzzle.best && puzzle.best.solved === puzzle.total).length;
                return (
                  <button key={item.id} type="button" className={`elim-difficulty is-${item.id}`} aria-pressed={difficulty === item.id} onClick={() => setDifficulty(item.id)}>
                    <span className="elim-difficulty-head"><strong>{item.label}</strong>{all.length > 0 && <small>{done}/{all.length} perfect</small>}</span>
                    <span className="elim-difficulty-text">{item.text}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="mode-step">
            <legend><span className="mode-step-number">2</span> Pick a puzzle</legend>
            {!online ? (
              <p className="muted">Category Elimination needs an online account – the clues are checked on the server so answers never reach your browser.</p>
            ) : catalog.error ? <ErrorBox message={catalog.error} retry={catalog.reload} />
              : !catalog.data ? <Loading /> : (
                <ul className="elim-puzzles">
                  {puzzles.map((puzzle) => {
                    const perfectRun = puzzle.best && puzzle.best.solved === puzzle.total;
                    return (
                      <li key={puzzle.id}>
                        <button type="button" className={`elim-puzzle${perfectRun ? " is-perfect" : ""}`} disabled={busy !== null} onClick={() => void start(puzzle)}>
                          <span className="elim-puzzle-number">#{puzzle.number}</span>
                          <span className="elim-puzzle-dots" aria-hidden="true">
                            {(["green", "orange", "blue", "purple"] as const).slice(0, puzzle.groups).map((colour) => <span key={colour} className={`dot-${colour}`} />)}
                          </span>
                          <span className="elim-puzzle-meta">{puzzle.total} answers · {formatClock(puzzle.timeLimitSeconds * 1000)}</span>
                          {puzzle.best ? (
                            <span className="elim-puzzle-best">
                              {perfectRun && <Icon name="check" size={14} />} Best {puzzle.best.solved}/{puzzle.total}
                              {perfectRun ? ` · ${formatClock(puzzle.best.elapsedMs)}` : ""}
                            </span>
                          ) : <span className="elim-puzzle-best muted">Not played yet</span>}
                          <span className="elim-puzzle-action">{busy === puzzle.id ? "Starting…" : puzzle.activeId ? "Continue →" : puzzle.best ? "Play again" : "Play"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            {error && <p className="error mt-3" role="alert">{error}</p>}
          </fieldset>
        </div>
        <aside className="mode-side">
          <section className="card">
            <h2 className="font-bold flex items-center gap-2"><IconTile name="funnel" tone="elimination" size="sm" /> How it works</h2>
            <HowItWorks />
          </section>
          {online && catalog.data && (
            <section className="card">
              <h2 className="font-bold">Your progress</h2>
              <p className="muted text-sm mt-1">{perfect} of {catalog.data.length} puzzles solved perfectly</p>
              <div className="elim-side-meter"><Meter done={perfect} total={catalog.data.length} label={`${perfect} of ${catalog.data.length} perfect`} /></div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

type GroupHint = { availability: HintAvailability; left: number; busy: boolean; onHint: () => void };

function HintButton({ colour, hint }: { colour: string; hint: GroupHint }) {
  const { availability, left, busy, onHint } = hint;
  if (availability === "closed") return null;
  if (availability === "lastClue") {
    return <p className="elim-hint-row muted">No hint for a clue that leaves one place.</p>;
  }
  const owned = availability === "owned";
  const label = owned ? "Show hint" : availability === "noneLeft" ? "No hints left" : `Hint (${left} left)`;
  return (
    <div className="elim-hint-row">
      <button
        type="button"
        className={`elim-hint-button${owned ? " is-owned" : ""}`}
        disabled={busy || availability === "noneLeft"}
        aria-haspopup="dialog"
        aria-label={owned ? `Show the ${colour} hint again (free)` : availability === "noneLeft" ? `No hints left for ${colour}` : `Use a hint for ${colour}, ${left} left`}
        onClick={onHint}
      >
        <Icon name="search" size={14} /> {label}
      </button>
    </div>
  );
}

function GroupCard({
  group,
  done,
  hint,
  onShowCandidates,
  rewarded = false,
}: {
  group: EliminationGroup;
  done: boolean;
  /** The group just moved on: play the short reward animation once. */
  rewarded?: boolean;
  /** Only passed while the round is active: the group's hint button. */
  hint?: GroupHint;
  /** Only passed once the round is over: opens the full list for a 1-based clue step. */
  onShowCandidates?: (step: number) => void;
}) {
  const complete = group.solved >= group.size;
  const hidden = Math.max(0, group.size - group.steps.length);
  return (
    <section
      className={`elim-group typing-group colour-${group.colour}${complete ? " is-complete" : ""}${rewarded ? " is-rewarded" : ""}`}
      aria-label={`${colourNames[group.colour]} group`}
    >
      <header>
        <strong>{colourNames[group.colour]}</strong>
        <span className="num" aria-label={`${group.solved} of ${group.size} solved`}>{group.solved}/{group.size}</span>
        {complete && <span className="typing-group-done"><Icon name="checkCircle" size={14} /> Chain solved</span>}
      </header>
      <span className="typing-group-meter" aria-hidden="true">
        <span style={{ width: `${group.size ? Math.round((group.solved / group.size) * 100) : 0}%` }} />
      </span>
      <ol>
        {group.steps.map((step, index) => {
          const current = !done && !step.answer && index === group.solved;
          const missed = done && !step.answer;
          return (
            <li key={index} className={`${current ? "is-current" : ""}${missed ? " is-missed" : ""}${step.answer ? " is-answered" : ""}`}>
              {onShowCandidates ? (
                <button
                  type="button"
                  className="elim-count is-button"
                  aria-haspopup="dialog"
                  aria-label={`Show every place that fit up to clue ${index + 1} (${step.remaining})`}
                  title="Show every place that fit"
                  onClick={() => onShowCandidates(index + 1)}
                >
                  {step.remaining}
                </button>
              ) : (
                <span className="elim-count" title={`${step.remaining} ${step.remaining === 1 ? "place fits" : "places fit"} up to here`}>
                  {step.remaining}
                </span>
              )}
              <span className="elim-clue">{step.label}</span>
              <span className="elim-answer">
                {step.answer ? <Place {...step.answer} /> : current ? <span className="elim-waiting">Your answer…</span> : missed ? <span className="muted">—</span> : null}
              </span>
            </li>
          );
        })}
        {Array.from({ length: hidden }, (_, index) => (
          <li key={`hidden-${index}`} className="is-locked">
            <span className="elim-count"><Icon name="lock" size={12} /></span>
            <span className="elim-clue muted">Clue {group.steps.length + index + 1}</span>
          </li>
        ))}
      </ol>
      {hint && <HintButton colour={colourNames[group.colour]} hint={hint} />}
      {done && group.answer && (
        <p className="elim-solution">{complete ? <Icon name="checkCircle" size={16} /> : <Icon name="target" size={16} />} {complete ? "Solved:" : "Answer:"} <Place {...group.answer} /></p>
      )}
    </section>
  );
}

function feedbackText(guess: EliminationGuess | null, typed: string) {
  if (!guess) return null;
  const colours = (guess.advanced ?? []).map((colour) => colourNames[colour]);
  switch (guess.result) {
    case "advanced": return { tone: "ok", text: `${guess.place?.name} fits ${colours.join(" and ")}${colours.length > 1 ? " – several groups moved on" : ""}.` };
    case "no_match": return { tone: "bad", text: `${guess.place?.name} doesn't fit any open clue.` };
    case "unknown": return { tone: "bad", text: `“${typed}” isn't a place in this puzzle.` };
    case "ambiguous": return { tone: "bad", text: `“${typed}” could mean more than one place – be more specific.` };
    default: return null;
  }
}

function Play() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const initial = useLoad(() => api.elimView(id), id);
  const [view, setView] = useState<EliminationView | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [shaking, setShaking] = useState(false);
  // Colours whose chain just moved on (reward animation), keyed so a second advance replays it.
  const [rewarded, setRewarded] = useState<{ colours: string[]; key: number }>({ colours: [], key: 0 });
  // Open candidate sheet: 1-based group and clue step. Lists are fetched once per group and kept.
  const [sheet, setSheet] = useState<{ group: number; step: number } | null>(null);
  const candidateCache = useRef(new Map<number, Promise<EliminationCandidates>>());
  // Hints: the group (1-based) whose hint waits for confirmation, the open hint sheet, and bought hints by "group:step".
  const [hintAsk, setHintAsk] = useState<number | null>(null);
  const [hintSheet, setHintSheet] = useState<{ group: number; step: number } | null>(null);
  const hintCache = useRef(new Map<string, Promise<EliminationHint>>());
  const inputRef = useRef<HTMLInputElement>(null);
  const keepPlayingRef = useRef<HTMLButtonElement>(null);
  const prefs = usePrefs();
  useEffect(() => { if (initial.data) setView(initial.data); }, [initial.data]);
  const current = view ?? initial.data ?? null;
  const left = useTimeLeft(current?.state === "active" ? current.deadlineAt : null, current?.serverNow);
  const done = current ? current.state !== "active" : false;
  useLeaveGuard(Boolean(current && !done));

  // When the clock runs out, ask the server to close the round – once, then every 2 s until it has
  // (re-running on every new view would send a request storm if this device's clock is ahead).
  const roundId = current?.id;
  const timeUp = !done && left === 0;
  useEffect(() => {
    if (!roundId || !timeUp) return;
    const check = () => void api.elimView(roundId).then(setView).catch(() => undefined);
    check();
    const retry = window.setInterval(check, 2000);
    return () => window.clearInterval(retry);
  }, [roundId, timeUp]);

  // The give-up question replaces the button that asked it: move focus to the safe answer.
  useEffect(() => {
    if (confirmGiveUp) keepPlayingRef.current?.focus();
  }, [confirmGiveUp]);

  // The round ended on this page (solved, given up or time up): the results heading takes the focus.
  const wasActive = useRef(false);
  useEffect(() => {
    if (!current) return;
    if (current.state === "active") wasActive.current = true;
    else if (wasActive.current) {
      wasActive.current = false;
      window.setTimeout(() => document.getElementById("ui-results-title")?.focus(), 0);
    }
  }, [current?.state]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(event: FormEvent) {
    event.preventDefault();
    const typed = text.trim();
    if (!current || !typed || busy) return;
    setBusy(true); setError("");
    try {
      const guess = await api.elimGuess(current.id, typed);
      const moved = rewardedChains(current, guess.view);
      const solvedNow = completedChains(current, guess.view).map((colour) => colourNames[colour]);
      setView(guess.view);
      const text = feedbackText(guess, typed);
      setFeedback(text && solvedNow.length
        ? { ...text, text: `${text.text} ${solvedNow.join(" and ")} chain solved!` }
        : text);
      if (moved.length) setRewarded((last) => ({ colours: moved, key: last.key + 1 }));
      if (guess.view.state !== "active") { cue("complete"); haptic("complete"); }
      else if (guess.result === "advanced") { cue("correct"); haptic("correct"); }
      else if (guess.result === "no_match" || guess.result === "unknown") { cue("wrong"); haptic("wrong"); setShaking(true); }
      if (guess.result === "advanced" || guess.result === "no_match") setText("");
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); inputRef.current?.focus(); }
  }

  async function giveUp() {
    if (!current || busy) return;
    setBusy(true);
    try { setView(await api.elimGiveUp(current.id)); setConfirmGiveUp(false); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  function loadCandidates(group: number) {
    const cached = candidateCache.current.get(group);
    if (cached) return cached;
    const request = api.elimCandidates(id, group);
    candidateCache.current.set(group, request);
    request.catch(() => candidateCache.current.delete(group));
    return request;
  }

  /** A bought hint: from this page's cache, or again from the server (free, nothing is spent twice). */
  function loadHint(group: number, step: number) {
    const key = `${group}:${step}`;
    const cached = hintCache.current.get(key);
    if (cached) return cached;
    const request = api.elimHint(id, group);
    hintCache.current.set(key, request);
    request.then((hint) => setView(hint.view)).catch(() => hintCache.current.delete(key));
    return request;
  }

  function askHint(groupIndex: number) {
    if (!current || busy) return;
    const availability = hintAvailability(current, groupIndex);
    const group = groupIndex + 1;
    if (availability === "owned") setHintSheet({ group, step: current.groups[groupIndex].solved + 1 });
    else if (availability === "available") setHintAsk(group);
  }

  async function spendHint() {
    if (!current || hintAsk === null || busy) return;
    const group = hintAsk;
    setBusy(true); setError("");
    try {
      const hint = await api.elimHint(current.id, group);
      hintCache.current.set(`${group}:${hint.step}`, Promise.resolve(hint));
      setView(hint.view);
      setHintAsk(null);
      setHintSheet({ group, step: hint.step });
    } catch (cause) {
      const message = (cause as Error).message;
      setHintAsk(null);
      setError(hintErrorText(message));
      if (message.includes("ELIMINATION_ROUND_OVER")) void api.elimView(current.id).then(setView).catch(() => undefined);
    } finally { setBusy(false); }
  }

  function keepPlaying() {
    setConfirmGiveUp(false);
    inputRef.current?.focus();
  }

  if (initial.error) return <div className="mode-shell"><ErrorBox message={initial.error} retry={initial.reload} /><Link className="text-link mt-4" to="/elimination">← All puzzles</Link></div>;
  if (!current) return <Loading />;
  const poolText = current.pool === "un" ? "UN member states only" : "Countries and territories";
  const groupCards = current.groups.map((group, index) => (
    <GroupCard
      key={done ? group.colour : `${group.colour}-${rewarded.colours.includes(group.colour) ? rewarded.key : 0}`}
      group={group}
      done={done}
      rewarded={!done && rewarded.colours.includes(group.colour)}
      onShowCandidates={done ? (step) => setSheet({ group: index + 1, step }) : undefined}
      hint={done ? undefined : {
        availability: hintAvailability(current, index),
        left: current.hintsLeft,
        busy,
        onHint: () => askHint(index),
      }}
    />
  ));
  const sheets = (
    <>
      {hintAsk !== null && current.groups[hintAsk - 1] && (
        <ConfirmDialog
          id="elim-hint-confirm"
          title="Use a hint?"
          confirmLabel="Use a hint"
          cancelLabel="Keep playing"
          busy={busy}
          onConfirm={() => void spendHint()}
          onCancel={() => setHintAsk(null)}
        >
          {current.hintsLeft} {current.hintsLeft === 1 ? "hint" : "hints"} left – this uses one. You'll see every place that fits
          the open {colourNames[current.groups[hintAsk - 1].colour]} clue.{" "}
          {current.hinted ? "This round already doesn't count for personal bests." : "This round will no longer count for personal bests."}
        </ConfirmDialog>
      )}
      {hintSheet && !done && current.groups[hintSheet.group - 1] && (
        <CandidatesSheet
          key={`hint-${hintSheet.group}-${hintSheet.step}`}
          variant="hint"
          group={hintSheet.group}
          colour={current.groups[hintSheet.group - 1].colour}
          load={(group) => loadHint(group, hintSheet.step)}
          onClose={() => setHintSheet(null)}
        />
      )}
      {sheet && current.groups[sheet.group - 1] && (
        <CandidatesSheet
          key={sheet.group}
          group={sheet.group}
          colour={current.groups[sheet.group - 1].colour}
          initialStep={sheet.step}
          load={loadCandidates}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );

  if (done) {
    return (
      <>
        <Results view={current} groups={groupCards} error={error} />
        {sheets}
      </>
    );
  }

  return (
    <>
      <GameShell
        game="elimination"
        className="typing-shell elim-play"
        mode={`Puzzle #${current.number}`}
        difficulty={eliminationDifficultyLabel(current.difficulty)}
        progress={{ done: current.solved, total: current.total, label: "Answers found" }}
        score={current.guesses}
        scoreLabel="Guesses"
        timer={left !== null ? {
          msLeft: left, totalMs: current.timeLimitSeconds * 1000, warnAtMs: 30_000, calmFromMs: CALM_ROUND_MS,
        } : undefined}
        actions={
          <span className="typing-chip" title="Hints show every place that fits one open clue">
            <Icon name="search" size={15} /> <span className="num">{current.hintsLeft}</span> {current.hintsLeft === 1 ? "hint" : "hints"} left
          </span>
        }
        onExit={() => setLeaving(true)}
        exitLabel="Leave"
      >
        <p className="typing-subline muted text-sm">
          Name places that fit every clue · {poolText} · English, German or French
          {current.hinted && <span className="elim-hinted-badge" title="This round doesn't count for personal bests">Hinted</span>}
        </p>
        <form className={`elim-input typing-guess${shaking ? " is-shaking" : ""}`} onAnimationEnd={() => setShaking(false)}
          onSubmit={(event) => void submit(event)}>
          <label htmlFor="elim-guess" className="sr-only">Name a country or territory</label>
          <input id="elim-guess" ref={inputRef} autoFocus autoComplete="off" autoCapitalize="words" spellCheck={false}
            placeholder="Type a country and press Enter" value={text} maxLength={80} onChange={(event) => { setText(event.target.value); setShaking(false); }}
            onKeyDown={(event) => { if (event.key === "Escape" && text) { event.preventDefault(); setText(""); } }} />
          <button className="primary" disabled={busy || !text.trim()}>{busy ? "…" : "Enter"}</button>
        </form>
        <p className={`elim-feedback ${feedback?.tone === "ok" ? "is-ok" : feedback ? "is-bad" : ""}`} role="status" aria-live="polite">
          {feedback ? feedback.text : ""}
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="elim-groups">{groupCards}</div>
        <div className="elim-footer">
          <span className="muted text-sm"><span className="num">{current.guesses}</span> guesses · <span className="num">{current.wrong}</span> didn't fit</span>
          {confirmGiveUp ? (
            <span
              className="elim-confirm"
              role="group"
              aria-label="Give up?"
              onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); keepPlaying(); } }}
            >
              Reveal all answers and end the round?
              <button ref={keepPlayingRef} type="button" className="secondary" onClick={keepPlaying}>Keep playing</button>
              <button type="button" className="danger-button" disabled={busy} onClick={() => void giveUp()}>Give up</button>
            </span>
          ) : (
            <button type="button" className="secondary" disabled={busy}
              onClick={() => (prefs.confirmGiveUp ? setConfirmGiveUp(true) : void giveUp())}>
              Give up
            </button>
          )}
        </div>
      </GameShell>
      {sheets}
      {leaving && (
        <ConfirmDialog
          id="elim-leave"
          title="Leave this puzzle?"
          confirmLabel="Save and leave"
          cancelLabel="Keep playing"
          onCancel={() => { setLeaving(false); window.setTimeout(() => inputRef.current?.focus(), 0); }}
          onConfirm={() => navigate("/elimination")}
        >
          Your round is saved and you can continue it from the puzzle list – but the clock keeps running on the server.
        </ConfirmDialog>
      )}
    </>
  );
}

function resultTitle(view: EliminationView) {
  if (view.endReason === "all_solved") return "Every chain solved!";
  if (view.endReason === "time_up") return "Time's up.";
  return "Round over.";
}

function Results({ view, groups, error }: { view: EliminationView; groups: ReactNode; error: string }) {
  const catalog = useLoad(() => api.elimCatalog(), view.id);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const next = useMemo(() => {
    const list = catalog.data ?? [];
    const index = list.findIndex((puzzle) => puzzle.id === view.puzzleId);
    return index >= 0 ? list[index + 1] ?? null : null;
  }, [catalog.data, view.puzzleId]);
  // The catalog best already includes this round when it counted (unhinted).
  const best = catalog.data?.find((puzzle) => puzzle.id === view.puzzleId)?.best;
  const timeMs = Math.min(view.elapsedMs, view.timeLimitSeconds * 1000);
  async function play(puzzleId: string) {
    setBusy(true); setMessage("");
    try { const started = await api.elimStart(puzzleId, requestId()); navigate(`/elimination/play/${started.id}`); }
    catch (cause) { setMessage((cause as Error).message); setBusy(false); }
  }
  return (
    <div className="mode-shell typing-results elim-results">
      <ResultsScreen
        game="elimination"
        title={`Elimination results · ${eliminationDifficultyLabel(view.difficulty)} #${view.number}`}
        headline={resultTitle(view)}
        score={view.solved}
        scoreLabel={`of ${view.total} answers`}
        correct={view.solved}
        total={view.total}
        incorrect={0}
        incorrectLabel={null}
        skippedLabel="Unsolved"
        skipped={Math.max(0, view.total - view.solved)}
        timeMs={timeMs}
        ranked={!view.hinted}
        unrankedLabel="Hinted · not ranked"
        previousBest={!view.hinted && best ? best.solved : null}
        extra={[
          { label: "Guesses", value: view.guesses, icon: "target" },
          { label: "Didn't fit", value: view.wrong, icon: "xCircle" },
          ...(view.hinted ? [{ label: "Hints used", value: view.hintsUsed, icon: "search" as const }] : []),
          ...(best ? [{ label: "Your best", value: `${best.solved}/${view.total}`, icon: "medal" as const,
            hint: best.solved === view.total ? formatClock(best.elapsedMs) : undefined }] : []),
        ]}
        onPlayAgain={() => void play(view.puzzleId)}
        playAgainBusy={busy}
        secondary={
          <>
            {next && (
              <button type="button" className="secondary" disabled={busy} onClick={() => void play(next.id)}>Next puzzle →</button>
            )}
            <Link className="secondary" to="/elimination">All puzzles</Link>
          </>
        }
        review={
          <section className="typing-review elim-review" aria-labelledby="elim-review-title">
            <h2 id="elim-review-title" className="typing-review-title">The clue chains</h2>
            <p className="elim-cands-hint">
              <Icon name="search" size={16} /> Select a number beside a clue to see every place that fit.
            </p>
            <div className="elim-groups">{groups}</div>
          </section>
        }
      >
        <p className="muted text-sm">
          {view.pool === "un" ? "UN member states only" : "Countries and territories"} · {formatClock(timeMs)} of {formatClock(view.timeLimitSeconds * 1000)}
        </p>
        {view.hinted && (
          <p className="elim-hinted-note">
            <span className="elim-hinted-badge">Hinted</span> This round used {view.hintsUsed === 1 ? "a hint" : `${view.hintsUsed} hints`}, so it doesn't count as a personal best.
          </p>
        )}
        <XpEarned xpGained={view.xpGained} xpDetails={view.xpDetails} noXpReason={eliminationNoXpReason(view)} />
        {(message || error) && <p className="error" role="alert">{message || error}</p>}
      </ResultsScreen>
    </div>
  );
}

/** "Play again" and "Next puzzle" stay on this route: a fresh Play per round id drops the old round's state. */
function PlayRound() {
  const { id = "" } = useParams();
  return <Play key={id} />;
}

export default function Elimination() {
  return (
    <Routes>
      <Route index element={<Setup />} />
      <Route path="play/:id" element={<PlayRound />} />
    </Routes>
  );
}

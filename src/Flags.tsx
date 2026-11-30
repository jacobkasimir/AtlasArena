// Atlas Flags: setup (shared GameSetup), the play screen inside GameShell and the results screen.
import { FormEvent, KeyboardEvent, RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, isDemo } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import { CALM_ROUND_MS, autoContinueMs, getPrefs, haptic, isIOS, useLeaveGuard, usePrefs } from "./prefs";
import { cue } from "./sound";
import { AutoContinueBar, ContinueHint } from "./setup-ui";
import { ConfirmDialog } from "./ConfirmDialog";
import { XpEarned, roundNoXpReason } from "./XpEarned";
import { Icon, IconTile } from "./icons";
import {
  NUMBER_BUFFER_DELAY_MS,
  gridStep,
  isContinueKey,
  modalOpen,
  numberBufferIndex,
  stepNumberBuffer,
  useGameKeys,
} from "./keys";
import {
  GameChoice, GameSetup, PersonalBest, RoundTags, SetupPlace, badgeText, describeSetup, endedOnTime, initialChoice,
  regionLabel, roundOptions, setupUrl, useTimeLeft,
} from "./game-setup";
import { FlagsAnswerOption, FlagsChoice, FlagsDirection, FlagsEntry, FlagsSession, FlagsSetup as SetupData } from "./domain";
import { attemptWord, confirmedStreak, nextStepLabel, previousBestScore, reviewOutcome, survivalMissed } from "./capitals-domain";
import { AnswerCard, FeedbackBanner, GameShell, ResultsScreen, ReviewList, type AnswerState, type ReviewItem } from "./ui";
import "./styles/geo.css";

const requestId = () => crypto.randomUUID();
const directionName = (d: FlagsDirection) => (d === "country_to_flag" ? "Country → Flag" : "Flag → Country");
const flagModes = ["country_to_flag", "flag_to_country"] as const;
const choiceOf = (s: FlagsSession): GameChoice => ({
  mode: s.direction, scope: s.scope ?? "all", region: s.region, pool: s.poolTier, picks: s.selectedCodes ?? [],
  size: s.sampleSize ?? null, limit: s.timeLimitSeconds ?? null, ...(s.survival ? { survival: true } : {}),
});
function localFlagFallback(svgUrl: string | null) {
  if (!svgUrl) return null;
  try {
    const url = new URL(svgUrl);
    if (url.hostname !== "flags.restcountries.com") return null;
    const code = url.pathname.match(/\/([a-z]{2})\.svg$/i)?.[1];
    return code ? `/flags/${code.toLowerCase()}.svg` : null;
  } catch {
    return null;
  }
}
export function FlagImage({
  value,
  label,
  className = "",
  onUnavailable,
}: {
  value: Pick<FlagsChoice, "flagSvgUrl" | "flagPngUrl" | "flagDescription">;
  label: string;
  className?: string;
  onUnavailable?: (missing: boolean) => void;
}) {
  const sources = [
    ...new Set(
      [value.flagSvgUrl, value.flagPngUrl, localFlagFallback(value.flagSvgUrl)].filter((source): source is string =>
        Boolean(source),
      ),
    ),
  ];
  const sourceKey = sources.join("|");
  const [sourceIndex, setSourceIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSourceIndex(0);
    setFailed(false);
  }, [sourceKey]);
  const source = sources[sourceIndex] || "";
  const onError = () => {
    if (sourceIndex < sources.length - 1) {
      setSourceIndex((index) => index + 1);
      return;
    }
    setFailed(true);
    onUnavailable?.(true);
  };
  return (
    <span className={`flags-image ${className}`} role="img" aria-label={label}>
      {source ? (
        <img
          ref={(node) => node?.setAttribute("fetchpriority", className.includes("large") ? "high" : "auto")}
          src={source}
          alt=""
          width={className.includes("small") ? 72 : undefined}
          height={className.includes("small") ? 48 : undefined}
          loading={className.includes("large") ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => onUnavailable?.(false)}
          onError={onError}
        />
      ) : (
        <span className="flags-image-fallback" aria-hidden="true">
          {failed ? "Flag unavailable" : "Loading flag"}
        </span>
      )}
      {failed && (
        <button
          type="button"
          className="flags-retry"
          aria-label={`Retry loading ${label}`}
          onClick={() => {
            setFailed(false);
            onUnavailable?.(false);
            setSourceIndex(0);
          }}
        >
          Retry
        </button>
      )}
    </span>
  );
}
function normalizeOptionSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim();
}
function CountryAnswerCombobox({
  options,
  value,
  onChange,
  disabled,
  inputRef,
}: {
  options: FlagsAnswerOption[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement>;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const query = normalizeOptionSearch(value);
  const filtered = query
    ? options.filter(
        (option) =>
          normalizeOptionSearch(option.alpha2 ?? "").startsWith(query) ||
          normalizeOptionSearch(option.name).startsWith(query),
      )
    : [];
  useEffect(() => {
    setActive(-1);
  }, [value]);
  useEffect(() => {
    if (active >= 0) optionRefs.current[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);
  const select = (option: FlagsAnswerOption) => {
    onChange(option.name);
    setOpen(false);
    setActive(-1);
    inputRef.current?.focus();
  };
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && query) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index < 0 ? 0 : Math.min(filtered.length - 1, index + 1)));
    } else if (event.key === "ArrowUp" && query) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index < 0 ? filtered.length - 1 : Math.max(0, index - 1)));
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Enter" && open && active >= 0 && filtered[active]) {
      event.preventDefault();
      select(filtered[active]);
    }
  }
  return (
    <div className="flags-combobox">
      <div className="flags-combobox-control">
        <input
          ref={inputRef}
          id="flags-answer"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="flags-answer-options"
          aria-activedescendant={open && active >= 0 && filtered[active] ? `flags-answer-option-${active}` : undefined}
          autoComplete="off"
          maxLength={200}
          placeholder="Type a country name or ISO code"
          value={value}
          onFocus={() => {
            if (query) setOpen(true);
          }}
          onClick={() => {
            if (query) setOpen(true);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(Boolean(normalizeOptionSearch(event.target.value)));
          }}
          onKeyDown={onKeyDown}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          disabled={disabled}
        />
        <button
          type="button"
          className={`flags-combobox-toggle ${open ? "is-open" : ""}`}
          aria-label={open ? "Close country options" : "Show country options"}
          aria-expanded={open}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (query) setOpen((current) => !current);
            inputRef.current?.focus();
          }}
          disabled={disabled || !query}
        >
          <span aria-hidden="true">⌄</span>
        </button>
      </div>
      {open && (
        <div
          className="flags-combobox-menu"
          id="flags-answer-options"
          role="listbox"
          aria-label="Countries and territories"
        >
          {filtered.length ? (
            filtered.map((option, index) => (
              <button
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                aria-selected={index === active}
                id={`flags-answer-option-${index}`}
                className={`flags-combobox-option ${index === active ? "is-active" : ""}`}
                key={`${option.alpha2 ?? "no-code"}-${option.name}`}
                onMouseMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
              >
                <span className="flags-combobox-code">{option.alpha2 ?? "—"}</span>
                <span className="flags-combobox-separator" aria-hidden="true">
                  ·
                </span>
                <span className="flags-combobox-name">{option.name}</span>
              </button>
            ))
          ) : (
            <p className="flags-combobox-empty">No matching catalog entries.</p>
          )}
        </div>
      )}
    </div>
  );
}
function Setup() {
  const { data, error, reload } = useLoad<SetupData>(() => api.flagsSetup());
  const bests = useLoad<PersonalBest[]>(() => api.personalBests());
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = useMemo(() => initialChoice("flags", params, [...flagModes], { pool: "easy" }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [message, setMessage] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  async function discard(id: string) {
    try {
      await api.flagsDelete(id, requestId());
      setDeleteId(null);
      reload();
    } catch (e) {
      setMessage((e as Error).message);
      setDeleteId(null);
    }
  }
  if (error)
    return (
      <div className="mode-shell">
        <ErrorBox message={error} retry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  const places: SetupPlace[] = (data.countries ?? []).map((place) => ({ ...place, modes: [...flagModes] }));

  return (
    <GameSetup
      game="flags"
      eyebrow="Atlas Flags"
      title="Know your flags?"
      intro="Every flag in your set comes up once. Get it right, use a hint, or skip – your round is saved as you go."
      modes={[
        { value: "country_to_flag", icon: <IconTile name="flag" tone="flags" />, title: "Country → Flag", text: "See a country name and pick its flag." },
        { value: "flag_to_country", icon: <IconTile name="search" tone="flags" />, title: "Flag → Country", text: "See a flag and type the country it belongs to." },
      ]}
      places={places}
      regions={data.regions.map((region) => ({ id: region.id, name: region.name }))}
      unit={(count) => (count === 1 ? "flag" : "flags")}
      initial={initial}
      bests={bests.error ? null : bests.data ?? []}
      hint={(choice) => (choice.mode === "flag_to_country" && choice.region ? "Region hints are switched off when you play a single region." : undefined)}
      resumeEmpty="None – rounds are saved automatically, so you can stop any time."
      resume={data.activeSessions.map((s) => ({
        id: s.id,
        title: directionName(s.direction),
        detail: describeSetup({ scope: s.scope ?? "all", region: s.region, pool: s.poolTier, picks: s.selectedCount, size: s.sampleSize, limit: s.timeLimitSeconds ?? null, survival: s.survival })
          + (s.paused ? " · paused" : ""),
        to: `/flags/session/${s.id}`,
        done: s.answered,
        total: s.total,
        onDiscard: () => (getPrefs().confirmGiveUp ? setDeleteId(s.id) : void discard(s.id)),
      }))}
      error={message}
      onStart={async (choice) => {
        const result = await api.flagsStart(choice.mode as FlagsDirection, choice.region, choice.pool, requestId(), roundOptions(choice));
        navigate(`/flags/session/${result.id}`);
      }}
    >
      {deleteId && (
        <ConfirmDialog
          id="flags-delete"
          title="Discard this round?"
          cancelLabel="Keep round"
          confirmLabel="Discard"
          onCancel={() => setDeleteId(null)}
          onConfirm={() => void discard(deleteId)}
        >
          Your answers in this round will be removed.
        </ConfirmDialog>
      )}
    </GameSetup>
  );
}

type RoundOutcomes = Record<string, Pick<FlagsEntry, "outcome" | "attempts">>;

/** Server-confirmed outcomes by entry id and by grid position, so a reload keeps the board marked. */
function confirmedOutcomes(s: FlagsSession): RoundOutcomes {
  const result: RoundOutcomes = {};
  const add = (entry: FlagsEntry) => {
    const value = { outcome: entry.outcome, attempts: entry.attempts };
    result[entry.id] = value;
    if (entry.choicePosition != null) result[`position:${entry.choicePosition}`] = value;
  };
  for (const entry of s.entries) if (entry.outcome !== "pending") add(entry);
  if (s.current && s.current.outcome !== "pending") add(s.current);
  return result;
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

function FlagsAside({ session, paused }: { session: FlagsSession; paused: boolean }) {
  return (
    <section className="geo-aside-card" aria-labelledby="flags-status-title">
      <h2 id="flags-status-title" className="geo-aside-title">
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
        {session.direction === "flag_to_country" && (
          <>
            <div>
              <dt>Skipped</dt>
              <dd className="num">{session.skipped}</dd>
            </div>
            <div>
              <dt>Region hints</dt>
              <dd className="num">{session.hintsUsed}</dd>
            </div>
          </>
        )}
        {!session.timeLimitSeconds && (
          <div>
            <dt>Elapsed</dt>
            <dd>
              <RoundClock elapsedMs={session.elapsedMs} serverNow={session.serverNow} running={session.state === "active" && !paused} />
            </dd>
          </div>
        )}
      </dl>
      <RoundTags scope={session.scope} pool={session.poolTier} picks={session.selectedCount} sample={session.sampleSize} limit={session.timeLimitSeconds} survival={session.survival} />
      <p className="geo-aside-note muted">
        {session.timeLimitSeconds
          ? "Timed round: it can't be paused. When time runs out, unanswered flags count as skipped."
          : session.survival
            ? "Survival: the round ends at your first miss."
            : "Your round is saved after every answer."}
      </p>
    </section>
  );
}

function Game() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<FlagsSession | null>(null);
  const [roundOutcomes, setRoundOutcomes] = useState<RoundOutcomes>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<null | "abandon" | "leave">(null);
  const [fx, setFx] = useState<{ kind: "pop" | "shake" | null; n: number }>({ kind: null, n: 0 });
  const prefs = usePrefs();
  useLeaveGuard(session?.state === "active");
  const [focusedChoice, setFocusedChoice] = useState(0);
  const [unavailableAssets, setUnavailableAssets] = useState<string[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const rovingIndex = useRef(-1);
  const gameKeys = useGameKeys();
  gameKeys.current = null;
  const latestSession = useRef<FlagsSession | null>(null);
  // Typed flag number ("Flag #12"): digits build a number, Enter or a short pause picks that flag.
  const [typedNumber, setTypedNumber] = useState("");
  const [numberNotice, setNumberNotice] = useState("");
  const typedRef = useRef("");
  const typedTimer = useRef<number | undefined>(undefined);
  const pickTypedRef = useRef<(buffer: string) => void>(() => {});
  const setTyped = (value: string) => {
    window.clearTimeout(typedTimer.current);
    typedRef.current = value;
    setTypedNumber(value);
  };
  const effect = (kind: "pop" | "shake") => setFx((previous) => ({ kind, n: previous.n + 1 }));
  useEffect(() => () => window.clearTimeout(typedTimer.current), []);
  // AnswerCard has no tabIndex prop: keep one roving tab stop in the flag grid after every render.
  useLayoutEffect(() => {
    gridRef.current?.querySelectorAll<HTMLButtonElement>("button.geo-flag-option").forEach((button, index) => {
      button.tabIndex = index === rovingIndex.current ? 0 : -1;
    });
  });
  const load = async () => {
    try {
      setError("");
      const s = await api.flagsResume(id, requestId());
      latestSession.current = s;
      setSession(s);
      setRoundOutcomes(confirmedOutcomes(s));
      if (s.state === "completed") navigate(`/flags/results/${id}`, { replace: true });
      else if (s.state === "abandoned") setError("This round was abandoned and cannot be resumed.");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, [id]);
  useEffect(
    () => () => {
      const current = latestSession.current;
      if (current?.state === "active" && !current.timeLimitSeconds) void api.flagsPause(id, requestId()).catch(() => {});
    },
    [id],
  );
  useEffect(() => {
    setTyped("");
    setNumberNotice("");
    setNotice("");
    setAnswer("");
    setFx((previous) => ({ kind: null, n: previous.n }));
    const s = latestSession.current;
    if (!s?.current) return;
    const active = document.activeElement;
    const shouldFocus =
      active === document.body || active === headingRef.current || !active?.closest("button,input,select,a,textarea");
    if (shouldFocus && s.current.outcome === "pending")
      setTimeout(() => {
        if (s.direction === "flag_to_country") answerRef.current?.focus();
        else
          (gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]:not(:disabled)') ?? headingRef.current)?.focus();
      }, 0);
  }, [session?.current?.id]);
  const current = session?.current;
  const finalized = Boolean(current && current.outcome !== "pending");
  const paused = Boolean(session?.paused || session?.state === "paused");
  useEffect(() => {
    if (finalized) window.setTimeout(() => nextRef.current?.focus(), 30);
  }, [finalized, current?.id]);
  const streak = useMemo(() => confirmedStreak(session?.entries ?? []), [session?.entries]);
  const timeLeft = useTimeLeft(session?.state === "active" ? session.deadlineAt : null, session?.serverNow);
  useEffect(() => {
    if (timeLeft !== 0 || !session) return;
    void api.flagsView(session.id).then((s) => {
      latestSession.current = s;
      if (s.state === "completed") navigate(`/flags/results/${s.id}`, { replace: true });
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft === 0]);
  const autoContinue = Boolean(prefs.autoContinue && current && current.outcome === "correct" && session?.state === "active");
  useEffect(() => {
    if (!autoContinue) return;
    const timer = window.setTimeout(() => void next(), autoContinueMs(prefs.autoContinueSpeed));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoContinue, current?.id]);
  const choices = current?.choices ?? session?.choices ?? [];
  const latestWrongChoice = choices.find(
    (choice) => choice.id === current?.wrongChoiceIds[current.wrongChoiceIds.length - 1],
  );
  const outcomesById = new Map((session?.entries ?? []).map((entry) => [entry.id, entry]));
  const outcomesByChoicePosition = new Map((session?.entries ?? []).map((entry) => [entry.choicePosition, entry]));
  const getChoiceOutcome = (choice: FlagsChoice) =>
    roundOutcomes[choice.id] ??
    (choice.choicePosition != null ? roundOutcomes[`position:${choice.choicePosition}`] : undefined) ??
    outcomesById.get(choice.id) ??
    outcomesByChoicePosition.get(choice.choicePosition);
  const assetUnavailable = unavailableAssets.length > 0;
  const markAsset = (entryId: string, missing: boolean) =>
    setUnavailableAssets((items) =>
      missing ? (items.includes(entryId) ? items : [...items, entryId]) : items.filter((value) => value !== entryId),
    );
  async function act(fn: () => Promise<FlagsSession>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const s = await fn();
      latestSession.current = s;
      if (s.state === "completed") {
        cue("complete");
        navigate(`/flags/results/${s.id}`);
        return;
      }
      setSession(s);
      const resolved = confirmedOutcomes(s);
      if (Object.keys(resolved).length) setRoundOutcomes((previous) => ({ ...previous, ...resolved }));
      const outcome = s.actionResult?.outcome;
      if (outcome === "correct") {
        cue("correct");
        effect("pop");
      } else if (outcome && outcome !== "ambiguous" && outcome !== "duplicate_choice") {
        cue("wrong");
        effect("shake");
      }
      if (outcome === "duplicate_choice") setNotice("That flag was already selected. Choose another flag.");
      else if (outcome === "ambiguous") {
        effect("shake");
        setNotice("That name fits more than one place – please be more specific.");
      } else setNotice("");
      if (outcome === "wrong_choice" || outcome === "duplicate_choice")
        setTimeout(() => gridRef.current?.querySelector<HTMLButtonElement>("button.geo-flag-option:not(:disabled)")?.focus(), 30);
      else if (outcome === "ambiguous") setTimeout(() => answerRef.current?.focus(), 30);
    } catch (e) {
      setError((e as Error).message);
      void load();
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }
  function choose(choiceId: string) {
    if (!session || !current || current.outcome !== "pending" || busy || paused) return;
    if (isIOS) haptic("tap");
    void act(() => api.flagsAnswer(session.id, current.id, choiceId, null, requestId()));
  }
  function onGridKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const buttons = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>("button.geo-flag-option") ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    // Cells in the first row share its top edge: that is the column count of the wrapped grid.
    const columns = buttons.filter((button) => button.offsetTop === buttons[0].offsetTop).length || 1;
    const target = gridStep(i, e.key, buttons.length, columns, (index) => !buttons[index].disabled);
    setFocusedChoice(target);
    buttons[target]?.focus();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!answer.trim()) {
      setNotice("Enter a country name or code first.");
      effect("shake");
      return;
    }
    if (!session || !current || paused) return;
    if (isIOS) haptic("tap");
    setSubmitted(answer.trim());
    void act(() => api.flagsAnswer(session.id, current.id, null, answer, requestId()));
  }
  async function next() {
    if (!session || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const s = await api.flagsNext(session.id, requestId());
      latestSession.current = s;
      if (s.state === "completed") {
        cue("complete");
        navigate(`/flags/results/${session.id}`);
      } else setSession(s);
    } catch (e) {
      setError((e as Error).message);
      void load();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  /** Real pause: the server stops the round clock (untimed rounds only). */
  async function togglePause() {
    if (!session || submitting.current || session.timeLimitSeconds) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const s = paused ? await api.flagsResume(session.id, requestId()) : await api.flagsPause(session.id, requestId());
      latestSession.current = s;
      setSession(s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  if (error && !session)
    return (
      <div className="geo-page">
        <ErrorBox message={error} retry={load} />
        <Link className="secondary" to="/flags">
          Back to Flags
        </Link>
      </div>
    );
  if (!session) return <Loading />;
  if (session.state === "abandoned")
    return (
      <div className="geo-page">
        <div className="card">
          <h1>This round was abandoned</h1>
          <p>Abandoned rounds do not count toward personal bests.</p>
          <Link to="/flags" className="primary">
            Back to Flags
          </Link>
        </div>
      </div>
    );
  const canFocusChoice = (choice: FlagsChoice) =>
    Boolean(
      current &&
      !finalized &&
      !paused &&
      !assetUnavailable &&
      !current.wrongChoiceIds.includes(choice.id) &&
      getChoiceOutcome(choice)?.outcome !== "correct" &&
      getChoiceOutcome(choice)?.outcome !== "incorrect",
    );
  const tabChoiceIndex =
    choices[focusedChoice] && canFocusChoice(choices[focusedChoice])
      ? focusedChoice
      : choices.findIndex(canFocusChoice);
  rovingIndex.current = tabChoiceIndex >= 0 ? tabChoiceIndex : 0;
  const numberKeysActive = prefs.numberKeys && session.direction === "country_to_flag";
  // Picks the flag numbered `index + 1` (the keycap and the "Flag option N" label). choose() and act() keep the
  // double-submit guard, so a typed number can never answer twice.
  function pickNumbered(index: number) {
    const choice = choices[index];
    if (!choice) {
      setNumberNotice("There is no flag with that number.");
      return;
    }
    if (!canFocusChoice(choice) || busy || submitting.current) {
      setNumberNotice(`Flag ${index + 1} can't be picked.`);
      return;
    }
    setNumberNotice("");
    choose(choice.id);
  }
  pickTypedRef.current = (buffer) => {
    setTyped("");
    // A dialog opened (or the question ended) during the pause: drop the number instead of answering.
    if (modalOpen() || finalized || paused || !numberKeysActive) return;
    pickNumbered(numberBufferIndex(buffer, choices.length));
  };
  gameKeys.current = (event) => {
    if (finalized && isContinueKey(event, prefs.continueKeys)) {
      // Enter/Space on another control keeps its own meaning (the Next button handles itself).
      if ((event.target as HTMLElement).closest("a,button,summary")) return;
      event.preventDefault();
      if (!busy && !event.repeat) void next();
      return;
    }
    if (!numberKeysActive || finalized || paused || busy || !current) {
      if (typedRef.current) setTyped("");
      return;
    }
    if (event.repeat && /^[0-9]$/.test(event.key)) return;
    const step = stepNumberBuffer(typedRef.current, event.key, choices.length);
    if (!step.handled) return;
    event.preventDefault();
    setTyped(step.buffer);
    setNumberNotice("");
    if (step.pick !== null) pickNumbered(step.pick);
    else if (step.wait) {
      const buffer = step.buffer;
      typedTimer.current = window.setTimeout(() => pickTypedRef.current(buffer), NUMBER_BUFFER_DELAY_MS);
    }
  };
  function abandonNow() {
    if (!session) return;
    return act(async () => {
      const s = await api.flagsAbandon(session.id, requestId());
      setDialog(null);
      navigate("/flags");
      return s;
    });
  }
  async function saveAndLeave() {
    if (!session) return;
    if (session.timeLimitSeconds || paused) return navigate("/flags");
    setBusy(true);
    setError("");
    try {
      const s = await api.flagsPause(session.id, requestId());
      latestSession.current = s;
      setSession(s);
      navigate("/flags");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const timed = Boolean(session.timeLimitSeconds);
  const missed = Boolean(session.survival && survivalMissed(session.entries, current));
  const position = current?.position ?? Math.min(session.answered + 1, session.total);
  const correctChoice = current ? choices.find((choice) => choice.id === (current.correctChoiceId ?? current.id)) : undefined;
  const wrongPending = Boolean(
    current && current.outcome === "pending" && session.direction === "country_to_flag" && current.attempts > 0,
  );
  const remaining = current ? Math.max(0, 3 - current.attempts) : 0;
  const nextLabel = nextStepLabel(session, current?.outcome, "Next flag");
  const disabledInput = busy || finalized || assetUnavailable || paused;

  const feedback =
    current && finalized ? (
      <FeedbackBanner
        className="geo-feedback"
        outcome={current.outcome === "correct" ? "correct" : current.outcome === "skipped" ? "skipped" : "incorrect"}
        title={
          current.outcome === "correct"
            ? session.direction === "country_to_flag"
              ? `Correct · ${attemptWord(current.attempts)} try · ${current.points} points.`
              : `Correct · ${current.points} points.`
            : current.outcome === "skipped"
              ? "Skipped · 0 points."
              : "Not solved · 0 points."
        }
        correctAnswer={
          current.outcome === "correct" ? undefined : session.direction === "country_to_flag" ? (
            <span className="geo-inline-flag">
              {correctChoice && <FlagImage value={correctChoice} label={`Flag of ${current.name ?? "this place"}`} className="small" />}
              <span>
                {current.name ? `Flag of ${current.name}` : "The correct flag"}
                {correctChoice ? ` (flag ${choices.indexOf(correctChoice) + 1}, highlighted)` : ""}
              </span>
            </span>
          ) : (
            current.name ?? "Not available"
          )
        }
        yourAnswer={session.direction === "flag_to_country" && current.outcome === "incorrect" && submitted ? submitted : undefined}
        action={
          <>
            <button ref={nextRef} type="button" className="primary btn-lg flags-next geo-next" disabled={busy} onClick={() => void next()}>
              {nextLabel}
            </button>
            {autoContinue && !busy && <AutoContinueBar ms={autoContinueMs(prefs.autoContinueSpeed)} onSkip={() => void next()} />}
            <ContinueHint className="geo-continue-hint" action={nextLabel === "View results" ? "to see your results" : "for the next flag"} />
          </>
        }
      >
        {current.hintUsed && <p className="muted">Region hint used · 60 point maximum.</p>}
        {session.survival && current.outcome !== "correct" && <p className="geo-survival-end">Survival round over – this was your first miss.</p>}
      </FeedbackBanner>
    ) : wrongPending ? (
      <FeedbackBanner
        className="geo-feedback"
        outcome="partial"
        title={`Incorrect. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`}
        yourAnswer={latestWrongChoice?.name ? `the flag of ${latestWrongChoice.name}` : undefined}
      />
    ) : null;

  return (
    <>
      <GameShell
        game="flags"
        className="geo-game geo-flags"
        mode={directionName(session.direction)}
        difficulty={[regionLabel(session.region), session.poolTier === "easy" ? "Well-known" : null].filter(Boolean).join(" · ")}
        titleLevel={2}
        progress={{ done: session.answered, total: session.total, label: "Flags answered" }}
        score={session.score.toLocaleString("en-US")}
        scoreLabel="Points"
        streak={streak}
        lives={session.survival ? { left: missed ? 0 : 1, max: 1 } : undefined}
        timer={
          timeLeft !== null && session.timeLimitSeconds
            ? { msLeft: timeLeft, totalMs: session.timeLimitSeconds * 1000, warnAtMs: 30_000, calmFromMs: CALM_ROUND_MS }
            : undefined
        }
        onPause={timed ? undefined : () => void togglePause()}
        paused={paused}
        onExit={() => (timed ? setDialog("leave") : void saveAndLeave())}
        exitLabel={timed ? "Leave" : busy && !finalized ? "Saving…" : "Save and leave"}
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
        aside={<FlagsAside session={session} paused={paused} />}
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <section
          className="geo-stage map-grid"
          data-direction={session.direction}
          data-outcome={finalized ? current?.outcome : undefined}
        >
          <p className="geo-stage-meta">
            <span className="num">
              Flag {position} of {session.total}
            </span>
            {session.survival && (
              <span className="geo-survival-tag">
                <Icon name="heart" size={14} /> Survival · first miss ends
              </span>
            )}
          </p>
          {paused ? (
            <div className="geo-paused" role="status">
              <h1 ref={headingRef} tabIndex={-1} className="geo-prompt">
                Round paused
              </h1>
              <p className="muted">The clock is stopped. The flag is hidden until you resume.</p>
              <button type="button" className="primary btn-lg" disabled={busy} onClick={() => void togglePause()}>
                <Icon name="play" size={18} /> Resume round
              </button>
            </div>
          ) : current && session.direction === "country_to_flag" ? (
            <>
              <div className="geo-target">
                <p className="eyebrow">Find this country’s flag</p>
                <h1 ref={headingRef} tabIndex={-1} className="geo-prompt geo-target-name">
                  {current.name}
                </h1>
              </div>
              <div className="geo-feedback-slot geo-feedback-slot-compact">
                <p className="geo-notice" role="status" aria-live="polite">
                  {notice}
                </p>
                {feedback}
                {!feedback && !notice && <p className="geo-slot-hint muted">Pick its flag – you have three tries.</p>}
              </div>
              <div className="geo-flag-board">
                <p className={`flags-number-entry${typedNumber ? " is-active" : ""}`} role="status" aria-live="polite">
                  {typedNumber ? (
                    <>
                      Flag #<strong>{typedNumber}</strong>
                    </>
                  ) : (
                    numberNotice
                  )}
                </p>
                <div className="geo-flag-grid" ref={gridRef} onKeyDown={onGridKey} role="group" aria-label="Flag options">
                  {choices.map((c, i) => {
                    const wasWrong = current.wrongChoiceIds.includes(c.id);
                    const outcome = getChoiceOutcome(c);
                    const isCorrect = outcome?.outcome === "correct";
                    const notGuessed = outcome?.outcome === "incorrect";
                    const isAnswer = finalized && current.outcome !== "correct" && c.id === correctChoice?.id;
                    const state: AnswerState = wasWrong ? "wrong" : isCorrect ? "correct" : isAnswer ? "missed" : "idle";
                    const resultClass = isCorrect ? `is-solved attempt-${outcome.attempts}` : notGuessed && !isAnswer ? "is-unresolved" : "";
                    const resultLabel = isCorrect
                      ? `, correct on attempt ${outcome.attempts}`
                      : notGuessed && !isAnswer
                        ? ", not guessed"
                        : "";
                    return (
                      <AnswerCard
                        key={c.id}
                        index={i}
                        label={wasWrong && c.name ? c.name : ""}
                        state={state}
                        keycap={numberKeysActive ? String(i + 1) : null}
                        chosen={wasWrong || isCorrect}
                        className={`geo-flag-option ${resultClass}${typedNumber === String(i + 1) ? " is-typed" : ""}`}
                        ariaLabel={`Flag option ${i + 1}${wasWrong ? ", incorrect selection" : ""}${wasWrong && c.name ? `, ${c.name}` : ""}${resultLabel}`}
                        describedBy={c.flagDescription ? `flags-desc-${c.id}` : undefined}
                        disabled={busy || finalized || wasWrong || isCorrect || assetUnavailable}
                        onSelect={() => choose(c.id)}
                      >
                        <FlagImage value={c} label={`Flag option ${i + 1}`} className="small" onUnavailable={(missing) => markAsset(c.id, missing)} />
                        {c.flagDescription && (
                          <span className="sr-only" id={`flags-desc-${c.id}`}>
                            {c.flagDescription}
                          </span>
                        )}
                      </AnswerCard>
                    );
                  })}
                </div>
              </div>
              <p className="sr-only">
                Flag options are numbered so they don't give away the answer. A description of each flag is read out when
                one is available.
              </p>
              {prefs.keyboardHints && !finalized && (
                <p className="keyboard-hint muted text-sm">
                  {numberKeysActive && choices.length <= 9 ? (
                    <>
                      <span className="keycap">1</span>–<span className="keycap">{choices.length}</span> pick a flag ·
                    </>
                  ) : numberKeysActive ? (
                    <>
                      Type a flag number (<span className="keycap">1</span>–<span className="keycap">{choices.length}</span>) and
                      press <span className="keycap">Enter</span> ·
                    </>
                  ) : null}{" "}
                  Arrow keys move between flags, Enter picks one
                </p>
              )}
              {assetUnavailable && (
                <p className="flags-empty" role="alert">
                  A required flag image did not load. Retry the image before selecting an answer.
                </p>
              )}
            </>
          ) : current ? (
            <>
              <div className="geo-flag-stage">
                <FlagImage
                  value={current}
                  label={current.flagDescription || "Country flag image"}
                  className="large"
                  onUnavailable={(missing) => markAsset(current.id, missing)}
                />
              </div>
              {!current.flagDescription && <p className="geo-access-note muted">This catalog flag has no text description.</p>}
              <h1 ref={headingRef} tabIndex={-1} className="geo-prompt geo-question">
                Which country or territory does this flag represent?
              </h1>
              <form className="geo-answer-form" onSubmit={submit}>
                <label htmlFor="flags-answer" className="geo-answer-label">
                  Your answer <span className="muted">– name or ISO alpha-2 code</span>
                </label>
                <div className="geo-answer-row" data-fx={fx.kind ?? undefined} data-fx-n={fx.n % 2}>
                  <CountryAnswerCombobox
                    key={current.id}
                    options={session.answerOptions ?? []}
                    value={answer}
                    onChange={setAnswer}
                    disabled={disabledInput}
                    inputRef={answerRef}
                  />
                  <button className="primary btn-lg" disabled={disabledInput}>
                    {busy && !finalized ? "Checking…" : "Check country"}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    disabled={disabledInput}
                    onClick={() => void act(() => api.flagsSkip(session.id, current.id, requestId()))}
                  >
                    Skip
                  </button>
                </div>
              </form>
              {assetUnavailable && (
                <p className="flags-empty" role="alert">
                  A required flag image did not load. Retry the image before answering or moving on.
                </p>
              )}
              {!session.region && current.hintUsed && current.region && (
                <p className="geo-hint-note">
                  Region: <strong>{current.region}</strong>
                </p>
              )}
              {!session.region && !current.hintUsed && (
                <button
                  type="button"
                  className="flags-hint-link geo-hint-button"
                  disabled={disabledInput}
                  onClick={() => void act(() => api.flagsHint(session.id, current.id, requestId()))}
                >
                  Show region hint <small>This permanently lowers this flag’s maximum score from 100 to 60.</small>
                </button>
              )}
              <div className="geo-feedback-slot">
                <p className="geo-notice" role="status" aria-live="polite">
                  {notice}
                </p>
                {feedback}
              </div>
            </>
          ) : (
            <Loading />
          )}
        </section>
      </GameShell>
      {dialog === "abandon" && (
        <ConfirmDialog
          id="flags-abandon"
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
          id="flags-leave"
          title="Leave this timed round?"
          cancelLabel="Keep playing"
          confirmLabel="Leave"
          onCancel={() => setDialog(null)}
          onConfirm={() => navigate("/flags")}
        >
          Timed rounds can't be paused: the clock keeps running while you are away.
        </ConfirmDialog>
      )}
    </>
  );
}

function flagsReviewItems(data: FlagsSession): ReviewItem[] {
  return data.entries.flatMap((entry) => {
    const outcome = reviewOutcome(entry.outcome);
    if (!outcome) return [];
    const result =
      outcome === "correct"
        ? data.direction === "country_to_flag"
          ? `Correct · ${attemptWord(entry.attempts)} try`
          : "Correct"
        : outcome === "skipped"
          ? "Skipped"
          : data.direction === "country_to_flag"
            ? `Not solved · ${entry.attempts} attempts`
            : "Not solved";
    return [
      {
        id: entry.id,
        prompt: (
          <>
            <span className="muted num">Q{entry.position} · </span>
            {entry.name || "Catalog entry"}
          </>
        ),
        outcome,
        correctAnswer: outcome !== "correct" && data.direction === "flag_to_country" ? (entry.name ?? undefined) : undefined,
        media: <FlagImage value={entry} label={entry.flagDescription || `Flag of ${entry.name ?? "this place"}`} className="review" />,
        detail: (
          <p className="muted text-sm">
            {result} · <span className="num">{entry.points}</span> points
            {entry.hintUsed ? " · region hint used (60 point maximum)" : ""}
          </p>
        ),
      },
    ];
  });
}

function Results() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [replaying, setReplaying] = useState(false);
  const { data, error, reload } = useLoad(() => api.flagsResults(id));
  if (error)
    return (
      <div className="geo-page">
        <ErrorBox message={error} retry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  const round = data;
  const ranked = round.ranked !== false && round.finalBadge !== "unranked" && !round.sampleSize;
  const first = round.entries.filter((e) => e.outcome === "correct" && e.attempts === 1).length;
  const second = round.entries.filter((e) => e.outcome === "correct" && e.attempts === 2).length;
  const third = round.entries.filter((e) => e.outcome === "correct" && e.attempts === 3).length;
  const reached = round.entries.filter((e) => e.outcome !== "pending").length;
  async function replay() {
    setReplaying(true);
    const choice = choiceOf(round);
    try {
      const next = await api.flagsStart(round.direction, round.region, round.poolTier, requestId(), roundOptions(choice));
      navigate(`/flags/session/${next.id}`);
    } catch {
      navigate(setupUrl("flags", choice));
    }
  }
  return (
    <div className="geo-results">
      <ResultsScreen
        game="flags"
        title="Flags results"
        headline={`${directionName(round.direction)} · ${regionLabel(round.region)} · ${badgeText(round.finalBadge, endedOnTime(round))}`}
        score={round.score}
        scoreLabel={`Points of ${round.maxScore.toLocaleString("en-US")}`}
        correct={round.correct}
        total={round.total}
        incorrect={round.incorrect}
        skipped={round.skipped}
        timeMs={round.elapsedMs ?? 0}
        ranked={ranked}
        newBest={round.finalBadge === "new_best"}
        previousBest={previousBestScore(round.finalBadge, round.topFive, round.id)}
        extra={[
          ...(round.survival ? [{ label: "Flags survived", value: round.correct, icon: "heart" as const, tone: "flags" as const }] : []),
          ...(round.direction === "country_to_flag"
            ? [{ label: "First try", value: first, icon: "target" as const, hint: `${second} second · ${third} third try` }]
            : [{ label: "Region hints", value: round.hintsUsed, icon: "map" as const }]),
        ]}
        onPlayAgain={() => void replay()}
        playAgainBusy={replaying}
        reviewMistakesTo={isDemo ? undefined : "/review"}
        secondary={
          <>
            <Link className="secondary" to={setupUrl("flags", choiceOf(round))}>
              Change settings
            </Link>
            <Link className="secondary" to="/games">
              Other games
            </Link>
          </>
        }
        review={<ReviewList items={flagsReviewItems(round)} />}
      >
        <div className="geo-results-meta">
          <RoundTags scope={round.scope} pool={round.poolTier} picks={round.selectedCount} sample={round.sampleSize} limit={round.timeLimitSeconds} survival={round.survival} />
          {round.direction === "flag_to_country" && <p className="muted text-sm">Region hints used: {round.hintsUsed}.</p>}
          {round.survival && reached < round.total && (
            <p className="muted text-sm">
              Survival ended after {reached} of {round.total} flags. Flags you never reached are left out.
            </p>
          )}
          <p className="muted text-sm">
            Time is server time from the start of the round{round.timeLimitSeconds ? ` (limit ${round.timeLimitSeconds / 60}:00)` : ""}. There is no speed bonus.
          </p>
        </div>
        <XpEarned xpGained={round.xpGained} xpDetails={round.xpDetails} noXpReason={roundNoXpReason(round)} />
        <section className="geo-top-five" aria-labelledby="flags-top-five">
          <h2 id="flags-top-five" className="geo-section-title">
            {ranked ? "Top five for this setup" : "Practice round"}
          </h2>
          {!ranked ? (
            <p className="muted">Random picks don't count for personal bests. Play the whole set to rank this setup.</p>
          ) : round.topFive.length ? (
            <ol className="geo-top-five-list">
              {round.topFive.map((run, index) => (
                <li key={run.id} data-current={run.id === round.id || undefined}>
                  <b className="num">#{index + 1}</b>
                  <span className="num">{run.score} points</span>
                  <span className="num muted">{formatTime(run.elapsedMs)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No completed runs yet.</p>
          )}
        </section>
      </ResultsScreen>
    </div>
  );
}

function formatTime(ms: number) {
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
export default function Flags() {
  return (
    <Routes>
      <Route index element={<Setup />} />
      <Route path="session/:id" element={<Game />} />
      <Route path="results/:id" element={<Results />} />
    </Routes>
  );
}

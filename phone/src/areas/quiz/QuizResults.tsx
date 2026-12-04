// Phone quiz results at /quiz/results/:id. Everything shown comes from the server (or the demo engine):
// ResultHero (medal, count-up score, accuracy, new best, XP bar), a round strip (one dot per question, tap to jump),
// the learning loop (Retry missed → Review my mistakes, online only), then mistake cards (your answer vs. the right
// one, why, links to the atlas / learn more / source), the correct answers folded away, then "Play again".
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { answerLinks, type AnswerLink } from "@shared/answer-links";
import { api, isDemo } from "@shared/api";
import { useLoad } from "@shared/components";
import { Dashboard, ResultView, challengeSetupUrl, setsNewPersonalBest } from "@shared/domain";
import { Icon, type IconName } from "@shared/icons";
import { modeIcons, modeNames } from "@shared/quiz-meta";
import { usePhoneChrome } from "@phone/shell/chrome";
import { paths } from "@phone/shell/paths";
import {
  ActionBar,
  GameButton,
  LinkButton,
  LoadingState,
  ResultHero,
  RetryMissedCard,
  StatGrid,
  StatTile,
  StatusMessage,
} from "@phone/ui";
import { capitalize, friendlyQuizError, mistakesFirst, resultHeadline } from "./quiz-logic";
import { reviewPath } from "./QuizReview";

/** True when the player arrived straight from the round (QuizPlay passes `{ fresh: true }`). */
function useFreshResult() {
  const state = useLocation().state as { fresh?: unknown } | null;
  return Boolean(state && state.fresh === true);
}

export function QuizResults() {
  usePhoneChrome({ title: "Quiz results", back: paths.quiz });
  const { id = "" } = useParams();
  const fresh = useFreshResult();
  const { data, error, reload } = useLoad<ResultView>(() => api.result(id), id);
  // The XP total is only meaningful right after the round (later rounds would have added to it): fetch it then,
  // and wait for it so ResultHero fires its one feedback (levelUp/reward/complete) with the final values.
  const profile = useLoad<Dashboard | null>(() => (fresh ? api.dashboard() : Promise.resolve(null)), `${id}:${fresh}`);
  const profileSettled = !fresh || profile.data !== undefined || Boolean(profile.error);

  if (!data || !profileSettled)
    return error ? (
      <StatusMessage tone="error" retry={reload}>
        {friendlyQuizError(error)}
      </StatusMessage>
    ) : (
      <LoadingState label="Loading results…" />
    );
  if (data.status !== "completed")
    return (
      <div className="ph-stack">
        <StatusMessage>This round isn't finished yet.</StatusMessage>
        <LinkButton to={`${paths.quiz}/play/${id}`} variant="primary" size="lg" block>
          Resume round
        </LinkButton>
      </div>
    );
  const xpTotal = fresh && typeof profile.data?.profile?.xp === "number" ? profile.data.profile.xp : null;
  return <ResultsBody result={data} xpTotal={xpTotal} />;
}

function ResultsBody({ result, xpTotal }: { result: ResultView; xpTotal: number | null }) {
  const navigate = useNavigate();
  const [replayPending, setReplayPending] = useState(false);
  const [replayError, setReplayError] = useState("");
  const replayRef = useRef(false);
  const missedRef = useRef<HTMLHeadingElement>(null);
  const { stats } = result;
  const ranked = result.mode !== "practice";
  // Server XP for the round, including the daily challenge bonus.
  const earnedXp = result.xpGained ?? stats.xp;
  const newBest = setsNewPersonalBest(result.mode, stats.score, result.previousBest);
  // challengeSetupUrl returns "/quiz?…", which is also the phone setup path.
  const setupUrl = challengeSetupUrl(result);
  const ordered = mistakesFirst(result.reviews);
  const missed = ordered.filter(({ review }) => !review.correct);
  const right = ordered.filter(({ review }) => review.correct);
  const answered = stats.correct + stats.incorrect;

  async function playAgain() {
    if (replayRef.current) return;
    if (!result.contextSaved) {
      navigate(setupUrl);
      return;
    }
    replayRef.current = true;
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
      navigate(`${paths.quiz}/play/${next.id}`);
    } catch (cause) {
      setReplayError(friendlyQuizError((cause as Error).message));
      replayRef.current = false;
      setReplayPending(false);
    }
  }

  function showMissed() {
    missedRef.current?.scrollIntoView?.({ block: "start" });
    missedRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="ph-quiz-results ph-stack">
      <ResultHero
        headline={resultHeadline(stats.correct, stats.incorrect)}
        tone="quiz"
        icon={modeIcons[result.mode]}
        score={stats.score}
        correct={stats.correct}
        total={answered}
        ranked={ranked}
        newBest={newBest}
        previousBest={result.previousBest}
        xpGained={ranked ? earnedXp : null}
        xpTotal={ranked ? xpTotal : null}
      >
        <p className="ph-quiz-result-context">
          {modeNames[result.mode]} · {capitalize(result.difficulty)} ·{" "}
          {result.contextSaved
            ? result.categories?.length
              ? result.categories.map(capitalize).join(", ")
              : "All topics"
            : "Original filters unavailable"}
          {result.country ? ` · ${result.country}` : ""}
        </p>
      </ResultHero>

      {result.reviews.length > 1 && <RoundStrip reviews={result.reviews} />}

      {/* Learning loop: wrong answers land in Review my mistakes (online only; the demo has no review). */}
      {!isDemo && (
        <RetryMissedCard
          count={missed.length}
          to={reviewPath}
          text="They're waiting in Review my mistakes. Answer each one right once to clear it."
        />
      )}
      {isDemo && missed.length > 0 && (
        <GameButton variant="secondary" size="md" block onClick={showMissed}>
          See what you missed ({missed.length})
        </GameButton>
      )}

      <StatGrid label="Round stats">
        <StatTile label="XP earned" icon="sparkles" tone="awards" value={ranked ? earnedXp.toLocaleString() : "0"} />
        <StatTile label="Incorrect" icon="warning" value={stats.incorrect} />
        <StatTile label="Best streak" icon="flame" tone="quiz" value={stats.bestStreak} />
        <StatTile
          label="Avg. response"
          icon="timer"
          value={result.answered ? `${(stats.averageMs / 1000).toFixed(1)}s` : "—"}
        />
      </StatGrid>
      {!ranked && <p className="ph-muted">Practice rounds don't earn XP or set personal bests.</p>}
      {!result.contextSaved && (
        <StatusMessage>This run predates saved settings. Choose its topic again before playing.</StatusMessage>
      )}

      {result.reviews.length === 0 ? (
        <p className="ph-muted">No answers were accepted in this run.</p>
      ) : (
        <>
          {missed.length > 0 ? (
            <section className="ph-section" aria-labelledby="ph-quiz-missed">
              <h2 id="ph-quiz-missed" ref={missedRef} tabIndex={-1} className="ph-section-title">
                Missed <span className="ph-muted">· {missed.length} to learn from</span>
              </h2>
              <ol className="ph-mistakes">
                {missed.map(({ review, index }) => (
                  <MistakeCard key={review.questionId} review={review} index={index} />
                ))}
              </ol>
            </section>
          ) : (
            <p className="ph-perfect">
              <Icon name="sparkles" size={18} /> No mistakes – every answer was right.
            </p>
          )}
          {right.length > 0 && (
            <details className="ph-correct" open={missed.length === 0}>
              <summary>
                <Icon name="checkCircle" size={18} />
                <span className="ph-correct-title">Correct</span>
                <span className="ph-muted">· {right.length}</span>
                <span className="ph-correct-chevron" aria-hidden="true">
                  <Icon name="chevronRight" size={18} />
                </span>
              </summary>
              <ol className="ph-correct-list">
                {right.map(({ review, index }) => (
                  <CorrectRow key={review.questionId} review={review} index={index} />
                ))}
              </ol>
            </details>
          )}
        </>
      )}

      <div className="ph-quiz-more">
        <LinkButton to={setupUrl} block>
          Change setup
        </LinkButton>
        <LinkButton to={paths.games} variant="ghost" block>
          Other games
        </LinkButton>
      </div>

      {replayError && <StatusMessage tone="error">{replayError}</StatusMessage>}
      <ActionBar label="Next round">
        <GameButton
          variant="primary"
          size="xl"
          block
          loading={replayPending}
          icon={<Icon name="rocket" size={22} />}
          onClick={() => void playAgain()}
        >
          {replayPending ? "Starting…" : "Play again"}
        </GameButton>
      </ActionBar>
    </div>
  );
}

type Reviewed = ResultView["reviews"][number];

const rowId = (index: number) => `ph-q-${index + 1}`;
const linkIcon: Record<AnswerLink["kind"], IconName> = { atlas: "map", learn: "book", source: "info" };

/** One dot per question in play order; tapping one jumps to its card (correct ones open the folded list). */
function RoundStrip({ reviews }: { reviews: Reviewed[] }) {
  function jump(index: number) {
    const row = document.getElementById(rowId(index));
    const folded = row?.closest("details");
    if (folded && !folded.open) folded.open = true;
    row?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    row?.focus({ preventScroll: true });
  }
  return (
    <div className="ph-strip" role="group" aria-label="Jump to a question">
      {reviews.map((review, index) => (
        <button
          key={review.questionId}
          type="button"
          className="ph-strip-dot"
          data-correct={review.correct}
          aria-label={`Question ${index + 1}: ${review.correct ? "correct" : "missed"}`}
          onClick={() => jump(index)}
        >
          <span aria-hidden="true">{index + 1}</span>
        </button>
      ))}
    </div>
  );
}

function LinkChips({ links }: { links: AnswerLink[] }) {
  if (!links.length) return null;
  return (
    <p className="ph-chips-row">
      {links.map((link) => {
        const content = (
          <>
            <Icon name={linkIcon[link.kind]} size={16} />
            <span>{link.kind === "atlas" ? "Atlas" : link.kind === "learn" ? "Learn more" : "Source"}</span>
            {link.external && <span className="sr-only"> (opens in a new tab)</span>}
          </>
        );
        return link.external ? (
          <a key={link.kind} className="ph-link-chip" href={link.href} target="_blank" rel="noopener noreferrer"
            aria-label={`${link.label} (opens in a new tab)`}>
            {content}
          </a>
        ) : (
          <Link key={link.kind} className="ph-link-chip" to={link.href} aria-label={link.label}>
            {content}
          </Link>
        );
      })}
    </p>
  );
}

/** A missed question: the prompt, your answer against the right one, why, and where to learn more. */
function MistakeCard({ review, index }: { review: Reviewed; index: number }) {
  return (
    <li id={rowId(index)} tabIndex={-1} className="ph-mistake">
      <p className="ph-mistake-head">
        <span className="ph-mistake-num">Q{index + 1}</span>
        <span className="ph-mistake-tag">
          <Icon name="warning" size={14} /> Incorrect
        </span>
        <span className="ph-muted">{(review.responseMs / 1000).toFixed(1)}s</span>
      </p>
      <h3 className="ph-mistake-prompt">{review.prompt}</h3>
      <div className="ph-mistake-answers">
        <p className="ph-mistake-answer is-yours">
          <span className="ph-mistake-label">You said</span>
          <span className="ph-mistake-value">{review.chosen}</span>
        </p>
        <p className="ph-mistake-answer is-right">
          <span className="ph-mistake-label">Correct answer</span>
          <strong className="ph-mistake-value">{review.correctAnswer}</strong>
        </p>
      </div>
      {review.explanation && (
        <p className="ph-mistake-why">
          <span className="ph-mistake-why-label">Why</span>
          {review.explanation}
        </p>
      )}
      <LinkChips links={answerLinks(review.correctAnswer, review.source)} />
    </li>
  );
}

/** A correct answer, compact: number, prompt and answer; the explanation and links fold out. */
function CorrectRow({ review, index }: { review: Reviewed; index: number }) {
  const links = answerLinks(review.correctAnswer, review.source);
  return (
    <li id={rowId(index)} tabIndex={-1} className="ph-correct-row">
      <span className="ph-mistake-num">Q{index + 1}</span>
      <div className="ph-correct-body">
        <p className="ph-correct-prompt">{review.prompt}</p>
        <p className="ph-correct-answer">
          <span className="sr-only">Correct answer: </span>
          <strong>{review.correctAnswer}</strong>
          <span className="ph-muted"> · +{review.points} pts</span>
        </p>
        {(review.explanation || links.length > 0) && (
          <details className="ph-correct-more">
            <summary>Why?</summary>
            {review.explanation && <p className="ph-quiz-explanation">{review.explanation}</p>}
            <LinkChips links={links} />
          </details>
        )}
      </div>
    </li>
  );
}

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { Review } from "./domain";
import { FeedbackBanner } from "./ui/FeedbackBanner";
import { ErrorState, LoadingState } from "./ui/States";

export { EmptyState, Skeleton, StatusMessage } from "./ui/States";

export function useLoad<T>(load: () => Promise<T>, key: string | number = "") {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setData(undefined);
    setError("");
    load()
      .then((x) => {
        if (alive) setData(x);
      })
      .catch((e) => {
        if (alive) setError(String(e.message ?? e));
      });
    return () => {
      alive = false;
    };
    // The explicit key controls re-fetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);
  return { data, error, reload: () => setNonce((n) => n + 1) };
}
/** Error message with an optional "Try again" (unified look: ui/States ErrorState). */
export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return <ErrorState message={message} retry={retry} />;
}
/** Page-level loading state (unified look: ui/States LoadingState). */
export function Loading({ label }: { label?: string } = {}) {
  return <LoadingState label={label} />;
}
export function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online ? null : (
    <div className="offline-banner" role="status" aria-live="polite">
      <Icon name="warning" size={16} /> You’re offline. Local demo progress is available; account features need a
      connection.
    </div>
  );
}
/** Quiz answer feedback (unified look: ui/FeedbackBanner). */
export function Feedback({ review }: { review: Review }) {
  return (
    <FeedbackBanner
      className={`feedback-card ${review.correct ? "is-correct" : "is-incorrect"}`}
      outcome={review.correct ? "correct" : "incorrect"}
      points={review.points}
      correctAnswer={review.correctAnswer}
      yourAnswer={review.chosen}
    >
      <p>{review.explanation}</p>
      <a className="text-mint underline mt-3 inline-block" href={review.source} target="_blank" rel="noopener noreferrer">
        Source reference
      </a>
    </FeedbackBanner>
  );
}
export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

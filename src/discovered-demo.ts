// Demo build: countries discovered, computed from the device-local demo engines' stored rounds.
// Mirrors `public.arena_discovered()`: correct outcomes in rounds that were not abandoned.
import { capitalsDemo } from "./capitals-demo";
import { summarizeDiscovered, type Discovered } from "./discovered";
import { flagsDemo } from "./flags-demo";
import { recallDemo } from "./recall-demo";

/** Storage key of the quiz demo engine (`src/demo.ts`). Read-only here. */
const QUIZ_KEY = "atlas-demo-v1";

type StoredQuizSession = {
  status?: string;
  pool?: { id?: string; countryCode?: string | null }[];
  reviews?: { questionId?: string; correct?: boolean }[];
};

function quizCodes(): string[] {
  let sessions: StoredQuizSession[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(QUIZ_KEY) ?? "{}") as { sessions?: StoredQuizSession[] };
    sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
  } catch {
    return [];
  }
  return sessions
    .filter((session) => session.status !== "abandoned")
    .flatMap((session) => {
      const codeById = new Map((session.pool ?? []).map((question) => [question.id, question.countryCode]));
      return (session.reviews ?? [])
        .filter((review) => review.correct)
        .map((review) => codeById.get(review.questionId) ?? "")
        .filter(Boolean) as string[];
    });
}

export async function demoDiscovered(): Promise<Discovered> {
  const open = <T extends { state: string }>(sessions: T[]) => sessions.filter((session) => session.state !== "abandoned");
  return summarizeDiscovered({
    flags: open(flagsDemo.sessions()).flatMap((session) =>
      session.entries.filter((entry) => entry.outcome === "correct").map((entry) => entry.id)),
    capitals: open(capitalsDemo.sessions()).flatMap((session) =>
      session.entries.filter((entry) => entry.outcome === "correct").map((entry) => entry.countryCode)),
    recall: open(recallDemo.sessions()).flatMap((session) =>
      session.entries.filter((entry) => entry.foundAt).map((entry) => entry.code)),
    quiz: quizCodes(),
  });
}

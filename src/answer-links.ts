// "Learn more" links for a reviewed answer on the results screens (desktop and phone).
// Pure helpers: they only build URLs from the answer text the server already revealed after the round.
import alpha3CountryNames from "./alpha3-country-names.json";

export type AnswerLink = {
  kind: "atlas" | "learn" | "source";
  label: string;
  /** Internal route (atlas) or external URL (learn, source). */
  href: string;
  external: boolean;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const countryNames = new Map(
  Object.values(alpha3CountryNames as Record<string, string>).map((name) => [normalize(name), name]),
);

/** The atlas entry name when the answer is a country or territory the Explorer knows, else null. */
export function atlasName(answer: string): string | null {
  return countryNames.get(normalize(answer)) ?? null;
}

/** Explorer search link for a country answer (same path in the desktop and the phone app). */
export function atlasHref(answer: string): string | null {
  const name = atlasName(answer);
  return name ? `/explorer?${new URLSearchParams({ q: name }).toString()}` : null;
}

/** Wikipedia search for the answer; null for empty or purely numeric answers ("1,200 km", "1991"). */
export function learnMoreHref(answer: string): string | null {
  const text = answer.trim();
  if (!text || !/[a-zA-ZÀ-ɏ]{2,}/.test(text) || /^[\d\s.,%°+-]*(km|m|mi|million|billion)?$/i.test(text))
    return null;
  return `https://en.wikipedia.org/w/index.php?${new URLSearchParams({ search: text }).toString()}`;
}

/** Only http(s) source references are linked. */
export function safeSource(source: string | null | undefined): string | null {
  if (!source) return null;
  try {
    const url = new URL(source);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Links for one reviewed answer: the atlas entry, a "learn more" search and the question's source. */
export function answerLinks(correctAnswer: string, source?: string | null): AnswerLink[] {
  const links: AnswerLink[] = [];
  const atlas = atlasHref(correctAnswer);
  if (atlas) links.push({ kind: "atlas", label: "Open in atlas", href: atlas, external: false });
  const learn = learnMoreHref(correctAnswer);
  if (learn) links.push({ kind: "learn", label: `Learn about ${correctAnswer.trim()}`, href: learn, external: true });
  const sourceUrl = safeSource(source);
  if (sourceUrl) links.push({ kind: "source", label: "Source", href: sourceUrl, external: true });
  return links;
}

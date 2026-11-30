// "Countries discovered": shared type and pure helpers.
//
// A place counts as discovered once the player has answered it correctly at least once in Quiz, Flags,
// Capitals or Recall (a round that was not abandoned). Online, the server decides this in
// `public.arena_discovered()` (migration 20261126120000_discovered_places.sql); the demo derives the same
// union from the device-local demo engines (`src/discovered-demo.ts`).

export const DISCOVERED_DEFINITION =
  "Places you have answered correctly at least once in Quiz, Flags, Capitals or Recall.";

export type DiscoveredSource = "flags" | "capitals" | "recall" | "quiz";

export type Discovered = {
  /** ISO 3166-1 alpha-2 codes, sorted and distinct. */
  codes: string[];
  /** Distinct codes discovered through each game (a place can count in several games). */
  bySource: Record<DiscoveredSource, number>;
  /** Number of distinct codes (= codes.length). */
  total: number;
};

export type RegionTally = { discovered: number; total: number };

type Place = { code: string; region: string | null };

const ALPHA2 = /^[A-Z]{2}$/;

/** Builds a `Discovered` value from per-source code lists: keeps alpha-2 codes, de-duplicates and sorts. */
export function summarizeDiscovered(sources: Record<DiscoveredSource, Iterable<string>>): Discovered {
  const all = new Set<string>();
  const count = (codes: Iterable<string>) => {
    const own = new Set<string>();
    for (const code of codes) {
      if (!ALPHA2.test(code)) continue;
      own.add(code);
      all.add(code);
    }
    return own.size;
  };
  const bySource = {
    flags: count(sources.flags),
    capitals: count(sources.capitals),
    recall: count(sources.recall),
    quiz: count(sources.quiz),
  };
  const codes = [...all].sort();
  return { codes, bySource, total: codes.length };
}

/** How many of the given catalog places are discovered, optionally limited to one region. */
export function discoveredInRegion(
  codes: Iterable<string>,
  countries: readonly Place[],
  region?: string | null,
): RegionTally {
  const known = new Set(codes);
  const places = region ? countries.filter((country) => country.region === region) : countries;
  return {
    discovered: places.filter((country) => known.has(country.code)).length,
    total: places.length,
  };
}

/** Discovered / total per region, keyed by region name (places without a region are left out). */
export function discoveredByRegion(codes: Iterable<string>, countries: readonly Place[]): Map<string, RegionTally> {
  const known = new Set(codes);
  const tally = new Map<string, RegionTally>();
  for (const country of countries) {
    if (!country.region) continue;
    const row = tally.get(country.region) ?? { discovered: 0, total: 0 };
    row.total += 1;
    if (known.has(country.code)) row.discovered += 1;
    tally.set(country.region, row);
  }
  return tally;
}

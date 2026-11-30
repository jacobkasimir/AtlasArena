// Device-local XP ledger for the demo build (no Supabase configured).
// Mirrors private.award_xp(): one award per (source, round), the same rules from progression.ts and the same
// repeat rule (rounds of the same set on one UTC day). Demo XP never leaves this device.
import {
  XP_RULES_VERSION, type XpDetail, type XpDetails, type XpRoundResult, type XpSource, applyRepeatRule, repeatPercent,
} from "./progression";

const KEY = "atlas-demo-xp-v1";

export type DemoXpEntry = { source: XpSource; sessionId: string; setKey: string; amount: number; at: string; detail: XpDetail };

function read(): DemoXpEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as DemoXpEntry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: DemoXpEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(entries));
}

const utcDayStart = (now: Date) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

/**
 * Awards XP for a finished round once. Returns the stored award (also on a repeated call) or null when the round
 * earns nothing. `repeat` applies the repeat rule for `setKey`.
 */
export function demoAwardXp(
  source: XpSource, sessionId: string, setKey: string, round: XpRoundResult, repeat = true, now = new Date(),
): XpDetail | null {
  const entries = read();
  const existing = entries.find((entry) => entry.source === source && entry.sessionId === sessionId);
  if (existing) return existing.detail;
  if (round.base <= 0) return null;
  const since = utcDayStart(now);
  const roundsToday = repeat
    ? entries.filter((entry) => entry.source === source && entry.setKey === setKey && Date.parse(entry.at) >= since).length
    : 0;
  const amount = repeat ? applyRepeatRule(round.base, roundsToday) : round.base;
  if (amount <= 0) return null;
  const detail: XpDetail = {
    xp: amount, base: round.base, repeatPercent: repeat ? repeatPercent(roundsToday) : 100, roundsToday,
    rulesVersion: XP_RULES_VERSION, items: round.items,
  };
  entries.push({ source, sessionId, setKey, amount, at: now.toISOString(), detail });
  write(entries);
  return detail;
}

/** XP of one round, in the shape the server's results views use. */
export function demoXpFor(source: XpSource, sessionId: string): { xpGained: number; xpDetails: XpDetails } {
  const entry = read().find((item) => item.source === source && item.sessionId === sessionId);
  return entry ? { xpGained: entry.amount, xpDetails: { [source]: entry.detail } } : { xpGained: 0, xpDetails: {} };
}

/** Every award on this device, oldest first. */
export const demoXpEntries = () => read();

/** Total demo XP from the given sources (all sources when omitted), optionally since a time. */
export function demoXpTotal(sources?: XpSource[], since = 0) {
  return read()
    .filter((entry) => (!sources || sources.includes(entry.source)) && Date.parse(entry.at) >= since)
    .reduce((sum, entry) => sum + entry.amount, 0);
}

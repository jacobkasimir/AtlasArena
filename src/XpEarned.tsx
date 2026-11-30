// XP shown on results screens and the "How XP works" explanation.
// The server decides every amount (private.award_xp); this file only displays what it returned and the rules
// from progression.ts (XP_RULES and the level curve), which are kept in sync with the SQL by progression.test.ts.
import { Link } from "react-router-dom";
import {
  FIRST_LEVEL_XP, LEVEL_XP_GROWTH, MAX_LEVEL, XP_RULES, levelTable, totalXpForLevel,
  type XpDetail, type XpDetails, type XpItem, type XpSource,
} from "./progression";

const sourceNames: Record<XpSource | "all", string> = {
  quiz: "Quiz",
  daily: "Daily challenge",
  flags: "Flags",
  capitals: "Capitals",
  recall: "Recall",
  elimination: "Category Elimination",
  all: "All games",
};

const sourceOrder: XpSource[] = ["quiz", "daily", "flags", "capitals", "recall", "elimination"];

function ruleLabel(item: XpItem): string {
  const label = XP_RULES.find((rule) => rule.id === item.rule)?.label ?? item.rule;
  if (item.rule === "daily.streak" && item.count) return `${label} (${item.count} days)`;
  return item.count && item.count > 1 ? `${label} × ${item.count}` : label;
}

function ordinal(value: number): string {
  const rest = value % 100;
  if (rest >= 11 && rest <= 13) return `${value}th`;
  return `${value}${["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
}

function DetailLines({ detail }: { detail: XpDetail }) {
  return (
    <>
      {detail.items.map((item) => (
        <li key={item.rule} className="flex justify-between gap-3">
          <span>{ruleLabel(item)}</span>
          <span className="num">+{item.xp} XP</span>
        </li>
      ))}
      {detail.repeatPercent < 100 && (
        <li className="flex justify-between gap-3">
          <span>
            Same set, {ordinal(detail.roundsToday + 1)} round today: {detail.repeatPercent}% of {detail.base} XP
          </span>
          <span className="num">= {detail.xp} XP</span>
        </li>
      )}
    </>
  );
}

export type XpEarnedProps = {
  /** XP the server awarded for this round. Nothing is shown when it is not a number. */
  xpGained?: number | null;
  xpDetails?: XpDetails | null;
  /** Why a round earned nothing, e.g. "Random samples are practice and earn no XP." */
  noXpReason?: string;
};

/** Reason line for a Flags, Capitals or Recall round that earned nothing. */
export function roundNoXpReason(round: { ranked?: boolean | null; sampleSize?: number | null; size?: number | null }): string {
  if (round.sampleSize || round.size || round.ranked === false) return "Random samples are practice and earn no XP.";
  return "This round earned no XP.";
}

/** "+22 XP" with the breakdown the server returned and a link to the rules. */
export function XpEarned({ xpGained, xpDetails, noXpReason }: XpEarnedProps) {
  if (typeof xpGained !== "number") return null;
  const details = sourceOrder
    .map((source) => ({ source, detail: xpDetails?.[source] }))
    .filter((entry): entry is { source: XpSource; detail: XpDetail } => Boolean(entry.detail && entry.detail.xp > 0));
  return (
    <section className="xp-earned mt-3" aria-label="XP earned" data-testid="xp-earned">
      <p>
        <strong className="num">+{Math.max(0, xpGained).toLocaleString("en-US")} XP</strong>
        {xpGained <= 0 && <span className="muted"> · {noXpReason ?? "This round earned no XP."}</span>}
      </p>
      {xpGained > 0 && details.length > 0 && (
        <ul className="muted text-sm mt-1" aria-label="How this XP was earned">
          {details.map(({ source, detail }) => (
            <li key={source}>
              {details.length > 1 && <span className="eyebrow">{sourceNames[source]}</span>}
              <ul>
                <DetailLines detail={detail} />
              </ul>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm mt-1">
        <Link className="text-link" to="/statistics#xp-rules">How XP works</Link>
      </p>
    </section>
  );
}

/** Level milestones shown in the explanation (all levels up to 10, then every fifth up to 30). */
const levelRows = levelTable(30).filter((row) => row.level <= 10 || row.level % 5 === 0);

/** The full explanation: how levels work and every way to earn XP (XP_RULES). */
export function XpRules() {
  const groups = [...sourceOrder, "all" as const]
    .map((source) => ({ source, rules: XP_RULES.filter((rule) => rule.source === source) }))
    .filter((group) => group.rules.length > 0);
  return (
    <div className="xp-rules">
      <h3 className="font-bold mt-2 mb-1">Levels</h3>
      <p className="muted text-sm">
        Level 1 to 2 needs {FIRST_LEVEL_XP} XP. Every further level needs {LEVEL_XP_GROWTH} XP more than the one
        before, so each level takes a little longer. The highest level is {MAX_LEVEL} (
        {totalXpForLevel(MAX_LEVEL).toLocaleString("en-US")} XP).
      </p>
      <table className="w-full text-sm mt-2">
        <caption className="sr-only">XP needed per level</caption>
        <thead>
          <tr>
            <th scope="col" className="text-left">Level</th>
            <th scope="col" className="text-right">XP for this level</th>
            <th scope="col" className="text-right">Total XP</th>
          </tr>
        </thead>
        <tbody>
          {levelRows.map((row) => (
            <tr key={row.level}>
              <td>{row.level}</td>
              <td className="text-right num">{row.step.toLocaleString("en-US")}</td>
              <td className="text-right num">{row.total.toLocaleString("en-US")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {groups.map((group) => (
        <div key={group.source}>
          <h3 className="font-bold mt-4 mb-1">{sourceNames[group.source]}</h3>
          <dl className="text-sm">
            {group.rules.map((rule) => (
              <div key={rule.id} className="py-1 border-b border-line/15">
                <dt className="flex justify-between gap-3">
                  <span>{rule.label}</span>
                  <strong className="num">{rule.amount}</strong>
                </dt>
                <dd className="muted">{rule.condition}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

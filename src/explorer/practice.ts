// Practise links from Explorer into the Flags and Capitals setup screens.
//
// The setup screens read a setup from URL parameters and ignore the remembered setup as soon as the URL has any
// parameter (`initialChoice` in src/game-setup.tsx). So the links carry the player's remembered choices
// (mode, catalog, time limit, survival) themselves and only replace what Explorer is about: the region or the
// one place. The setup screen still validates every value and nothing starts until the player presses Start.
import { loadSetup } from "../prefs";

export type PractiseGame = "flags" | "capitals";

export const defaultPractiseModes: Record<PractiseGame, string> = {
  flags: "flag_to_country",
  capitals: "country_to_capital",
};

export type PractiseTarget = { region: string } | { place: string };

const LIMITS = new Set(["300", "600", "900", "1200"]);

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Builds `/flags?…` or `/capitals?…` from a remembered setup (pure; `saved` is what `loadSetup` returned). */
export function practiseUrl(game: PractiseGame, target: PractiseTarget, saved: Record<string, unknown> = {}) {
  const params = new URLSearchParams();
  params.set("mode", text(saved.mode) ?? defaultPractiseModes[game]);
  const scope = text(saved.scope);
  if (scope === "un" || scope === "all") params.set("scope", scope);

  if ("region" in target) {
    // A region round: keep a remembered "all" / "well-known only", never a stale manual pick. Without a remembered
    // pool the game's own default applies.
    if (saved.pool === "easy" || saved.pool === "all") params.set("pool", saved.pool);
    else if (saved.pool === "manual") params.set("pool", "all");
    params.set("region", target.region);
    const survival = saved.survival === true || saved.survival === "1" || saved.survival === "true";
    const limit = saved.limit == null ? null : String(saved.limit);
    if (survival) params.set("survival", "1");
    else if (limit && LIMITS.has(limit)) params.set("limit", limit);
  } else {
    // One place: a manual pick, the whole (single-entry) set, no time limit.
    params.set("pool", "manual");
    params.set("picks", target.place);
  }
  return `/${game}?${params}`;
}

/** Same as `practiseUrl`, reading the remembered setup from this device (empty when remembering is off). */
export function practiseLink(game: PractiseGame, target: PractiseTarget) {
  return practiseUrl(game, target, loadSetup(game));
}

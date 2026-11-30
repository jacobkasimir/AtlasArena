// Explorer: a read-only browsing atlas. Search + list are the complete keyboard / screen-reader path; the world
// map (lazy chunk, src/explorer/WorldMap.tsx) is a pointer enhancement. Not a game: no questions, no scoring,
// no sessions (Map Challenge stays deferred).
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { ErrorBox, Loading, useLoad } from "./components";
import type { ExplorerCountry } from "./domain";
import alpha3CountryNames from "./alpha3-country-names.json";
import { DISCOVERED_DEFINITION, discoveredByRegion, type Discovered } from "./discovered";
import { EmptyState, ErrorState, LoadingState, ProgressBar } from "./ui";
import { practiseLink } from "./explorer/practice";
import "./styles/explorer.css";

const WorldMap = lazy(() => import("./explorer/WorldMap"));
const OVERLAY_QUERY = "(max-width: 1099px)";

const PAGE_SIZE = 24;
const PRACTICE_QUESTION_COUNT = 4;
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const numberFormat = new Intl.NumberFormat("en-US");
const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
type SortOrder = "name" | "region" | "population" | "area";
const sortLabels: Record<SortOrder, string> = { name: "Name", region: "Region", population: "Population", area: "Area" };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function displayText(value: string | null | undefined) {
  return value?.trim() || "Not available";
}

function getHttpsUrl(value: string | null | undefined, hosts?: string[]) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (hosts && !hosts.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) return null;
    return url.href;
  } catch { return null; }
}

function getFlagCandidates(country: ExplorerCountry) {
  const code = country.code.trim().toUpperCase();
  const localFlag = country.catalogKind !== "non_iso" && /^[A-Z]{2}$/.test(code) ? `/flags/${code.toLowerCase()}.svg` : null;
  const remoteFlags = [country.flagSvgUrl, country.flagPngUrl]
    .map(value => getHttpsUrl(value, ["flags.restcountries.com"]))
    .filter((value): value is string => Boolean(value));
  return [...new Set([...(localFlag ? [localFlag] : []), ...remoteFlags])];
}

const isUnMember = (country: ExplorerCountry) =>
  Boolean(country.memberships?.some(item => item.member && /united[ _]nations|^un$/i.test(item.name)));

function CountryFlag({ country, eager = false, priority = false, size = "card" }: {
  country: ExplorerCountry; eager?: boolean; priority?: boolean; size?: "card" | "hero";
}) {
  const candidates = getFlagCandidates(country);
  const [candidateIndex, setCandidateIndex] = useState(0);
  useEffect(() => setCandidateIndex(0), [candidates.join("|")]);
  const url = candidates[candidateIndex];
  return (
    <span className={`explorer-flag is-${size}`}>
      {url ? (
        <img
          src={url}
          alt={`Flag of ${country.name}`}
          {...({ fetchpriority: priority ? "high" : "auto" } as Record<string, string>)}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setCandidateIndex(index => index + 1)}
        />
      ) : country.flagEmoji ? (
        <span className="explorer-flag-emoji" role="img" aria-label={`Flag of ${country.name}`}>{country.flagEmoji}</span>
      ) : (
        <span className="explorer-flag-missing" aria-label={`Flag unavailable for ${country.name}`}>No flag</span>
      )}
    </span>
  );
}

function CountryCard({ country, eagerFlag, selected, discovered, onOpen, onHighlight }: {
  country: ExplorerCountry;
  eagerFlag: boolean;
  selected: boolean;
  discovered: boolean;
  onOpen: () => void;
  onHighlight: (code: string | null) => void;
}) {
  return (
    <button
      type="button"
      className={`explorer-card country-card${selected ? " is-selected" : ""}${discovered ? " is-discovered" : ""}`}
      onClick={onOpen}
      onFocus={() => onHighlight(country.code)}
      onBlur={() => onHighlight(null)}
      onMouseEnter={() => onHighlight(country.code)}
      onMouseLeave={() => onHighlight(null)}
      aria-label={`${country.name} – show details${discovered ? " (discovered)" : ""}`}
    >
      <CountryFlag country={country} eager={eagerFlag} priority={eagerFlag} />
      <span className="explorer-card-body">
        <span className="explorer-card-region">{displayText(country.region)}</span>
        <span className="explorer-card-name">{country.name}</span>
        <span className="explorer-card-facts">
          <span><Icon name="capital" size={14} /> {displayText(country.capital)}</span>
          {country.population != null && Number.isFinite(country.population) && (
            <span><Icon name="users" size={14} /> {compactFormat.format(country.population)}</span>
          )}
        </span>
      </span>
      {discovered && (
        <span className="explorer-card-discovered" aria-hidden="true">
          <Icon name="check" size={12} /> Discovered
        </span>
      )}
      <span className="explorer-card-code" aria-hidden="true">{country.catalogKind === "non_iso" ? "—" : country.code}</span>
    </button>
  );
}

function Fact({ label, value, icon }: { label: string; value: string; icon: IconName }) {
  return (
    <div className="explorer-fact">
      <span className="explorer-fact-icon" aria-hidden="true"><Icon name={icon} size={18} /></span>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Matches a media query; false where matchMedia is unavailable (tests, old browsers). */
function useMediaQuery(query: string) {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [query]);
  return matches;
}

/** Keeps the list usable when the map chunk cannot be loaded (offline before it was cached). */
class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <ErrorState
          title="The map could not be loaded"
          message="You can still find every place with the search and the list below. Reload the page to try again."
        />
      );
    }
    return this.props.children;
  }
}

function CountryDetail({ country, countriesByAlpha3, overlay, onMap, discovered, onClose, onOpen, onStep, position }: {
  country: ExplorerCountry;
  countriesByAlpha3: Map<string, ExplorerCountry>;
  /** Narrow screens: the panel covers the page and behaves as a modal dialog. */
  overlay: boolean;
  /** null = map not loaded (yet); false = this place has no shape on the map. */
  onMap: boolean | null;
  discovered: boolean | null;
  onClose: () => void;
  onOpen: (code: string) => void;
  onStep: (delta: number) => void;
  position: { index: number; total: number };
}) {
  const panelRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const actions = useRef({ onClose, onStep, overlay });
  actions.current = { onClose, onStep, overlay };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { onClose, onStep, overlay } = actions.current;
      const target = event.target instanceof Node ? event.target : null;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      const inside = Boolean(target && panelRef.current?.contains(target)) || !target || target === document.body;
      if (event.key === "Escape" && !typing) onClose();
      else if (event.key === "ArrowRight" && !typing && (inside || overlay)) onStep(1);
      else if (event.key === "ArrowLeft" && !typing && (inside || overlay)) onStep(-1);
      else if (event.key === "Tab" && overlay) {
        const focusable = panelRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]");
        if (!focusable?.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!overlay) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [overlay]);

  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
    titleRef.current?.focus({ preventScroll: !overlay });
  }, [country.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const questionCount = country.practiceQuestionCount;
  const availabilityKnown = typeof questionCount === "number" && Number.isFinite(questionCount);
  const canPractice = availabilityKnown && questionCount >= PRACTICE_QUESTION_COUNT;
  const wikipediaUrl = getHttpsUrl(country.wikipediaUrl, ["wikipedia.org"]);
  const googleMapsUrl = getHttpsUrl(country.googleMapsUrl, ["google.com", "goo.gl", "maps.app.goo.gl"]);
  const nonIsoEntry = country.catalogKind === "non_iso";
  const practiceParams = new URLSearchParams({ mode: "practice", country: country.code, difficulty: country.difficulty });
  const translations = Object.entries(country.translations ?? {}).filter(([, name]) => name.trim());
  const hasMembershipData = Boolean(country.memberships?.length);
  const memberships = (country.memberships ?? []).filter(item => item.member);
  const borders = country.borders;
  const facts = [
    { icon: "capital" as const, label: "Capital", value: displayText(country.capital) },
    { icon: "users" as const, label: "Population", value: country.population != null && Number.isFinite(country.population) ? numberFormat.format(country.population) : "" },
    { icon: "ruler" as const, label: "Area", value: country.areaKm2 != null && Number.isFinite(country.areaKm2) ? `${numberFormat.format(country.areaKm2)} km²` : "" },
    { icon: "languages" as const, label: "Languages", value: country.languages?.length ? country.languages.join(", ") : "" },
    { icon: "coins" as const, label: "Currency", value: "" },
    { icon: "phone" as const, label: "Calling code", value: country.callingCodes?.length ? country.callingCodes.join(", ") : "" },
  ];
  const currencies = country.currencies?.length
    ? country.currencies.map(item => [item.name, item.symbol].filter(Boolean).join(" ")).join(", ")
    : displayText(country.currency);
  facts[4].value = currencies === "Not available" ? "" : currencies;
  const shownFacts = facts.filter((fact, index) => index === 0 || fact.value);

  const panel = (
    <section
      ref={panelRef}
      className={`explorer-detail${overlay ? " is-overlay" : ""}`}
      role={overlay ? "dialog" : "region"}
      aria-modal={overlay ? true : undefined}
      aria-labelledby="explorer-detail-title"
    >
      <header className="explorer-detail-top">
        <div className="explorer-detail-nav">
          <button type="button" className="explorer-icon-button" aria-label="Previous place" disabled={position.index <= 0} onClick={() => onStep(-1)}>‹</button>
          <span className="num">{position.index + 1} / {position.total}</span>
          <button type="button" className="explorer-icon-button" aria-label="Next place" disabled={position.index >= position.total - 1} onClick={() => onStep(1)}>›</button>
        </div>
        <button type="button" className="explorer-icon-button" aria-label="Close details" onClick={onClose}>×</button>
      </header>

      <div className="explorer-detail-hero">
        <CountryFlag country={country} eager size="hero" />
        <div className="min-w-0">
          <p className="eyebrow">{displayText(country.region)}{country.catalogKind !== "non_iso" ? ` · ${country.code}${country.codeAlpha3 ? ` / ${country.codeAlpha3}` : ""}` : ""}</p>
          <h2 id="explorer-detail-title" ref={titleRef} tabIndex={-1} className="explorer-detail-name">{country.name}</h2>
          {country.officialName && country.officialName !== country.name && <p className="muted">{country.officialName}</p>}
          <div className="explorer-badges">
            {discovered && <span className="explorer-badge is-discovered"><Icon name="check" size={12} /> Discovered</span>}
            {isUnMember(country) && <span className="explorer-badge is-un">UN member</span>}
            {nonIsoEntry && <span className="explorer-badge">No official ISO code</span>}
            {onMap === false && <span className="explorer-badge is-offmap">Not on the map</span>}
            <span className="explorer-badge">Difficulty: {country.difficulty}</span>
          </div>
          {onMap === false && (
            <p className="muted text-xs mt-2">This place is too small for the map data or is drawn as part of another country.</p>
          )}
        </div>
      </div>

      <dl className="explorer-facts">
        {shownFacts.map((fact) => <Fact key={fact.label} {...fact} />)}
      </dl>

      <section className="explorer-detail-section">
        <h3>Neighbouring countries</h3>
        {borders == null ? <p className="muted">Border data not available</p> : borders.length === 0 ? <p className="muted">No land borders</p> : (
          <ul className="explorer-neighbors">
            {borders.map((rawCode, index) => {
              const code = rawCode.trim().toUpperCase();
              const neighbor = countriesByAlpha3.get(code);
              const knownName = alpha3CountryNames[code as keyof typeof alpha3CountryNames];
              return (
                <li key={`${code}-${index}`}>
                  {neighbor ? (
                    <button type="button" className="explorer-neighbor" onClick={() => onOpen(neighbor.code)} aria-label={`Show ${neighbor.name} (${code})`}>
                      <CountryFlag country={neighbor} /> {neighbor.name}
                    </button>
                  ) : <span className="explorer-neighbor is-static">{knownName ? `${knownName} (${rawCode})` : rawCode}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {translations.length > 0 && (
        <section className="explorer-detail-section">
          <h3>Names in other languages</h3>
          <ul className="explorer-chip-list">
            {translations.map(([language, name]) => <li key={language}><b>{language}</b> {name}</li>)}
          </ul>
        </section>
      )}

      {hasMembershipData && (
        <section className="explorer-detail-section">
          <h3>Memberships</h3>
          {memberships.length ? (
            <ul className="explorer-chip-list">{memberships.map(item => <li key={item.name}>{item.name.replaceAll("_", " ")}</li>)}</ul>
          ) : <p className="muted">No memberships listed in source</p>}
        </section>
      )}

      <section className="explorer-detail-section">
        <h3>The flag</h3>
        <p>{displayText(country.flag)}</p>
        {country.topLevelDomains?.length ? <p className="muted text-sm mt-2">Internet domain: {country.topLevelDomains.join(", ")}</p> : null}
        <div className="explorer-source-links">
          {wikipediaUrl && <a href={wikipediaUrl} target="_blank" rel="noopener noreferrer">Wikipedia <span aria-hidden="true">↗</span></a>}
          {googleMapsUrl && <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps <span aria-hidden="true">↗</span></a>}
        </div>
        <p className="muted text-xs mt-3">Catalog values and imported links have not been independently verified. Population and membership data may refer to different source dates.</p>
        {nonIsoEntry && <p className="explorer-neutral-note">This entry uses an internal catalog identifier. Its inclusion does not express a position on sovereignty or international recognition.</p>}
      </section>

      <footer className="explorer-detail-actions">
        <h3 className="explorer-actions-title">Practise</h3>
        <div className="explorer-action-row">
          {canPractice ? (
            <Link className="primary" to={`/quiz?${practiceParams.toString()}`}>Practice this place <span aria-hidden="true">→</span></Link>
          ) : (
            <p className="muted text-xs explorer-practice-note">
              {availabilityKnown ? `Practice needs ${PRACTICE_QUESTION_COUNT} published questions at this difficulty; ${questionCount} available.` : "Practice availability is not available."}
            </p>
          )}
          {!nonIsoEntry && <>
            <Link className="secondary" to={practiseLink("flags", { place: country.code })}>Flag of {country.name}</Link>
            <Link className="secondary" to={practiseLink("capitals", { place: country.code })}>Capital of {country.name}</Link>
          </>}
        </div>
        {country.region && (
          <div className="explorer-action-row">
            <Link className="secondary" to={practiseLink("flags", { region: country.region })}>Flags of {country.region}</Link>
            <Link className="secondary" to={practiseLink("capitals", { region: country.region })}>Capitals of {country.region}</Link>
          </div>
        )}
      </footer>
    </section>
  );

  if (!overlay) return panel;
  return (
    <div className="explorer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      {panel}
    </div>
  );
}

function DiscoveryPanel({ countries, discovered, region, notOnMap }: {
  countries: ExplorerCountry[];
  discovered: Discovered | null;
  region: string;
  notOnMap: number | null;
}) {
  const known = useMemo(() => new Set(discovered?.codes ?? []), [discovered]);
  const tally = useMemo(() => discoveredByRegion(known, countries), [known, countries]);
  const rows = [...tally].sort((a, b) => collator.compare(a[0], b[0]));
  const total = countries.filter(country => known.has(country.code)).length;
  return (
    <section className="explorer-discovery card" aria-labelledby="explorer-discovery-title">
      <p className="eyebrow">YOUR ATLAS</p>
      <h2 id="explorer-discovery-title" className="explorer-discovery-title">
        {region === "all" ? "Pick a place to explore" : region}
      </h2>
      <p className="muted text-sm mt-1">Select a place on the map or in the list to see its flag, capital, neighbours and more.</p>

      {discovered && (
        <>
          <p className="explorer-discovery-total mt-4">
            <strong className="num">{total}</strong> of <span className="num">{countries.length}</span> places discovered
          </p>
          <ul className="explorer-discovery-list" aria-label="Discovered places by region">
            {rows.map(([name, row]) => (
              <li key={name} className={region === name ? "is-current" : undefined}>
                <ProgressBar
                  value={row.discovered}
                  max={row.total}
                  label={name}
                  valueText={`${row.discovered} of ${row.total} discovered`}
                  size="sm"
                  variant={region === name ? "tone" : "brand"}
                />
              </li>
            ))}
          </ul>
          <p className="muted text-xs mt-3">{DISCOVERED_DEFINITION}</p>
        </>
      )}

      {region !== "all" && (
        <div className="explorer-discovery-actions">
          <h3 className="explorer-actions-title">Practise this region</h3>
          <Link className="secondary" to={practiseLink("flags", { region })}>Flags of {region}</Link>
          <Link className="secondary" to={practiseLink("capitals", { region })}>Capitals of {region}</Link>
        </div>
      )}
      {notOnMap != null && notOnMap > 0 && (
        <p className="muted text-xs mt-3">{notOnMap} {notOnMap === 1 ? "place is" : "places are"} not on the map – find them in the list.</p>
      )}
    </section>
  );
}

function MapLegend({ discovered, region }: { discovered: boolean; region: string }) {
  return (
    <ul className="explorer-map-legend" aria-label="Map legend">
      {discovered && <li><span className="explorer-swatch is-discovered" aria-hidden="true" /> Discovered</li>}
      <li><span className="explorer-swatch is-place" aria-hidden="true" /> {discovered ? "Not discovered yet" : "Place in the atlas"}</li>
      <li><span className="explorer-swatch is-selected" aria-hidden="true" /> Selected</li>
      <li><span className="explorer-swatch is-neighbour" aria-hidden="true" /> Neighbour</li>
      {region !== "all" && <li><span className="explorer-swatch is-dimmed" aria-hidden="true" /> Other regions</li>}
      <li><span className="explorer-swatch is-dot" aria-hidden="true" /> Small place</li>
    </ul>
  );
}

function pageNumbers(currentPage: number, pageCount: number) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(pageCount - 1, currentPage + 1);
  return [1, ...(start > 2 ? ["start-gap"] : []), ...Array.from({ length: end - start + 1 }, (_, index) => start + index), ...(end < pageCount - 1 ? ["end-gap"] : []), pageCount] as (number | string)[];
}

function ExplorerPagination({ currentPage, pageCount, onPage, position, navRef }: {
  currentPage: number; pageCount: number; onPage: (page: number) => void; position: "top" | "bottom"; navRef: (node: HTMLElement | null) => void;
}) {
  const pages = pageNumbers(currentPage, pageCount);
  return <nav ref={navRef} tabIndex={-1} className={`explorer-pagination explorer-pagination-${position}`} aria-label={`${position} catalog pagination`}>
    <button type="button" className="secondary explorer-page-arrow" aria-label="Previous page" disabled={currentPage === 1} onClick={() => onPage(currentPage - 1)}>← Previous</button>
    <div className="explorer-page-list" aria-label={`Page ${currentPage} of ${pageCount}`}>
      {pages.map(page => typeof page === "number"
        ? <button type="button" className={`explorer-page-number ${page === currentPage ? "is-current" : ""}`} aria-label={`Page ${page}`} aria-current={page === currentPage ? "page" : undefined} key={page} onClick={() => onPage(page)}>{page}</button>
        : <span className="explorer-page-ellipsis" aria-hidden="true" key={page}>…</span>)}
    </div>
    <button type="button" className="secondary explorer-page-arrow" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => onPage(currentPage + 1)}>Next →</button>
  </nav>;
}

export default function Explorer() {
  const { data, error, reload } = useLoad<ExplorerCountry[]>(() => api.explore() as Promise<ExplorerCountry[]>);
  const [searchParams, setSearchParams] = useSearchParams();
  const queryParam = searchParams.get("q") ?? "";
  const openCode = searchParams.get("place");
  const [search, setSearch] = useState(queryParam);
  const [region, setRegion] = useState("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("name");
  const [page, setPage] = useState(1);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [onMapCodes, setOnMapCodes] = useState<Set<string> | null>(null);
  const [discovered, setDiscovered] = useState<Discovered | null>(null);
  const overlay = useMediaQuery(OVERLAY_QUERY);
  const topPaginationRef = useRef<HTMLElement | null>(null);
  const bottomPaginationRef = useRef<HTMLElement | null>(null);
  const lastQueryParam = useRef(queryParam);
  const returnFocus = useRef<HTMLElement | null>(null);

  // Discovered places (server / demo). Hidden when unavailable, e.g. signed out or offline.
  useEffect(() => {
    let alive = true;
    if (typeof api.discovered !== "function") return;
    api.discovered().then(
      value => { if (alive && value && Array.isArray(value.codes)) setDiscovered(value); },
      () => { if (alive) setDiscovered(null); },
    );
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (queryParam === lastQueryParam.current) return;
    lastQueryParam.current = queryParam;
    setSearch(queryParam);
    setRegion("all");
    setPage(1);
  }, [queryParam]);

  const countriesByAlpha3 = useMemo(() => {
    const entries = new Map<string, ExplorerCountry>();
    for (const country of data ?? []) {
      const code = country.codeAlpha3?.trim().toUpperCase();
      if (code) entries.set(code, country);
    }
    return entries;
  }, [data]);

  const regions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const country of data ?? []) if (country.region) counts.set(country.region, (counts.get(country.region) ?? 0) + 1);
    return [...counts].sort((a, b) => collator.compare(a[0], b[0]));
  }, [data]);

  const discoveredCodes = useMemo(() => (discovered ? new Set(discovered.codes) : null), [discovered]);
  const regionTally = useMemo(() => discoveredByRegion(discoveredCodes ?? [], data ?? []), [discoveredCodes, data]);

  const filtered = useMemo(() => {
    const query = normalize(search);
    const countries = data ?? [];
    const exactCodeMatches = query ? countries.filter(country =>
      normalize(country.code) === query || normalize(country.codeAlpha3 ?? "") === query
    ) : [];
    const searchPool = exactCodeMatches.length ? exactCodeMatches : countries;
    const number = (value: number | null | undefined) => (value != null && Number.isFinite(value) ? value : -1);
    return searchPool.filter(country => {
      const searchable = normalize([
        country.name, country.officialName, country.capital, country.code,
        country.codeAlpha3 ?? "",
        ...(country.languages ?? []), ...Object.values(country.translations ?? {}),
        ...(country.currencies ?? []).flatMap(currency => [currency.name, currency.code ?? ""]),
      ].filter(Boolean).join(" "));
      return (region === "all" || country.region === region) && (!query || searchable.includes(query));
    }).sort((a, b) =>
      sortOrder === "region" ? collator.compare(a.region, b.region) || collator.compare(a.name, b.name)
      : sortOrder === "population" ? number(b.population) - number(a.population) || collator.compare(a.name, b.name)
      : sortOrder === "area" ? number(b.areaKm2) - number(a.areaKm2) || collator.compare(a.name, b.name)
      : collator.compare(a.name, b.name));
  }, [data, search, region, sortOrder]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(offset, offset + PAGE_SIZE);
  const hasFilters = search.trim() !== "" || region !== "all";
  const opened = openCode ? (data ?? []).find(country => country.code === openCode) : undefined;
  const openedIndex = opened ? filtered.indexOf(opened) : -1;
  const unMembers = (data ?? []).filter(isUnMember).length;
  const neighbours = useMemo(() => (opened?.borders ?? [])
    .map(code => countriesByAlpha3.get(code.trim().toUpperCase())?.code)
    .filter((code): code is string => Boolean(code)), [opened, countriesByAlpha3]);
  const notOnMap = onMapCodes && data ? data.filter(country => !onMapCodes.has(country.code)).length : null;
  const handleMapReady = useCallback((codes: Set<string>) => setOnMapCodes(codes), []);

  function open(code: string | null) {
    const next = new URLSearchParams(searchParams);
    if (code) {
      if (!openCode) returnFocus.current = document.activeElement as HTMLElement;
      next.set("place", code);
    } else next.delete("place");
    setSearchParams(next, { replace: Boolean(openCode && code) });
    if (!code) window.setTimeout(() => returnFocus.current?.focus(), 0);
  }
  // Selecting on the map also moves the list to the page that holds the place (when it is in the list).
  function selectFromMap(code: string) {
    const index = filtered.findIndex(country => country.code === code);
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE) + 1);
    open(code);
  }
  function step(delta: number) {
    if (openedIndex < 0) return;
    const target = filtered[openedIndex + delta];
    if (!target) return;
    open(target.code);
    const targetPage = Math.floor((openedIndex + delta) / PAGE_SIZE) + 1;
    if (targetPage !== currentPage) setPage(targetPage);
  }
  function chooseRegion(name: string) { setRegion(name); setPage(1); }
  function clearFilters() { setSearch(""); setRegion("all"); setPage(1); }
  function changePage(nextPage: number, position: "top" | "bottom") {
    setPage(Math.max(1, Math.min(nextPage, pageCount)));
    requestAnimationFrame(() => {
      const nav = position === "top" ? topPaginationRef.current : bottomPaginationRef.current;
      nav?.scrollIntoView({ block: "nearest", behavior: "auto" });
      requestAnimationFrame(() => nav?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({ preventScroll: true }));
    });
  }

  if (!data) return error ? <ErrorBox message={error} retry={reload} /> : <Loading label="Loading the atlas…" />;

  const totalDiscovered = discoveredCodes ? data.filter(country => discoveredCodes.has(country.code)).length : 0;

  return <div className="explorer-shell tone-explorer">
    <header className="explorer-hero">
      <div>
        <p className="eyebrow">WORLD EXPLORER</p>
        <h1 tabIndex={-1} className="heading mt-2">Every place has a story.</h1>
        <p className="muted mt-3">Browse every country and territory in the atlas – on the map or in the list. Open a place to learn about its flag, capital and neighbours, then practise it in the games.</p>
      </div>
      <dl className="explorer-stats">
        <div><dt>Places</dt><dd className="num">{data.length}</dd></div>
        <div><dt>Regions</dt><dd className="num">{regions.length}</dd></div>
        {unMembers > 0 && <div><dt>UN members</dt><dd className="num">{unMembers}</dd></div>}
        {discoveredCodes && <div><dt>Discovered</dt><dd className="num">{totalDiscovered}</dd></div>}
      </dl>
    </header>

    <section className="explorer-filters card mt-6" aria-label="Filter the world catalog">
      <div className="explorer-search-row">
        <label className="explorer-search">
          <span className="sr-only">Find a place or capital</span>
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={search} placeholder="Try Canada, Ottawa, or CA…" autoComplete="off"
            onChange={event => { setSearch(event.target.value); setPage(1); }} />
        </label>
        <div className="segmented explorer-sort" role="group" aria-label="Sort places">
          {(Object.keys(sortLabels) as SortOrder[]).map(order => (
            <button key={order} type="button" aria-pressed={sortOrder === order} aria-label={`Sort by ${sortLabels[order].toLowerCase()}`}
              onClick={() => { setSortOrder(order); setPage(1); }}>{sortLabels[order]}</button>
          ))}
        </div>
      </div>
      <div className="chips mt-4" role="group" aria-label="Region">
        <button type="button" className="chip" aria-pressed={region === "all"} onClick={() => chooseRegion("all")}>
          All regions <span>{data.length}</span>
        </button>
        {regions.map(([name, count]) => {
          const row = regionTally.get(name);
          return (
            <button key={name} type="button" className="chip" aria-pressed={region === name} onClick={() => chooseRegion(name)}
              aria-label={discoveredCodes && row ? `${name}, ${row.discovered} of ${count} discovered` : `${name}, ${count} places`}>
              {name} <span>{discoveredCodes && row ? `${row.discovered}/${count}` : count}</span>
            </button>
          );
        })}
      </div>
    </section>

    <div className={`explorer-layout${opened ? " has-detail" : ""}`}>
      <section className="explorer-map-section card" aria-labelledby="explorer-map-title">
        <div className="explorer-map-head">
          <h2 id="explorer-map-title" className="explorer-section-title">World map</h2>
          <MapLegend discovered={Boolean(discoveredCodes)} region={region} />
        </div>
        <MapBoundary>
          <Suspense fallback={<LoadingState label="Loading the map…" compact />}>
            <WorldMap
              places={data}
              selected={opened?.code ?? null}
              highlighted={highlighted}
              region={region}
              discovered={discoveredCodes}
              neighbours={neighbours}
              onSelect={selectFromMap}
              onReady={handleMapReady}
            />
          </Suspense>
        </MapBoundary>
        <p className="explorer-map-caption">
          Borders simplified. Map data: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> (public domain).
          Borders do not imply any political position. Drag to pan, use the wheel or the buttons to zoom.
        </p>
      </section>

      <aside className="explorer-aside" aria-label="Place details">
        {opened ? (
          <CountryDetail
            country={opened}
            countriesByAlpha3={countriesByAlpha3}
            overlay={overlay}
            onMap={onMapCodes ? onMapCodes.has(opened.code) : null}
            discovered={discoveredCodes ? discoveredCodes.has(opened.code) : null}
            onClose={() => open(null)}
            onOpen={code => open(code)}
            onStep={step}
            position={openedIndex < 0 ? { index: 0, total: 1 } : { index: openedIndex, total: filtered.length }}
          />
        ) : (
          <DiscoveryPanel countries={data} discovered={discovered} region={region} notOnMap={notOnMap} />
        )}
      </aside>

      <section className="explorer-list" aria-labelledby="explorer-list-title">
        <h2 id="explorer-list-title" className="sr-only">Places</h2>
        <div className="explorer-meta">
          <p className="muted" role="status">{filtered.length === 0 ? `0 of ${data.length} places` : `Showing ${offset + 1}–${offset + visible.length} of ${filtered.length} places`}</p>
          {hasFilters && <button type="button" className="text-button" onClick={clearFilters}>Clear filters</button>}
        </div>

        {pageCount > 1 && <ExplorerPagination currentPage={currentPage} pageCount={pageCount} onPage={next => changePage(next, "top")} position="top" navRef={node => { topPaginationRef.current = node; }} />}

        {!filtered.length && (
          <EmptyState
            icon="search"
            title={data.length ? "No places match those filters" : "The catalog is empty"}
            action={hasFilters ? <button type="button" className="secondary" onClick={clearFilters}>Show all places</button> : undefined}
          >
            {data.length ? "Try another name or choose a different region." : "No catalog entries were returned by the backend."}
          </EmptyState>
        )}

        <div className="explorer-grid">
          {visible.map((country, index) => (
            <CountryCard
              key={country.code}
              country={country}
              eagerFlag={index === 0}
              selected={country.code === opened?.code}
              discovered={Boolean(discoveredCodes?.has(country.code))}
              onOpen={() => open(country.code)}
              onHighlight={setHighlighted}
            />
          ))}
        </div>

        {pageCount > 1 && <ExplorerPagination currentPage={currentPage} pageCount={pageCount} onPage={next => changePage(next, "bottom")} position="bottom" navRef={node => { bottomPaginationRef.current = node; }} />}
        <p className="muted text-xs mt-8">Catalog entries can be explored without published quiz questions. Practice is offered only when enough matching questions are available.</p>
      </section>
    </div>
  </div>;
}

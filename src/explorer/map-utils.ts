// Pure helpers for the Explorer world map: projection, code mapping and view (zoom / pan) maths.
// The map is a read-only browsing aid – no questions, scoring or sessions live here.

/** One country shape from src/explorer/world-map.json (built by scripts/build-world-map.mjs). */
export type MapFeature = {
  /** ISO 3166-1 numeric code, or null for Natural Earth shapes without one (Kosovo, N. Cyprus, …). */
  id: string | null;
  a2: string | null;
  a3: string | null;
  /** Natural Earth name (English). */
  name: string;
  /** SVG path in map units. */
  d: string;
  /** Marker / label point (centroid of the largest shape). */
  c: [number, number];
  /** Bounds of the main shapes [x0, y0, x1, y1] (far-away islands left out). */
  b: [number, number, number, number];
  /** Too small to click as a shape: drawn as a dot. */
  small?: boolean;
};

export type WorldMapData = {
  source: string;
  projection: string;
  transform: { k: number; x0: number; y0: number };
  width: number;
  height: number;
  features: MapFeature[];
};

export type Bounds = [number, number, number, number];
export type View = { x: number; y: number; w: number; h: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;

// --- Projection -----------------------------------------------------------------------------------------
// Equal Earth (Šavrič, Patterson & Jenny 2018). Keep identical to scripts/build-world-map.mjs.
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;

/** Equal Earth for a unit sphere; y grows downwards (SVG). */
export function equalEarth(lon: number, lat: number): [number, number] {
  const lambda = (lon * Math.PI) / 180;
  const theta = Math.asin(M * Math.sin((lat * Math.PI) / 180));
  const t2 = theta * theta, t6 = t2 * t2 * t2;
  const x = (lambda * Math.cos(theta)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [x, -y];
}

/** Longitude / latitude → map units of world-map.json. */
export function projectToMap(lon: number, lat: number, transform: WorldMapData["transform"]): [number, number] {
  const [x, y] = equalEarth(lon, lat);
  return [(x + transform.x0) * transform.k, (y + transform.y0) * transform.k];
}

// --- Code mapping -----------------------------------------------------------------------------------------
type Place = { code: string; codeAlpha3?: string | null; catalogKind?: "iso_alpha2" | "non_iso" };

export type FeatureIndex = { byA2: Map<string, MapFeature>; byA3: Map<string, MapFeature> };

export function indexFeatures(features: readonly MapFeature[]): FeatureIndex {
  const byA2 = new Map<string, MapFeature>();
  const byA3 = new Map<string, MapFeature>();
  for (const feature of features) {
    if (feature.a2) byA2.set(feature.a2, feature);
    if (feature.a3) byA3.set(feature.a3, feature);
  }
  return { byA2, byA3 };
}

/** The map shape of a catalog place: by alpha-2 code first, then by alpha-3. Undefined = not on the map. */
export function featureFor(place: Place, index: FeatureIndex): MapFeature | undefined {
  const code = place.code.trim().toUpperCase();
  const byCode = place.catalogKind !== "non_iso" ? index.byA2.get(code) : undefined;
  if (byCode) return byCode;
  const a3 = place.codeAlpha3?.trim().toUpperCase();
  return a3 ? index.byA3.get(a3) : undefined;
}

/** Catalog code (alpha-2 / internal) for every map shape that matches a catalog place. */
export function linkFeatures<T extends Place>(places: readonly T[], index: FeatureIndex) {
  const placeByFeature = new Map<MapFeature, T>();
  const featureByCode = new Map<string, MapFeature>();
  for (const place of places) {
    const feature = featureFor(place, index);
    if (!feature || placeByFeature.has(feature)) continue;
    placeByFeature.set(feature, place);
    featureByCode.set(place.code, feature);
  }
  return { placeByFeature, featureByCode };
}

// --- View maths -------------------------------------------------------------------------------------------
export function fullView(map: Pick<WorldMapData, "width" | "height">): View {
  return { x: 0, y: 0, w: map.width, h: map.height };
}

export function zoomLevel(view: View, map: Pick<WorldMapData, "width">) {
  return map.width / view.w;
}

/** Keeps the zoom inside [MIN_ZOOM, MAX_ZOOM], the aspect ratio of the map and the view over the map. */
export function clampView(view: View, map: Pick<WorldMapData, "width" | "height">): View {
  const aspect = map.height / map.width;
  const w = Math.min(map.width / MIN_ZOOM, Math.max(map.width / MAX_ZOOM, view.w));
  const h = w * aspect;
  const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
  const x = Math.min(map.width - w, Math.max(0, cx - w / 2));
  const y = Math.min(map.height - h, Math.max(0, cy - h / 2));
  return { x, y, w, h };
}

/** Zooms by `factor` (> 1 = in) keeping the map point (px, py) where it is on screen. */
export function zoomAt(view: View, factor: number, px: number, py: number, map: Pick<WorldMapData, "width" | "height">): View {
  const next = clampView({ ...view, w: view.w / factor, h: view.h / factor }, map);
  const scale = next.w / view.w;
  return clampView({ x: px - (px - view.x) * scale, y: py - (py - view.y) * scale, w: next.w, h: next.h }, map);
}

export function panBy(view: View, dx: number, dy: number, map: Pick<WorldMapData, "width" | "height">): View {
  return clampView({ ...view, x: view.x + dx, y: view.y + dy }, map);
}

export function unionBounds(bounds: readonly Bounds[]): Bounds | null {
  if (!bounds.length) return null;
  return bounds.reduce<Bounds>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
    [Infinity, Infinity, -Infinity, -Infinity]);
}

/** Smallest view (with `padding` as a share of the bounds) that shows `bounds`, centred. */
export function fitBounds(bounds: Bounds, map: Pick<WorldMapData, "width" | "height">, padding = 0.08): View {
  const aspect = map.height / map.width;
  const bw = Math.max(1, bounds[2] - bounds[0]), bh = Math.max(1, bounds[3] - bounds[1]);
  const w = Math.max(bw * (1 + 2 * padding), (bh * (1 + 2 * padding)) / aspect);
  const cx = (bounds[0] + bounds[2]) / 2, cy = (bounds[1] + bounds[3]) / 2;
  return clampView({ x: cx - w / 2, y: cy - (w * aspect) / 2, w, h: w * aspect }, map);
}

/** True when the point lies inside the view (with a margin in map units). */
export function inView(view: View, [x, y]: [number, number], margin = 0) {
  return x >= view.x + margin && x <= view.x + view.w - margin && y >= view.y + margin && y <= view.y + view.h - margin;
}

/** Centres the view on a point without changing the zoom. */
export function centerOn(view: View, [x, y]: [number, number], map: Pick<WorldMapData, "width" | "height">): View {
  return clampView({ ...view, x: x - view.w / 2, y: y - view.h / 2 }, map);
}

/** Linear interpolation between two views (for the zoom animation). */
export function lerpView(a: View, b: View, t: number): View {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t };
}

export const viewBoxOf = (view: View) => `${round(view.x)} ${round(view.y)} ${round(view.w)} ${round(view.h)}`;
const round = (value: number) => Math.round(value * 100) / 100;

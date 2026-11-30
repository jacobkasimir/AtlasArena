// Explorer world map: an inline SVG drawn from build-time paths (src/explorer/world-map.json).
// A read-only browsing aid – pointing shows a name, clicking opens the place's details. It is NOT a game:
// no prompts, no scoring, no sessions (Map Challenge stays deferred). The search and list in Explorer stay the
// complete keyboard and screen-reader path; the map adds zoom buttons with labels on top.
import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "../icons";
import { useReducedMotion } from "../ui";
import mapData from "./world-map.json";
import {
  centerOn, featureFor, fitBounds, fullView, indexFeatures, inView, lerpView, linkFeatures, MAX_ZOOM, MIN_ZOOM,
  panBy, unionBounds, viewBoxOf, zoomAt, zoomLevel, type Bounds, type MapFeature, type View, type WorldMapData,
} from "./map-utils";

const world = mapData as unknown as WorldMapData;
const index = indexFeatures(world.features);
const ZOOM_STEP = 1.6;
const DRAG_THRESHOLD_PX = 4;
const DOT_HIT_RADIUS_PX = 12; // ≥ 24 px hit area for small states
const DOT_RADIUS_PX = 4;

export type MapPlace = {
  code: string;
  name: string;
  region: string | null;
  codeAlpha3?: string | null;
  catalogKind?: "iso_alpha2" | "non_iso";
};

export type WorldMapProps = {
  places: readonly MapPlace[];
  /** Catalog code of the open place. */
  selected: string | null;
  /** Catalog code highlighted from the list (hover / keyboard focus on a card). */
  highlighted?: string | null;
  /** "all" or a region name: other regions are dimmed and the view fits the region. */
  region: string;
  /** Discovered catalog codes, or null when unavailable (no tint, no legend entry). */
  discovered: ReadonlySet<string> | null;
  /** Catalog codes of the open place's neighbours (tinted). */
  neighbours: readonly string[];
  onSelect: (code: string) => void;
  /** Reports which catalog codes have a shape on the map (for the "Not on the map" badge). */
  onReady?: (codesOnMap: Set<string>) => void;
};

/** Which catalog codes have a map shape – exported for tests and the Explorer badge. */
export function codesOnMap(places: readonly MapPlace[]) {
  return new Set(places.filter((place) => featureFor(place, index)).map((place) => place.code));
}

type Drag = { id: number; x: number; y: number; view: View; moved: boolean };

const Shapes = memo(function Shapes({ features, placeByFeature, classFor, onPick, onHover }: {
  features: readonly MapFeature[];
  placeByFeature: Map<MapFeature, MapPlace>;
  classFor: (feature: MapFeature, place: MapPlace | undefined) => string;
  onPick: (place: MapPlace) => void;
  onHover: (feature: MapFeature | null) => void;
}) {
  return (
    <g className="explorer-map-shapes">
      {features.map((feature) => {
        const place = placeByFeature.get(feature);
        return (
          <path
            key={feature.a3 ?? feature.name}
            d={feature.d}
            className={classFor(feature, place)}
            data-code={place?.code}
            onClick={place ? () => onPick(place) : undefined}
            onPointerEnter={place ? () => onHover(feature) : undefined}
            onPointerLeave={place ? () => onHover(null) : undefined}
          />
        );
      })}
    </g>
  );
});

export default function WorldMap({ places, selected, highlighted = null, region, discovered, neighbours, onSelect, onReady }: WorldMapProps) {
  const reducedMotion = useReducedMotion();
  const titleId = useId();
  const descId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(() => fullView(world));
  const viewRef = useRef(view);
  viewRef.current = view;
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [widthPx, setWidthPx] = useState(0);
  const [hover, setHover] = useState<{ feature: MapFeature; x: number; y: number } | null>(null);
  const pointer = useRef({ x: 0, y: 0 });

  const { placeByFeature, featureByCode } = useMemo(() => linkFeatures(places, index), [places]);
  useEffect(() => { onReady?.(new Set(featureByCode.keys())); }, [featureByCode, onReady]);

  // Width in CSS pixels → map units per pixel (dot sizes, drag distances).
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const measure = () => setWidthPx(node.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const unitsPerPx = view.w / (widthPx || world.width);

  function animateTo(target: View) {
    cancelAnimationFrame(frame.current);
    const from = viewRef.current;
    if (reducedMotion || typeof requestAnimationFrame !== "function") {
      setView(target);
      return;
    }
    const duration = 280;
    let start = 0;
    const step = (time: number) => {
      if (!start) start = time;
      const t = Math.min(1, (time - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setView(lerpView(from, target, eased));
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Region filter: fit the region (or the whole world).
  const regionBounds = useMemo(() => {
    if (region === "all") return null;
    const bounds: Bounds[] = [];
    for (const [feature, place] of placeByFeature) if (place.region === region) bounds.push(feature.b);
    return unionBounds(bounds);
  }, [region, placeByFeature]);
  useEffect(() => {
    animateTo(regionBounds ? fitBounds(regionBounds, world) : fullView(world));
  }, [regionBounds]); // eslint-disable-line react-hooks/exhaustive-deps

  // A place opened from the list: bring it into view (small places get a closer look).
  useEffect(() => {
    const feature = selected ? featureByCode.get(selected) : undefined;
    if (!feature) return;
    const current = viewRef.current;
    if (feature.small && zoomLevel(current, world) < 4) {
      animateTo(centerOn({ ...current, w: world.width / 4, h: world.height / 4 }, feature.c, world));
    } else if (!inView(current, feature.c, current.w * 0.05)) {
      animateTo(centerOn(current, feature.c, world));
    }
  }, [selected, featureByCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wheel zoom around the pointer. At the zoom limits the page scrolls as usual.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      const current = viewRef.current;
      const zoom = zoomLevel(current, world);
      if ((event.deltaY > 0 && zoom <= MIN_ZOOM + 1e-6) || (event.deltaY < 0 && zoom >= MAX_ZOOM - 1e-6)) return;
      event.preventDefault();
      cancelAnimationFrame(frame.current);
      const rect = svg.getBoundingClientRect();
      const px = current.x + ((event.clientX - rect.left) / (rect.width || 1)) * current.w;
      const py = current.y + ((event.clientY - rect.top) / (rect.height || 1)) * current.h;
      const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0025);
      setView(zoomAt(current, factor, px, py, world));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  function zoomBy(factor: number) {
    const current = viewRef.current;
    animateTo(zoomAt(current, factor, current.x + current.w / 2, current.y + current.h / 2, world));
  }
  function reset() {
    animateTo(regionBounds ? fitBounds(regionBounds, world) : fullView(world));
  }

  // Drag to pan (pointer events: mouse, pen and touch).
  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    cancelAnimationFrame(frame.current);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, view: viewRef.current, moved: false };
  }
  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (wrap) pointer.current = { x: event.clientX - wrap.left, y: event.clientY - wrap.top };
    if (hover) setHover({ ...hover, ...pointer.current });
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    if (!current.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX || zoomLevel(current.view, world) <= MIN_ZOOM + 1e-6) return;
      current.moved = true;
      setDragging(true);
      svgRef.current?.setPointerCapture?.(event.pointerId);
    }
    const scale = current.view.w / (svgRef.current?.getBoundingClientRect().width || world.width);
    setView(panBy(current.view, -dx * scale, -dy * scale, world));
  }
  function onPointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (current.moved) {
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
    }
    drag.current = null;
    setDragging(false);
  }

  const pick = useMemo(() => (place: MapPlace) => {
    if (suppressClick.current) return;
    onSelect(place.code);
  }, [onSelect]);
  const onHover = useMemo(() => (feature: MapFeature | null) => {
    setHover(feature ? { feature, ...pointer.current } : null);
  }, []);

  const neighbourSet = useMemo(() => new Set(neighbours), [neighbours]);
  const classFor = useMemo(() => (feature: MapFeature, place: MapPlace | undefined) => {
    const names = ["explorer-map-land"];
    if (!place) return `${names[0]} is-unlinked`;
    names.push("is-linked");
    if (region !== "all" && place.region !== region) names.push("is-dimmed");
    if (discovered?.has(place.code)) names.push("is-discovered");
    if (neighbourSet.has(place.code)) names.push("is-neighbour");
    if (place.code === selected) names.push("is-selected");
    return names.join(" ");
  }, [region, discovered, neighbourSet, selected]);

  const smallLinked = useMemo(() => [...placeByFeature].filter(([feature]) => feature.small), [placeByFeature]);
  const selectedFeature = selected ? featureByCode.get(selected) : undefined;
  const highlightFeature = highlighted ? featureByCode.get(highlighted) : undefined;
  const hoverPlace = hover ? placeByFeature.get(hover.feature) : undefined;
  const selectedPlace = selectedFeature ? placeByFeature.get(selectedFeature) : undefined;
  const zoom = zoomLevel(view, world);

  return (
    <div className="explorer-map">
      <div className="explorer-map-toolbar" role="group" aria-label="Map view">
        <button type="button" className="explorer-map-button" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)} disabled={zoom >= MAX_ZOOM - 1e-6}>
          <span aria-hidden="true">+</span>
        </button>
        <button type="button" className="explorer-map-button" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={zoom <= MIN_ZOOM + 1e-6}>
          <span aria-hidden="true">−</span>
        </button>
        <button type="button" className="explorer-map-button" aria-label={region === "all" ? "Reset map view" : `Reset map view to ${region}`} onClick={reset}>
          <Icon name="refresh" size={16} />
        </button>
        <span className="explorer-map-zoom num" aria-live="polite">Zoom {zoom < 10 ? zoom.toFixed(1) : Math.round(zoom)}×</span>
      </div>
      <div ref={wrapRef} className={`explorer-map-frame map-grid${dragging ? " is-dragging" : ""}${zoom > MIN_ZOOM + 1e-6 ? " is-zoomed" : ""}`}>
        <svg
          ref={svgRef}
          className="explorer-map-svg"
          viewBox={viewBoxOf(view)}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descId}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onPointerLeave={() => setHover(null)}
        >
          <title id={titleId}>
            {`World map${region !== "all" ? `, ${region} highlighted` : ""}${selectedPlace ? `, ${selectedPlace.name} selected` : ""}`}
          </title>
          <desc id={descId}>
            Point at a place to see its name and click it to open its details. Every place can also be found with the search and the list.
          </desc>
          <rect className="explorer-map-sea" x={0} y={0} width={world.width} height={world.height} rx={8} />
          <Shapes features={world.features} placeByFeature={placeByFeature} classFor={classFor} onPick={pick} onHover={onHover} />
          {highlightFeature && highlightFeature !== selectedFeature && (
            <path className="explorer-map-outline is-highlight" d={highlightFeature.d} />
          )}
          {selectedFeature && <path className="explorer-map-outline is-selected" d={selectedFeature.d} />}
          <g className="explorer-map-dots">
            {smallLinked.map(([feature, place]) => {
              const classes = classFor(feature, place).replace("explorer-map-land", "explorer-map-dot");
              return (
                <g key={place.code} className={classes} data-code={place.code}
                  onClick={() => pick(place)} onPointerEnter={() => onHover(feature)} onPointerLeave={() => onHover(null)}>
                  <circle className="explorer-map-dot-hit" cx={feature.c[0]} cy={feature.c[1]} r={DOT_HIT_RADIUS_PX * unitsPerPx} />
                  <circle className="explorer-map-dot-mark" cx={feature.c[0]} cy={feature.c[1]} r={DOT_RADIUS_PX * unitsPerPx} />
                </g>
              );
            })}
          </g>
        </svg>
        {hover && hoverPlace && (
          <div className="explorer-map-tooltip" aria-hidden="true" style={{ left: hover.x, top: hover.y }}>
            {hoverPlace.name}
          </div>
        )}
      </div>
    </div>
  );
}

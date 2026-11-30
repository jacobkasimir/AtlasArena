import { describe, expect, it } from "vitest";
import worldMap from "./world-map.json";
import isoTable from "../../content/geo/iso-numeric.json";
import {
  centerOn, clampView, equalEarth, featureFor, fitBounds, fullView, indexFeatures, inView, linkFeatures, MAX_ZOOM,
  panBy, projectToMap, unionBounds, zoomAt, zoomLevel, type WorldMapData,
} from "./map-utils";

const world = worldMap as unknown as WorldMapData;
const index = indexFeatures(world.features);
const byA3 = (a3: string) => world.features.find((feature) => feature.a3 === a3)!;
const inside = ([x, y]: [number, number], [x0, y0, x1, y1]: number[]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

describe("Equal Earth projection", () => {
  it("matches the published formula at reference points", () => {
    expect(equalEarth(0, 0)).toEqual([0, -0]);
    expect(equalEarth(180, 0)[0]).toBeCloseTo(2.70663, 4);
    expect(-equalEarth(0, 90)[1]).toBeCloseTo(1.31736, 4);
    const [x, y] = equalEarth(-45, 30);
    expect(equalEarth(45, -30)[0]).toBeCloseTo(-x, 10);
    expect(equalEarth(45, -30)[1]).toBeCloseTo(-y, 10);
    expect(y).toBeLessThan(0); // north is up in SVG
  });

  it("puts capitals inside their country's map bounds (script and client agree)", () => {
    const capitals: [string, number, number][] = [
      ["FRA", 2.35, 48.86], ["CAN", -75.7, 45.42], ["BRA", -47.88, -15.79], ["AUS", 149.13, -35.28], ["JPN", 139.69, 35.69], ["ZAF", 28.19, -25.75],
    ];
    for (const [a3, lon, lat] of capitals) {
      expect(inside(projectToMap(lon, lat, world.transform), byA3(a3).b), a3).toBe(true);
    }
    expect(projectToMap(-180, 0, world.transform)[0]).toBeCloseTo(0, 1);
    expect(projectToMap(180, 0, world.transform)[0]).toBeCloseTo(world.width, 1);
  });
});

describe("map data and code mapping", () => {
  it("links every shape with an ISO numeric id to alpha-2 / alpha-3 codes", () => {
    const codes = (isoTable as { codes: Record<string, { a2: string; a3: string }> }).codes;
    for (const feature of world.features) {
      if (!feature.id) continue;
      expect(codes[feature.id], feature.name).toBeDefined();
      expect(feature.a2).toBe(codes[feature.id].a2);
      expect(feature.a3).toBe(codes[feature.id].a3);
    }
    expect(world.features.filter((feature) => feature.a2).length).toBeGreaterThan(230);
  });

  it("finds shapes by alpha-2, alpha-3 and the documented Kosovo override", () => {
    expect(featureFor({ code: "FR" }, index)?.a3).toBe("FRA");
    expect(featureFor({ code: "XK", codeAlpha3: "UNK" }, index)?.name).toBe("Kosovo");
    expect(featureFor({ code: "ZZ-INTERNAL", codeAlpha3: "CAN", catalogKind: "non_iso" }, index)?.a2).toBe("CA");
    expect(featureFor({ code: "TV", codeAlpha3: "TUV" }, index)).toBeUndefined(); // Tuvalu: not in the 50m data
    const { featureByCode } = linkFeatures([{ code: "FR" }, { code: "FR" }, { code: "TV" }], index);
    expect([...featureByCode.keys()]).toEqual(["FR"]);
  });

  it("marks microstates as dots", () => {
    for (const a3 of ["MCO", "VAT", "SMR", "SGP"]) expect(byA3(a3).small, a3).toBe(true);
    expect(byA3("FRA").small).toBeUndefined();
  });

  it("stays within the size budget", () => {
    expect(JSON.stringify(worldMap).length).toBeLessThan(260_000);
  });
});

describe("view maths", () => {
  const map = { width: 1000, height: 500 };

  it("clamps zoom between 1× and MAX_ZOOM and keeps the view on the map", () => {
    expect(clampView({ x: -50, y: -50, w: 2000, h: 1000 }, map)).toEqual(fullView(map));
    const tiny = clampView({ x: 500, y: 250, w: 1, h: 1 }, map);
    expect(zoomLevel(tiny, map)).toBe(MAX_ZOOM);
    expect(tiny.h).toBeCloseTo(tiny.w / 2);
    const edge = clampView({ x: 990, y: 490, w: 100, h: 50 }, map);
    expect(edge.x + edge.w).toBeLessThanOrEqual(1000);
    expect(edge.y + edge.h).toBeLessThanOrEqual(500);
  });

  it("zooms around a fixed point", () => {
    const view = fullView(map);
    const zoomed = zoomAt(view, 2, 250, 125, map);
    expect(zoomLevel(zoomed, map)).toBeCloseTo(2);
    // The anchor keeps its relative position in the view.
    expect((250 - zoomed.x) / zoomed.w).toBeCloseTo(0.25);
    expect((125 - zoomed.y) / zoomed.h).toBeCloseTo(0.25);
    expect(zoomAt(zoomed, 0.1, 500, 250, map)).toEqual(fullView(map));
  });

  it("pans within the map and centres on points", () => {
    const view = zoomAt(fullView(map), 4, 500, 250, map);
    expect(panBy(view, -10_000, 0, map).x).toBe(0);
    expect(panBy(view, 10, 5, map).x).toBeCloseTo(view.x + 10);
    const centred = centerOn(view, [600, 300], map);
    expect(centred.x + centred.w / 2).toBeCloseTo(600);
    expect(inView(centred, [600, 300])).toBe(true);
    expect(inView(centred, [10, 10])).toBe(false);
  });

  it("fits bounds with padding and the map's aspect ratio", () => {
    const bounds = unionBounds([[100, 100, 200, 150], [180, 120, 300, 160]])!;
    expect(bounds).toEqual([100, 100, 300, 160]);
    const view = fitBounds(bounds, map, 0.1);
    expect(view.w).toBeCloseTo(240);
    expect(view.h).toBeCloseTo(120);
    expect(view.x).toBeLessThanOrEqual(100);
    expect(view.x + view.w).toBeGreaterThanOrEqual(300);
    expect(unionBounds([])).toBeNull();
  });
});

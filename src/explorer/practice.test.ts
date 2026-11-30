import { describe, expect, it } from "vitest";
import { practiseUrl } from "./practice";

const params = (url: string) => Object.fromEntries(new URL(url, "https://example.test").searchParams);

describe("practiseUrl", () => {
  it("uses the default mode when nothing is remembered", () => {
    expect(practiseUrl("flags", { region: "Europe" })).toBe("/flags?mode=flag_to_country&region=Europe");
    expect(practiseUrl("capitals", { place: "FR" })).toBe("/capitals?mode=country_to_capital&pool=manual&picks=FR");
  });

  it("keeps the remembered mode, catalog, pool and time limit for a region", () => {
    const url = practiseUrl("capitals", { region: "Asia" }, { mode: "capital_to_country", scope: "un", pool: "easy", limit: 600, region: "Africa" });
    expect(params(url)).toEqual({ mode: "capital_to_country", scope: "un", pool: "easy", region: "Asia", limit: "600" });
  });

  it("drops a remembered manual pick and keeps survival instead of a limit", () => {
    const url = practiseUrl("flags", { region: "Oceania" }, { mode: "country_to_flag", pool: "manual", picks: ["DE"], survival: true, limit: 300 });
    expect(params(url)).toEqual({ mode: "country_to_flag", pool: "all", region: "Oceania", survival: "1" });
  });

  it("practises one place as a manual pick without region, limit or survival", () => {
    const url = practiseUrl("flags", { place: "JP" }, { mode: "country_to_flag", scope: "all", region: "Europe", limit: 300, survival: true });
    expect(params(url)).toEqual({ mode: "country_to_flag", scope: "all", pool: "manual", picks: "JP" });
  });

  it("ignores invalid remembered values", () => {
    const url = practiseUrl("capitals", { region: "Americas" }, { mode: 4, scope: "world", limit: 77 });
    expect(params(url)).toEqual({ mode: "country_to_capital", region: "Americas" });
  });
});

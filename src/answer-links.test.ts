import { describe, expect, it } from "vitest";
import { answerLinks, atlasHref, atlasName, learnMoreHref, safeSource } from "./answer-links";

describe("answer links", () => {
  it("links country answers to the atlas, ignoring case and accents", () => {
    expect(atlasName("nigeria")).toBe("Nigeria");
    expect(atlasName("Aland Islands")).toBe("Åland Islands");
    expect(atlasHref("Nigeria")).toBe("/explorer?q=Nigeria");
    expect(atlasHref("United States")).toBe("/explorer?q=United+States");
    expect(atlasHref("Nile")).toBeNull();
  });

  it("builds a learn-more search for words, not for plain numbers", () => {
    expect(learnMoreHref("Nile")).toBe("https://en.wikipedia.org/w/index.php?search=Nile");
    expect(learnMoreHref("1991")).toBeNull();
    expect(learnMoreHref("1,200 km")).toBeNull();
    expect(learnMoreHref("  ")).toBeNull();
  });

  it("only links http(s) sources", () => {
    expect(safeSource("https://example.org/a")).toBe("https://example.org/a");
    expect(safeSource("javascript:alert(1)")).toBeNull();
    expect(safeSource("not a url")).toBeNull();
    expect(safeSource("")).toBeNull();
  });

  it("orders links atlas → learn more → source", () => {
    expect(answerLinks("Nigeria", "https://example.org/").map((link) => link.kind)).toEqual(["atlas", "learn", "source"]);
    expect(answerLinks("42", null)).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { itemLabel, normalizeUrl, titleFromUrl } from "./url";

const CARHARTT = "https://www.carhartt.com/product/103826/washed-duck-bartlett-jacket";

describe("normalizeUrl", () => {
  it("drops tracking params and fragments but keeps real ones", () => {
    expect(normalizeUrl(` ${CARHARTT}?utm_source=x&gclid=1#reviews `)).toBe(CARHARTT);
    expect(normalizeUrl("https://a.com/p?Colour=Black&utm_medium=y")).toBe(
      "https://a.com/p?Colour=Black",
    );
  });
  it("leaves clean links byte-for-byte alone", () => {
    expect(normalizeUrl("https://a.com/p?q=a%20b&fit=max")).toBe("https://a.com/p?q=a%20b&fit=max");
  });
});

describe("titleFromUrl", () => {
  it("reads the product slug", () => {
    expect(titleFromUrl(CARHARTT)).toBe("Washed Duck Bartlett Jacket");
  });
  it("skips ids and gives up when nothing looks like words", () => {
    expect(titleFromUrl("https://a.com/blue-wool-hat/dp/B0123")).toBe("Blue Wool Hat");
    expect(titleFromUrl("https://a.com/p/12345")).toBeNull();
    expect(titleFromUrl("https://a.com/%E0%A4%A")).toBeNull();
  });
});

describe("itemLabel", () => {
  it("prefers the scraped title", () => {
    expect(itemLabel({ title: "Jacket", url: CARHARTT })).toBe("Jacket");
    expect(itemLabel({ title: null, url: "https://a.com/1" })).toBe("https://a.com/1");
  });
});
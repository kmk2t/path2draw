import { describe, expect, it } from "vitest";
import { formatColor, hslToRgb, parseColor, rgbToHsl, sameColor } from "./color.ts";

describe("color utilities that read a color with the canvas of the browser", () => {
  it("parses #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), and named colors", () => {
    expect(parseColor("#f0a")).toEqual({ r: 255, g: 0, b: 170, a: 1 });
    expect(parseColor("#1c7ed6")).toEqual({ r: 28, g: 126, b: 214, a: 1 });
    const hexAlpha = parseColor("#e0313180");
    expect(hexAlpha).not.toBeNull();
    expect(hexAlpha?.r).toBe(224);
    expect(hexAlpha?.g).toBe(49);
    expect(hexAlpha?.b).toBe(49);
    expect(hexAlpha?.a).toBeCloseTo(128 / 255, 2);

    expect(parseColor("rgb(47, 158, 68)")).toEqual({ r: 47, g: 158, b: 68, a: 1 });
    const rgba = parseColor("rgba(28, 126, 214, 0.4)");
    expect(rgba).not.toBeNull();
    expect(rgba?.r).toBe(28);
    expect(rgba?.g).toBe(126);
    expect(rgba?.b).toBe(214);
    expect(rgba?.a).toBeCloseTo(0.4, 2);

    expect(parseColor("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor("rebeccapurple")).toEqual({ r: 102, g: 51, b: 153, a: 1 });
    expect(parseColor("black")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseColor("white")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("transparent")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it("returns null for empty or invalid color strings", () => {
    expect(parseColor("")).toBeNull();
    expect(parseColor("   ")).toBeNull();
    expect(parseColor("not-a-color")).toBeNull();
    expect(parseColor("#12345")).toBeNull();
    expect(parseColor("rgb(1, 2)")).toBeNull();
  });

  it("compares CSS colors across syntax variants with sameColor", () => {
    expect(sameColor(undefined, undefined)).toBe(true);
    expect(sameColor("#e03131", undefined)).toBe(false);
    expect(sameColor(undefined, "#e03131")).toBe(false);
    expect(sameColor("#E03131", "#e03131")).toBe(true);
    expect(sameColor("red", "#ff0000")).toBe(true);
    expect(sameColor("rgb(255, 0, 0)", "hsl(0, 100%, 50%)")).toBe(true);
    expect(sameColor("rgba(255, 0, 0, 0.5)", "#ff000080")).toBe(true);
    expect(sameColor("rgba(255, 0, 0, 0.5)", "#ff0000")).toBe(false);
    expect(sameColor("not-a-color", "#000000")).toBe(false);
  });

  it("gets every RGB color back from its HSL, the colors of the palette and 256 gray steps", () => {
    const colors = ["#1f2328", "#e03131", "#f08c00", "#2f9e44", "#1c7ed6", "#7048e8", "#ffd43b"];
    for (const css of colors) {
      const rgb = parseColor(css);
      if (!rgb) throw new Error(css);
      expect(hslToRgb(rgbToHsl(rgb))).toEqual(rgb);
    }
    for (let v = 0; v < 256; v += 1) {
      const gray = { r: v, g: v, b: v, a: 1 };
      expect(hslToRgb(rgbToHsl(gray))).toEqual(gray);
    }
  });

  it("reads back the alpha that formatColor writes", () => {
    const half = { r: 224, g: 49, b: 49, a: 0.5 };
    expect(parseColor(formatColor(half, "rgb"))?.a).toBeCloseTo(0.5, 2);
  });
});

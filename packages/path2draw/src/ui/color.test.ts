import { describe, expect, it } from "vitest";
import { formatColor, hslToRgb, rgbToHsl, toCssColor, toHex } from "./color.ts";

describe("color utilities", () => {
  it("formats #rrggbb with toHex and preserves alpha with toCssColor", () => {
    expect(toHex({ r: 28, g: 126, b: 214, a: 0.5 })).toBe("#1c7ed6");
    expect(toCssColor({ r: 28, g: 126, b: 214, a: 1 })).toBe("#1c7ed6");
    expect(toCssColor({ r: 28, g: 126, b: 214, a: 0.5 })).toBe("rgba(28, 126, 214, 0.5)");
    expect(toCssColor({ r: 28, g: 126, b: 214, a: 0 })).toBe("rgba(28, 126, 214, 0)");
  });

  it("converts RGB to HSL at the edges: white, black, gray, the hues and the alpha", () => {
    expect(rgbToHsl({ r: 255, g: 255, b: 255, a: 1 })).toEqual({ h: 0, s: 0, l: 100, a: 1 });
    expect(rgbToHsl({ r: 0, g: 0, b: 0, a: 0 })).toEqual({ h: 0, s: 0, l: 0, a: 0 });
    expect(rgbToHsl({ r: 128, g: 128, b: 128, a: 0.5 })).toMatchObject({ h: 0, s: 0, a: 0.5 });
    expect(rgbToHsl({ r: 255, g: 0, b: 0, a: 1 })).toEqual({ h: 0, s: 100, l: 50, a: 1 });
    expect(rgbToHsl({ r: 0, g: 255, b: 0, a: 1 }).h).toBe(120);
    expect(rgbToHsl({ r: 0, g: 0, b: 255, a: 1 }).h).toBe(240);
    expect(rgbToHsl({ r: 255, g: 0, b: 128, a: 1 }).h).toBeCloseTo(329.9, 1);
  });

  it("converts HSL to RGB, with hue 0 and 360 the same and the values kept in range", () => {
    expect(hslToRgb({ h: 0, s: 100, l: 50, a: 1 })).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(hslToRgb({ h: 360, s: 100, l: 50, a: 1 })).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(hslToRgb({ h: 120, s: 100, l: 50, a: 0.5 })).toEqual({ r: 0, g: 255, b: 0, a: 0.5 });
    expect(hslToRgb({ h: 200, s: 0, l: 100, a: 1 })).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(hslToRgb({ h: 200, s: 50, l: 0, a: 1 })).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(hslToRgb({ h: 200, s: 0, l: 50, a: 1 })).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(hslToRgb({ h: 480, s: 200, l: 50, a: 3 })).toEqual({ r: 0, g: 255, b: 0, a: 1 });
    expect(hslToRgb({ h: Number.NaN, s: 100, l: 50, a: -1 })).toEqual({ r: 255, g: 0, b: 0, a: 0 });
  });

  it("writes a color as HEX, RGB or HSL, with the alpha only when it is below 1", () => {
    const red = { r: 224, g: 49, b: 49, a: 1 };
    expect(formatColor(red, "hex")).toBe("#e03131");
    expect(formatColor(red, "rgb")).toBe("rgb(224, 49, 49)");
    expect(formatColor(red, "hsl")).toBe("hsl(0, 74%, 54%)");
    const half = { ...red, a: 0.5 };
    expect(formatColor(half, "hex")).toBe("#e0313180");
    expect(formatColor(half, "rgb")).toBe("rgba(224, 49, 49, 0.5)");
    expect(formatColor(half, "hsl")).toBe("hsla(0, 74%, 54%, 0.5)");
    expect(formatColor({ ...red, a: 0 }, "hex")).toBe("#e0313100");
  });

  it("gets every RGB color back from its HSL, the colors of the palette and 256 gray steps", () => {
    const colors = [
      [0x1f, 0x23, 0x28],
      [0xe0, 0x31, 0x31],
      [0xf0, 0x8c, 0x00],
      [0x2f, 0x9e, 0x44],
      [0x1c, 0x7e, 0xd6],
      [0x70, 0x48, 0xe8],
      [0xff, 0xd4, 0x3b],
    ] as const;
    for (const [r, g, b] of colors) {
      const rgb = { r, g, b, a: 1 };
      expect(hslToRgb(rgbToHsl(rgb))).toEqual(rgb);
    }
    for (let v = 0; v < 256; v += 1) {
      const gray = { r: v, g: v, b: v, a: 1 };
      expect(hslToRgb(rgbToHsl(gray))).toEqual(gray);
    }
  });
});

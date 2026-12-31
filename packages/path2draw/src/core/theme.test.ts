import { describe, expect, it } from "vitest";
import { colorIn, themeOf } from "./theme.ts";

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

describe("themeOf", () => {
  it.each([
    [undefined, "light"],
    ["#fff", "light"],
    ["#fff3bf", "light"],
    ["white", "light"],
    ["#15171a", "dark"],
    ["rgb(0, 0, 0)", "dark"],
    ["Navy", "dark"],
    ["color(display-p3 0 0 0)", "light"],
  ])("of the background %s is %s", (background, theme) => {
    expect(themeOf(background)).toBe(theme);
  });
});

describe("colorIn", () => {
  const paper = colorIn("dark", "#fff", true);

  it("turns black, white and the grays around", () => {
    expect(paper).toBe("#171717");
    expect(colorIn("dark", "#000")).toBe("#ffffff");
    expect(colorIn("light", "#fff")).toBe("#000000");
    expect(contrast(colorIn("dark", "#1f2328"), paper)).toBeGreaterThan(12);
    expect(contrast(colorIn("dark", "#868e96"), paper)).toBeGreaterThan(3);
  });

  it("gives a gray back when it is turned around twice", () => {
    for (const gray of ["#000000", "#333333", "#808080"]) {
      const there = colorIn("dark", gray);
      expect(contrast(colorIn("light", there), gray)).toBeCloseTo(1, 1);
    }
  });

  it("keeps a color that can be seen on the new background", () => {
    for (const color of ["#e03131", "#fab005", "#1c7ed6", "orange"]) {
      expect(colorIn("dark", color)).toBe(color);
    }
    expect(colorIn("light", "#1c7ed6")).toBe("#1c7ed6");
  });

  it("makes a color lighter, or darker, until it can be seen", () => {
    const lighter = colorIn("dark", "navy");
    expect(contrast(lighter, paper)).toBeGreaterThanOrEqual(2.9);
    expect(contrast(lighter, paper)).toBeLessThan(4);
    expect(contrast(colorIn("light", "#ffd43b"), "#ffffff")).toBeGreaterThanOrEqual(2.9);
  });

  it("turns a colored background around, which keeps a tint", () => {
    const [r = 0, , b = 0] = [1, 3, 5].map((at) =>
      Number.parseInt(colorIn("dark", "#fff3bf", true).slice(at, at + 2), 16),
    );
    expect(r).toBeGreaterThan(b);
    expect(r).toBeLessThan(90);
  });

  it("reads every form of a hex color and of rgb(), and keeps how transparent it is", () => {
    expect(colorIn("dark", "#0008")).toBe("rgba(255,255,255,0.533)");
    expect(colorIn("dark", "#00000080")).toBe("rgba(255,255,255,0.502)");
    expect(colorIn("dark", "rgba(0, 0, 0, 0.5)")).toBe("rgba(255,255,255,0.5)");
    expect(colorIn("dark", "rgb(0 0 0 / 50%)")).toBe("rgba(255,255,255,50%)");
    expect(colorIn("dark", " RGB(0,0,0) ")).toBe("#ffffff");
  });

  it("leaves a color it cannot read as it is", () => {
    for (const css of [
      "none",
      "transparent",
      "#12",
      "#12345",
      "hsl(0 0% 0%)",
      "toString",
      "rgb(1)",
      "",
    ]) {
      expect(colorIn("dark", css)).toBe(css);
    }
  });
});

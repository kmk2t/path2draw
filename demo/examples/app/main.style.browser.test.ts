import { describe, expect, it } from "vitest";
import { drawLine, setup } from "../../testing/app-main-mount.ts";

type Rgb = [number, number, number];

const probe = document.createElement("canvas");
probe.width = 1;
probe.height = 1;
const ctx = probe.getContext("2d", { willReadFrequently: true })!;

function paintedOnWhite(color: string): Rgb {
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r as number, g as number, b as number];
}

const luminance = (color: Rgb) => {
  const [r, g, b] = color.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function wcag2ContrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(paintedOnWhite(a)), luminance(paintedOnWhite(b))].sort(
    (x, y) => y - x,
  ) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The colors the app of a theme is painted with, read from the app on the page. */
function themeColors(theme: "light" | "dark") {
  const { app, root, canvas } = setup({ theme });
  drawLine(canvas);
  app.drawing.select(app.drawing.paths[0] as Path2D);
  const style = getComputedStyle(root);
  const color = (name: string) => {
    const value = style.getPropertyValue(`--_p2d-${name}`).trim();
    expect(value, name).not.toBe("");
    return value;
  };
  const row = root.querySelector<HTMLElement>('.p2d-layer-row[aria-current="true"]')!;
  return {
    bg: color("bg"),
    surface: color("surface"),
    fg: color("fg"),
    muted: color("muted"),
    border: color("border"),
    accent: color("accent"),
    accentFg: color("accent-fg"),
    selected: getComputedStyle(row).backgroundColor,
  };
}

const TEXT = 4.5;
const NON_TEXT = 3;

describe("the default colors of the app meet WCAG AA", () => {
  for (const theme of ["light", "dark"] as const) {
    describe(theme, () => {
      const pairs = () => {
        const c = themeColors(theme);
        return {
          text: {
            "text on the page": [c.fg, c.bg],
            "text on a button": [c.fg, c.surface],
            "muted text on the page": [c.muted, c.bg],
            "muted text on a button": [c.muted, c.surface],
            "the name of the current tool": [c.accentFg, c.accent],
            "text in the row of the selected shape": [c.fg, c.selected],
          },
          nonText: {
            "the edge of a button on the page": [c.border, c.bg],
            "the edge of a button": [c.border, c.surface],
            "the focus ring and the current swatch, on the page": [c.accent, c.bg],
            "the focus ring and a pressed button": [c.accent, c.surface],
            "a pressed button in the row of the selected shape": [c.accent, c.selected],
          },
        };
      };

      it(`text is ${TEXT}:1 or more`, () => {
        const failing = Object.entries(pairs().text)
          .map(([what, [a, b]]) => [what, wcag2ContrastRatio(a as string, b as string)] as const)
          .filter(([, ratio]) => ratio < TEXT);
        expect(failing).toEqual([]);
      });

      it(`icons, edges and the focus ring are ${NON_TEXT}:1 or more`, () => {
        const failing = Object.entries(pairs().nonText)
          .map(([what, [a, b]]) => [what, wcag2ContrastRatio(a as string, b as string)] as const)
          .filter(([, ratio]) => ratio < NON_TEXT);
        expect(failing).toEqual([]);
      });
    });
  }

  it(`the hint "Draw here" is ${TEXT}:1 or more on the white paper`, () => {
    const { part } = setup();
    const hint = part(".p2d-app-hint") as HTMLElement;
    expect(hint.hidden).toBe(false);
    expect(wcag2ContrastRatio(getComputedStyle(hint).color, "#fff")).toBeGreaterThanOrEqual(TEXT);
  });

  it("a variable of the page wins over the default", () => {
    const { container, root } = setup();
    container.style.setProperty("--p2d-accent", "#ff0000");
    expect(paintedOnWhite(getComputedStyle(root).getPropertyValue("--_p2d-accent"))).toEqual([
      255, 0, 0,
    ]);
  });
});

import { describe, expect, it } from "vitest";
import dialog from "./dialog.css?inline";
import style from "./style.css?inline";

// The parts of the app take their spacing, text sizes, corners and shadows from the steps at the
// top of style.css, which follow the variables of the page (--p2d-space, --p2d-text, --p2d-radius,
// --p2d-shadow). A number written into a part would stay as it is when the page changes them.
const declarations = Object.entries({ "style.css": style, "dialog.css": dialog }).flatMap(
  ([file, css]) =>
    css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(/[;{}]/)
      .flatMap((text) => {
        const [, property, value] = /^\s*([a-z-]+):\s*([\s\S]+)$/.exec(text) ?? [];
        return property && value
          ? [{ file, property, value: value.replace(/\s+/g, " ").trim() }]
          : [];
      }),
);

const offTheSteps = (properties: RegExp, allowed: (value: string) => boolean) =>
  declarations
    .filter(({ property, value }) => properties.test(property) && !allowed(value))
    .map(({ file, property, value }) => `${file}: ${property}: ${value}`);

describe("the CSS of the app uses the steps", () => {
  it("has the styles to look at", () => {
    expect(declarations.length).toBeGreaterThan(1000);
  });

  it("spaces its parts with the steps of --p2d-space", () => {
    // 1px is a hairline beside a border, and the edge of a screen (env()) is not a step
    const lengths = /(?<![\w.-])-?(?!0px|1px)\d*\.?\d+(?:px|rem|em)\b/;
    expect(
      offTheSteps(
        /^(?:(?:row-|column-)?gap|(?:padding|margin)(?:-[a-z-]+)?)$/,
        (value) => value.includes("env(") || !lengths.test(value),
      ),
    ).toEqual([]);
  });

  it("sizes its text with the steps of --p2d-text", () => {
    // 16px is what keeps Safari on an iPhone from zooming into a field
    expect(
      offTheSteps(
        /^font(?:-size)?$/,
        (value) => !/\d(?:px|rem|em)\b/.test(value.replace(/\b16px\b/g, "")),
      ),
    ).toEqual([]);
  });

  it("rounds its corners with the steps of --p2d-radius", () => {
    expect(
      // 1px takes the points off a thin bar, and 999px makes a pill
      offTheSteps(
        /^border-radius$/,
        (value) => !/\d(?:px|rem|em)\b/.test(value.replace(/\b(?:1|999)px\b/g, "")),
      ),
    ).toEqual([]);
  });

  it("lifts its floating parts with the three shadows of --p2d-shadow", () => {
    // a ring drawn inside a part (inset) or around it (0 0 0) is a border, not a shadow
    const ring = /^(?:inset )?0 0 0 \S+ .+$/;
    expect(
      offTheSteps(/^box-shadow$/, (value) =>
        value
          .split(/,(?![^(]*\))/)
          .map((part) => part.trim())
          .every(
            (part) =>
              part === "none" || ring.test(part) || /^var\(--_p2d-shadow-[123]\)$/.test(part),
          ),
      ),
    ).toEqual([]);
  });

  it("moves in the two times of --p2d-motion and with --p2d-ease, and in no time of its own", () => {
    const moves = declarations.filter(
      ({ file, property }) => file === "style.css" && /^transition/.test(property),
    );
    expect(moves.length).toBeGreaterThan(0);
    expect(
      moves
        .filter(
          ({ value }) =>
            !value
              .split(",")
              .every((part) =>
                /^[a-z-]+ var\(--_p2d-(?:fast|medium)\) var\(--_p2d-ease\)$/.test(part.trim()),
              ),
        )
        .map(({ property, value }) => `${property}: ${value}`),
    ).toEqual([]);
  });

  it("rings the focus in the color of --p2d-focus", () => {
    // Highlight is the ring of forced colors, and a transparent outline only shows there
    expect(
      offTheSteps(
        /^outline(?:-color)?$/,
        (value) => !/var\(--_p2d-(?!focus\))/.test(value) && !/#|rgb/.test(value),
      ),
    ).toEqual([]);
  });

  it("dims what is off with --p2d-disabled, and sets the scrim with --p2d-scrim", () => {
    const steps = style.slice(0, style.indexOf("color-scheme: light"));
    expect(style.split("var(--_p2d-disabled)").length - 1).toBeGreaterThan(10);
    expect(steps).toContain("--_p2d-disabled: var(--p2d-disabled, 0.45)");
    expect(steps).toContain("--_p2d-scrim: var(--p2d-scrim, rgb(0 0 0 / 40%))");
    expect(offTheSteps(/^opacity$/, (value) => value !== "0.45")).toEqual([]);
  });

  it("reads these variables of the page, which are the ones the docs list", () => {
    // --p2d-swatch, --p2d-fill and --p2d-line are set by the script on one part, not by the page
    const read = new Set(
      [...style.matchAll(/var\(\s*(--p2d-[a-z-]+)\s*,/g)].map(([, name]) => name),
    );
    expect([...read].sort()).toEqual([
      "--p2d-accent",
      "--p2d-accent-fg",
      "--p2d-bg",
      "--p2d-border",
      "--p2d-danger",
      "--p2d-desk",
      "--p2d-disabled",
      "--p2d-divider",
      "--p2d-duration-fast",
      "--p2d-duration-medium",
      "--p2d-ease",
      "--p2d-fg",
      "--p2d-focus",
      "--p2d-font",
      "--p2d-gap",
      "--p2d-hover",
      "--p2d-icon",
      "--p2d-motion",
      "--p2d-muted",
      "--p2d-pressed",
      "--p2d-radius",
      "--p2d-row-actions",
      "--p2d-scrim",
      "--p2d-shadow",
      "--p2d-space",
      "--p2d-surface",
      "--p2d-target",
      "--p2d-text",
      "--p2d-tint",
      "--p2d-weight",
    ]);
  });
});

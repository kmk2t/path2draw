import type { Bounds } from "../core/bounds.ts";
import { formatNumber } from "../core/commands.ts";
import { type Attributes, element, linkTo } from "../svg/markup.ts";
import { BLUR_OF_A_SQUARE } from "./draw.ts";
import type { Copy, Stage } from "./stages.ts";

const n = (value: number): string => formatNumber(value, 3);

const CLOSED = 4;

/** The same number in every frame, or one for each. */
type Numbers = (of: readonly Stage[]) => number;

export interface FilterMarkup {
  readonly filter: Element;
  /** What puts the filter on the element that it is in, while the picture is not as it is */
  readonly animations: readonly Element[];
}

/** Some time of a filter: its frames from `begin` on, which start again when it repeats. */
export interface Part {
  readonly begin: number;
  /** Left out for one frame that stays */
  readonly seconds?: number;
  readonly repeats?: boolean;
  /** Each from so many seconds after `begin`; without stages the picture is as it is */
  readonly frames: readonly {
    readonly from: number;
    readonly stages: readonly Stage[] | undefined;
  }[];
}

/** The filter of these parts, each with stages in some frame; `undefined` when there is none. */
export function filterMarkup(
  parts: readonly Part[],
  box: Bounds,
  id: string,
): FilterMarkup | undefined {
  const first = parts[0]?.frames.find(({ stages }) => stages)?.stages;
  if (!first) return undefined;
  /** The animation of a part, with the values that differ from the one before */
  const animate = (
    attributeName: string,
    { begin, seconds, repeats, frames }: Part,
    values: readonly string[],
  ): Element => {
    const beginning = begin ? `${formatNumber(begin, 6)}s` : undefined;
    if (!seconds) return element("set", { attributeName, to: values[0], begin: beginning });
    const changes = values.flatMap((value, i) =>
      value === values[i - 1] ? [] : [{ value, at: (frames[i]?.from ?? 0) / seconds }],
    );
    const keyTimes = changes.map(({ at }) => formatNumber(at, 6)).join(";");
    return element("animate", {
      attributeName,
      values: changes.map(({ value }) => value).join(";"),
      keyTimes: changes.length > 1 ? keyTimes : undefined,
      calcMode: "discrete",
      begin: beginning,
      dur: `${formatNumber(seconds, 6)}s`,
      repeatCount: repeats ? "indefinite" : undefined,
    });
  };
  const primitive = (
    name: string,
    attributes: Attributes,
    changing: Readonly<Record<string, Numbers>> = {},
  ): Element => {
    const now: Record<string, string> = {};
    const animations: Element[] = [];
    for (const [key, of] of Object.entries(changing)) {
      now[key] = n(of(first));
      for (const part of parts) {
        // While the filter is off, its numbers are those of before
        let last = part.frames.find(({ stages }) => stages)?.stages ?? first;
        const values = part.frames.map(({ stages }) => {
          last = stages ?? last;
          return n(of(last));
        });
        if (values.some((value) => value !== now[key])) animations.push(animate(key, part, values));
      }
    }
    return element(name, { ...attributes, ...now }, animations);
  };

  // The squares are closed that far past their edge
  const room = CLOSED + 1;
  const region = {
    x: n(box.x - room),
    y: n(box.y - room),
    width: n(box.width + 2 * room),
    height: n(box.height + 2 * room),
  };
  const area = { x: n(box.x), width: n(box.width) };
  const copyOf = (stage: number, copy: number) => (stages: readonly Stage[]) => {
    const now = stages[stage];
    return (now && "copies" in now && now.copies[copy]) || { dx: 0 };
  };
  const sizeOf = (stage: number) => (stages: readonly Stage[]) => {
    const now = stages[stage];
    return now && "blocks" in now ? now.blocks : 1;
  };

  let source = "SourceGraphic";
  const steps = first.flatMap((stage, s): Element[] => {
    const from = source;
    source = `s${s}`;
    if ("blocks" in stage) {
      const size = sizeOf(s);
      const middle: Numbers = (stages) => (size(stages) - 1) / 2;
      // At least a pixel in an SVG a quarter of its size; a square that is empty is wider than twice this
      const closed: Numbers = (stages) => Math.min(middle(stages), CLOSED);
      return [
        primitive(
          "feGaussianBlur",
          { in: from, result: "a" },
          { stdDeviation: (stages) => size(stages) * BLUR_OF_A_SQUARE },
        ),
        // A dot in the middle of each square keeps its color, and then grows to the whole of it
        primitive(
          "feFlood",
          { width: "1", height: "1" },
          { x: (stages) => box.x + middle(stages), y: (stages) => box.y + middle(stages) },
        ),
        primitive("feOffset", { x: area.x, y: n(box.y) }, { width: size, height: size }),
        element("feTile", {}),
        // Where the SVG is made smaller, a dot is less than a pixel, and would be pale
        element("feComponentTransfer", { result: "b" }, [
          element("feFuncA", { type: "linear", slope: "9" }),
        ]),
        element("feComposite", {
          in: "a",
          in2: "b",
          operator: "in",
          ...area,
          y: n(box.y),
          height: n(box.height),
        }),
        primitive("feMorphology", { operator: "dilate", ...region }, { radius: middle }),
        // Closes the lines between the squares where a pixel of the screen is not one of the drawing
        primitive("feMorphology", { operator: "dilate" }, { radius: closed }),
        primitive("feMorphology", { operator: "erode", result: source }, { radius: closed }),
      ];
    }
    const made = stage.copies.map((copy, c) => {
      const name = `s${s}c${c}`;
      return { name, steps: copySteps(copy, from, name, copyOf(s, c)) };
    });
    const nodes = made.map(({ name }) => element("feMergeNode", { in: name }));
    return [...made.flatMap((copy) => copy.steps), element("feMerge", { result: source }, nodes)];
  });

  function copySteps(
    { color, opacity = 1, band }: Copy,
    from: string,
    result: string,
    now: (stages: readonly Stage[]) => Copy,
  ): Element[] {
    const moved = (attributes: Attributes) =>
      primitive("feOffset", { ...attributes, result }, { dx: (at) => now(at).dx });
    if (band) {
      // Not with the region of the feOffset: WebKit draws nothing at all when one has nothing in it
      const [top, height] = [n(box.y + band[0]), n(band[1])];
      return [
        element("feFlood", { ...area, y: top, height }),
        element("feComposite", { in: from, operator: "in" }),
        moved({}),
      ];
    }
    if (!color) return [moved({ in: from })];
    return [
      element("feFlood", { "flood-color": color, "flood-opacity": n(opacity) }),
      element("feComposite", { in2: from, operator: "in" }),
      moved({}),
    ];
  }

  return {
    filter: element(
      "filter",
      {
        id,
        filterUnits: "userSpaceOnUse",
        ...region,
        "color-interpolation-filters": "sRGB",
      },
      steps,
    ),
    animations: parts.map((part) =>
      animate(
        "filter",
        part,
        part.frames.map(({ stages }) => (stages ? linkTo(id) : "none")),
      ),
    ),
  };
}

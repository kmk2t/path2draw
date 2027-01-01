import { formatNumber } from "../core/commands.ts";
import { type Attributes, element, linkTo } from "../svg/markup.ts";
import { BLUR_OF_A_SQUARE } from "./draw.ts";
import type { PlacedFilter } from "./filters.ts";
import type { Copy, Stage } from "./stages.ts";

const n = (value: number): string => formatNumber(value, 3);

/** The same number in every frame, or one for each. */
type Numbers = (of: readonly Stage[]) => number;

export interface FilterMarkup {
  readonly filter: Element;
  /** What puts the filter on the element that it is in, while the picture is not as it is */
  readonly animations: readonly Element[];
}

/**
 * The filter, on from its first frame to its last. `cycle` is the seconds after which the whole drawing
 * starts again, and `end` those after which it stands still.
 */
export function filterMarkup(
  { round, box }: PlacedFilter,
  id: string,
  { cycle, end }: { readonly cycle: number; readonly end: number | undefined },
): FilterMarkup {
  const { repeats, seconds, frames } = round;
  const lasts = repeats ? seconds : cycle || seconds;
  const all = lasts > seconds ? [...frames, { from: seconds, stages: undefined }] : frames;
  const timing: Attributes = {
    calcMode: "discrete",
    dur: `${n(lasts)}s`,
    repeatCount: repeats || cycle ? "indefinite" : undefined,
    repeatDur: repeats && !cycle && end !== undefined ? `${n(end)}s` : undefined,
  };
  /** One `<animate>` with the values that differ from the one before */
  const animate = (attributeName: string, values: readonly string[]): Element[] => {
    const changes = values.flatMap((value, i) =>
      value === values[i - 1] ? [] : [{ value, at: (all[i]?.from ?? 0) / lasts }],
    );
    return [
      element("animate", {
        attributeName,
        values: changes.map(({ value }) => value).join(";"),
        keyTimes:
          changes.length > 1 ? changes.map(({ at }) => formatNumber(at, 6)).join(";") : undefined,
        ...timing,
      }),
    ];
  };
  const first = all.find(({ stages }) => stages)?.stages ?? [];
  const primitive = (
    name: string,
    attributes: Attributes,
    changing: Readonly<Record<string, Numbers>> = {},
    content: readonly Element[] = [],
  ): Element => {
    const now: Record<string, string> = {};
    const animations: Element[] = [];
    for (const [key, of] of Object.entries(changing)) {
      let last = n(of(first));
      now[key] = last;
      const values = all.map(({ stages }) => {
        if (stages) last = n(of(stages));
        return last;
      });
      if (new Set(values).size > 1) animations.push(...animate(key, values));
    }
    return element(name, { ...attributes, ...now }, [...animations, ...content]);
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
        element("feTile", { result: "b" }),
        element("feComposite", {
          in: "a",
          in2: "b",
          operator: "in",
          ...area,
          y: n(box.y),
          height: n(box.height),
        }),
        primitive("feMorphology", { operator: "dilate" }, { radius: middle }),
        // Closes the lines between the squares where a pixel of the screen is not one of the drawing
        element("feMorphology", { operator: "dilate", radius: "1" }),
        element("feMorphology", { operator: "erode", radius: "1", result: source }),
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
    const where = band ? { ...area, y: n(box.y + band[0]), height: n(band[1]) } : {};
    const moved = (attributes: Attributes) =>
      primitive("feOffset", { ...where, ...attributes, result }, { dx: (at) => now(at).dx });
    if (!color) return [moved({ in: from })];
    return [
      element("feFlood", { "flood-color": color, "flood-opacity": n(opacity) }),
      element("feComposite", { in2: from, operator: "in" }),
      moved({}),
    ];
  }

  // The squares are closed up to one unit past their edge
  const room = 2;
  return {
    filter: element(
      "filter",
      {
        id,
        filterUnits: "userSpaceOnUse",
        x: n(box.x - room),
        y: n(box.y - room),
        width: n(box.width + 2 * room),
        height: n(box.height + 2 * room),
        "color-interpolation-filters": "sRGB",
      },
      steps,
    ),
    animations: animate(
      "filter",
      all.map(({ stages }) => (stages ? linkTo(id) : "none")),
    ),
  };
}

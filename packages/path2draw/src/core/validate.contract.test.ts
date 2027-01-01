import { describe, expect, it, vi } from "vitest";
import type {
  PathStyle,
  ShapeData,
  ShapeFilter,
  ShapeImage,
  ShapeMotion,
  ShapeText,
} from "../publicInterface.ts";
// colocation-ignore: one contract of what is accepted and what is written
import { renderToSVG } from "../svg/render-svg.ts";
import { validateShape } from "./validate.ts";

const TELL =
  "What a drawing can contain has changed: write it under `### Drawings can contain more` in CHANGELOG.md, update docs/receiving-drawings.md, then update this list";

type Scene = Parameters<typeof renderToSVG>[0];

const STYLE = {
  fillStyle: "#f00",
  fillRule: "evenodd",
  strokeStyle: "#00f",
  lineWidth: 3,
  lineCap: "round",
  lineJoin: "bevel",
  miterLimit: 2,
  lineDash: [4, 2],
  lineDashOffset: 1,
  globalAlpha: 0.5,
  shadowColor: "#000",
  shadowBlur: 4,
  shadowOffsetX: 1,
  shadowOffsetY: 2,
  blur: 3,
} as const satisfies PathStyle;
const TEXT = {
  value: "a\nb",
  size: 20,
  family: "serif",
} as const satisfies ShapeText;
const IMAGE = {
  src: "data:image/png;base64,AAAA",
  width: 9,
  height: 9,
  grayscale: 1,
  sepia: 0.5,
  brightness: 1.5,
  contrast: 0.5,
} as const satisfies ShapeImage;
const TIMES = { duration: 1, delay: 2, repeat: "loop", easing: "ease-in" } as const;
const MOTIONS = {
  move: { type: "move", x: 1, y: 2, ...TIMES },
  rotate: { type: "rotate", turns: 1, ...TIMES },
  scale: { type: "scale", scale: 2, ...TIMES },
  fade: { type: "fade", to: "in-out", stay: 2, ...TIMES },
  blink: { type: "blink", ...TIMES },
  draw: { type: "draw", to: "out", stay: 2, order: "together", ...TIMES },
  morph: {
    type: "morph",
    d: "M0 0L9 9",
    style: { fillStyle: "#f00" },
    to: "in-out",
    stay: 1,
    ...TIMES,
  },
} as const satisfies { [Kind in ShapeMotion["type"]]: Extract<ShapeMotion, { type: Kind }> };
const FILTER = {
  type: "glitch",
  amount: 8,
  to: "in-out",
  stay: 3,
  ...TIMES,
} as const satisfies ShapeFilter;
const SHAPE = {
  id: "a",
  z: "G",
  d: "M0 0H9V9H0Z",
  style: STYLE,
  transform: [1, 0, 0, 1, 5, 6],
  hidden: true,
  locked: true,
  text: TEXT,
  image: IMAGE,
  groups: ["g"],
  motion: MOTIONS.move,
  groupMotions: { g: MOTIONS.rotate },
  filter: [FILTER],
  groupFilters: { g: [FILTER] },
} as const satisfies ShapeData;

type Listed<Public, Here> =
  Exclude<keyof Public, keyof Here> extends never
    ? true
    : "a new field: write it under ### Drawings can contain more in CHANGELOG.md";
type MotionsListed = {
  [Kind in ShapeMotion["type"]]: Listed<
    Extract<ShapeMotion, { type: Kind }>,
    (typeof MOTIONS)[Kind]
  >;
}[ShapeMotion["type"]];
const EVERY_FIELD_IS_LISTED: [
  Listed<ShapeData, typeof SHAPE>,
  Listed<PathStyle, typeof STYLE>,
  Listed<ShapeText, typeof TEXT>,
  Listed<ShapeImage, typeof IMAGE>,
  MotionsListed,
  Listed<ShapeFilter, typeof FILTER>,
] = [true, true, true, true, true, true];

const { text: _text, image: _image, ...PLAIN } = SHAPE;

const sorted = (names: Iterable<string>) => [...names].sort();

function listTheValidatorLooksUp(name: string, shape: object): string[] {
  const includes = vi.spyOn(Array.prototype, "includes");
  const { ok } = validateShape({ type: "path", ...shape });
  const at = includes.mock.calls.findIndex(([value]) => value === name);
  const list = includes.mock.contexts[at] as string[] | undefined;
  includes.mockRestore();
  expect(ok).toBe(true);
  return sorted(list ?? []);
}

describe("what a drawing can contain", () => {
  it("has these fields in a shape, the ones the validator takes", () => {
    expect(EVERY_FIELD_IS_LISTED, TELL).not.toContain(false);
    const textShape = { ...PLAIN, text: TEXT };
    const fields = listTheValidatorLooksUp("id", textShape).filter((name) => name !== "type");
    expect(fields, TELL).toEqual(sorted(Object.keys(SHAPE)));
    expect(listTheValidatorLooksUp("fillStyle", textShape), TELL).toEqual(
      sorted(Object.keys(STYLE)),
    );
    expect(listTheValidatorLooksUp("value", textShape), TELL).toEqual(sorted(Object.keys(TEXT)));
    expect(listTheValidatorLooksUp("src", { ...PLAIN, image: IMAGE }), TELL).toEqual(
      sorted(Object.keys(IMAGE)),
    );
    const {
      groupMotions: _groupMotions,
      motion: _motion,
      filter: _filter,
      groupFilters: _groupFilters,
      ...still
    } = PLAIN;
    for (const motion of Object.values(MOTIONS)) {
      const ofTheGroup = motion.type === "morph" ? [] : [{ groupMotions: { g: motion } }];
      for (const moving of [{ motion }, ...ofTheGroup]) {
        expect(listTheValidatorLooksUp("duration", { ...still, ...moving }), TELL).toEqual(
          sorted(Object.keys(motion)),
        );
      }
    }
    for (const type of ["glitch", "mosaic"] satisfies ShapeFilter["type"][]) {
      const filter = [{ ...FILTER, type }];
      for (const filtered of [{ filter }, { groupFilters: { g: filter } }]) {
        expect(listTheValidatorLooksUp("amount", { ...still, ...filtered }), TELL).toEqual(
          sorted(Object.keys(FILTER)),
        );
      }
    }
  });

  it("is written by toSVG with these elements and attributes", () => {
    const { hidden: _hidden, ...visible } = PLAIN;
    const shown = { ...visible, type: "path" } as const;
    const shapes = [
      { ...shown, id: "path", z: "1" },
      { ...shown, id: "open", z: "2", style: { strokeStyle: "#000" } },
      { ...shown, id: "text", z: "3", text: TEXT },
      { ...shown, id: "image", z: "4", image: IMAGE },
    ];
    const offOriginScene: Scene = {
      schema: 2,
      width: Number.POSITIVE_INFINITY,
      height: Number.POSITIVE_INFINITY,
      background: "#fff",
      shapes: Object.fromEntries(shapes.map((shape) => [shape.id, shape])) as Scene["shapes"],
    };

    const written: Record<string, Set<string>> = {};
    for (const [, element = "", attributes = ""] of renderToSVG(offOriginScene).matchAll(
      /<([\w:-]+)((?:\s+[\w:-]+="[^"]*")*)/g,
    )) {
      const names = written[element] ?? new Set<string>();
      written[element] = names;
      for (const [, name = ""] of attributes.matchAll(/([\w:-]+)="[^"]*"/g)) names.add(name);
    }

    expect(
      Object.fromEntries(Object.entries(written).map(([name, set]) => [name, sorted(set)])),
      TELL,
    ).toEqual({
      svg: ["height", "viewBox", "width", "xmlns"],
      rect: ["fill", "height", "width", "x", "y"],
      g: ["filter"],
      filter: ["color-interpolation-filters", "filterUnits", "height", "id", "width", "x", "y"],
      feColorMatrix: ["values"],
      feComposite: ["in", "in2", "operator", "result"],
      feFlood: ["flood-color"],
      feGaussianBlur: ["stdDeviation"],
      feOffset: ["dx", "dy", "result"],
      path: [
        "d",
        "fill",
        "fill-opacity",
        "fill-rule",
        "stroke",
        "stroke-dasharray",
        "stroke-dashoffset",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-miterlimit",
        "stroke-opacity",
        "stroke-width",
        "transform",
      ],
      text: ["fill", "fill-opacity", "font-family", "font-size", "transform", "xml:space"],
      tspan: ["x", "y"],
      image: ["height", "href", "opacity", "preserveAspectRatio", "transform", "width", "x", "y"],
    });
  });
});

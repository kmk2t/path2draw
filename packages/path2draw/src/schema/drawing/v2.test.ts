import { Ajv2020 } from "ajv/dist/2020.js";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import manifest from "../../../package.json" with { type: "json" };
import { fakeCanvas } from "../../../testing/canvas.ts";
import { KEYS, VALUES } from "../../../testing/fields.ts";
import { isRead } from "../../../testing/scenes.ts";
// colocation-ignore: the patterns of the schema are compared with those the reader tests with
import { Z_PATTERN } from "../../core/fractional.ts";
// colocation-ignore: the patterns of the schema are compared with those the reader tests with
import { INLINE_RASTER_DATA_URL } from "../../core/image.ts";
// colocation-ignore: the schema has to accept what the library writes
import { draw } from "../../pointer/attach.ts";
import { drawingSchema } from "./v2.ts";

type Json = Record<string, unknown>;

type Fields = { properties: Record<string, unknown> };

const DRAWING_SCHEMA = drawingSchema as unknown as Fields & {
  description: string;
  properties: { schema: { const: number } };
  $defs: {
    shape: Fields & { properties: { groups: { maxItems: number }; z: { pattern: string } } };
    style: { properties: Record<"fillRule" | "lineCap" | "lineJoin", { enum: string[] }> };
    text: Fields & { properties: { family: { enum: string[] } } };
    image: { properties: Record<string, unknown> & { src: { pattern: string } } };
    repeat: { enum: string[] };
    easing: { enum: string[] };
    to: { enum: string[] };
    id: { pattern: string; not: { enum: string[] } };
    filter: Fields & { properties: { type: { enum: string[] } } };
    motion: {
      oneOf: (Fields & { properties: { type: { const: string }; to?: { $ref: string } } })[];
    };
  };
};

const validate = new Ajv2020({ strict: true, strictRequired: false }).compile(drawingSchema);
const passesSchema = (data: unknown): boolean => validate(data) as boolean;
const passesReader = isRead;
const throughJson = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const PICTURE = "data:image/png;base64,iVBORw0KGgo=";

function written(size: { width: number; height: number } | { infinite: true }): Json {
  const drawing = draw(fakeCanvas(), { ...size, background: "#fff" });
  drawing.update([
    {
      id: "line",
      d: "M10 10L90 60",
      style: {
        strokeStyle: "#1c7ed6",
        lineWidth: 6,
        lineCap: "round",
        lineJoin: "miter",
        miterLimit: 4,
        lineDash: [4, 0],
        lineDashOffset: -1,
        globalAlpha: 0.5,
        shadowColor: "#000",
        shadowBlur: 2,
        shadowOffsetX: -3,
        shadowOffsetY: 3,
        blur: 0,
      },
      transform: [1, 0, 0, 1, 5, 6],
      locked: true,
      motion: { type: "move", x: 40, y: -1, duration: 2, delay: 0, repeat: "alternate" },
      filter: [
        { type: "mosaic", duration: 1, amount: 3, delay: 0, to: "in-out", stay: 0 },
        { type: "glitch", duration: 2, repeat: "loop", easing: "linear" },
      ],
    },
    {
      id: "word",
      d: "M0 0H60V24H0Z",
      style: { fillStyle: "#222", fillRule: "evenodd" },
      text: { value: "Hello", size: 20, family: "sans-serif" },
      hidden: true,
      motion: { type: "rotate", turns: -1, duration: 1 },
    },
    {
      id: "picture",
      d: "M0 0H10V10H0Z",
      style: {},
      image: {
        src: PICTURE,
        width: 10,
        height: 10,
        grayscale: 1,
        sepia: 0,
        brightness: 2,
        contrast: 0,
      },
      motion: { type: "scale", scale: 0, duration: 1 },
    },
    { id: "a", d: "M0 0L1 1", style: {}, motion: { type: "fade", to: "out", duration: 1 } },
    { id: "b", d: "M1 1L2 2", style: {}, motion: { type: "blink", duration: 1, repeat: "loop" } },
  ]);
  const group = drawing.group(["a", "b"]) as string;
  drawing.update([{ id: group, motion: { type: "move", x: 1, y: 2, duration: 3 } }]);
  drawing.update([{ id: group, filter: [{ type: "mosaic", duration: 1 }] }]);
  const data = throughJson(drawing.toJSON()) as unknown as Json;
  drawing.destroy();
  return data;
}

const sheet = written({ width: 800, height: 600 });
const infinite = written({ infinite: true });
const fixtures = import.meta.glob("../../../testing/fixtures/*.json", {
  eager: true,
  import: "default",
});
const saved: Record<string, unknown> = {
  "a sheet": sheet,
  "an infinite canvas": infinite,
  ...Object.fromEntries(
    Object.entries(fixtures).filter(([, data]) => (data as Json | null)?.schema === 2),
  ),
};

const shapesOf = (data: unknown): Json[] => {
  const shapes = (data as Json | null)?.shapes;
  return typeof shapes === "object" && shapes !== null ? (Object.values(shapes) as Json[]) : [];
};

describe("drawingSchema accepts saved drawings", () => {
  it("is written with every field in the drawings of this test", () => {
    const fields = new Set(shapesOf(sheet).flatMap((shape) => Object.keys(shape)));
    expect([...fields].sort()).toEqual([...KEYS.shape].sort());
    expect(infinite.infinite).toBe(true);
  });

  it("reads the schema: 2 drawings of testing/fixtures/", () => {
    expect(Object.keys(saved)).toEqual(
      expect.arrayContaining([
        "../../../testing/fixtures/drawing-0.0.12.json",
        "../../../testing/fixtures/drawing-0.0.22.json",
      ]),
    );
  });

  it.each(Object.entries(saved))("%s", (_name, data) => {
    expect(passesSchema(data), JSON.stringify(validate.errors)).toBe(true);
    expect(passesReader(data)).toBe(true);
  });
});

describe("the number of the path", () => {
  const numberOfPath = Number(/v(\d+)\.test\.ts$/.exec(import.meta.filename)?.[1]);

  it("is the schema that drawingSchema accepts", () => {
    expect(DRAWING_SCHEMA.properties.schema.const).toBe(numberOfPath);
  });

  it("is there for the schema that toJSON() writes", () => {
    expect(Object.keys(manifest.exports)).toContain(`./schema/drawing/v${sheet.schema}`);
    expect(Object.keys(manifest.exports)).toContain(`./schema/drawing/v${infinite.schema}`);
  });
});

function changed(data: unknown, path: string, value: unknown): unknown {
  const copy = structuredClone(data) as Json;
  const keys = path.split(".");
  const last = keys.pop() as string;
  let at: Json = copy;
  for (const key of keys) at = at[key] as Json;
  if (value === undefined) delete at[last];
  else at[last] = value;
  return copy;
}

const shapeId = (name: string): string => `shapes.${name}`;
const groupId = (): string =>
  (shapesOf(sheet).find((s) => s.id === "a") as { groups: string[] }).groups[0] as string;

const BROKEN: readonly (readonly [string, unknown])[] = [
  ["schema", 0],
  ["schema", "2"],
  ["schema", 3],
  ["schema", undefined],
  ["width", 0],
  ["width", "800"],
  ["width", undefined],
  ["height", -1],
  ["height", undefined],
  ["infinite", true],
  ["infinite", false],
  ["background", 1],
  ["background", "a".repeat(201)],
  ["shapes", []],
  ["shapes", undefined],
  ["unknown", 1],
  [`${shapeId("line")}.type`, "circle"],
  [`${shapeId("line")}.type`, undefined],
  [`${shapeId("line")}.id`, "a b"],
  [`${shapeId("line")}.id`, undefined],
  [`${shapeId("line")}.z`, "10"],
  [`${shapeId("line")}.z`, undefined],
  [`${shapeId("line")}.d`, 1],
  [`${shapeId("line")}.d`, undefined],
  [`${shapeId("line")}.transform`, [1, 0, 0, 1, 0]],
  [`${shapeId("line")}.transform`, [1, 0, 0, 1, 0, null]],
  [`${shapeId("line")}.hidden`, false],
  [`${shapeId("line")}.locked`, 1],
  [`${shapeId("line")}.unknown`, 1],
  [`${shapeId("line")}.toString`, 1],
  [`${shapeId("line")}.style`, undefined],
  [`${shapeId("line")}.style`, []],
  [`${shapeId("line")}.style.unknown`, 1],
  [`${shapeId("line")}.style.fillStyle`, 1],
  [`${shapeId("line")}.style.fillRule`, "odd"],
  [`${shapeId("line")}.style.strokeStyle`, "a".repeat(201)],
  [`${shapeId("line")}.style.lineWidth`, 0],
  [`${shapeId("line")}.style.lineCap`, "flat"],
  [`${shapeId("line")}.style.lineJoin`, "flat"],
  [`${shapeId("line")}.style.miterLimit`, 0],
  [`${shapeId("line")}.style.lineDash`, [-1]],
  [`${shapeId("line")}.style.lineDashOffset`, "0"],
  [`${shapeId("line")}.style.globalAlpha`, 2],
  [`${shapeId("line")}.style.shadowColor`, null],
  [`${shapeId("line")}.style.shadowBlur`, -1],
  [`${shapeId("line")}.style.shadowOffsetX`, "1"],
  [`${shapeId("line")}.style.shadowOffsetY`, null],
  [`${shapeId("line")}.style.blur`, -1],
  [`${shapeId("word")}.text`, "Hello"],
  [`${shapeId("word")}.text.value`, 1],
  [`${shapeId("word")}.text.size`, 0],
  [`${shapeId("word")}.text.family`, "cursive"],
  [`${shapeId("word")}.text.unknown`, 1],
  [`${shapeId("word")}.image`, { src: PICTURE, width: 1, height: 1 }],
  [`${shapeId("picture")}.image`, PICTURE],
  [`${shapeId("picture")}.image.src`, "https://example.com/a.png"],
  [`${shapeId("picture")}.image.width`, 0],
  [`${shapeId("picture")}.image.height`, undefined],
  [`${shapeId("picture")}.image.grayscale`, 2],
  [`${shapeId("picture")}.image.sepia`, -1],
  [`${shapeId("picture")}.image.brightness`, -1],
  [`${shapeId("picture")}.image.contrast`, "1"],
  [`${shapeId("picture")}.image.unknown`, 1],
  [`${shapeId("a")}.groups`, []],
  [`${shapeId("a")}.groups`, "g"],
  [`${shapeId("a")}.groups`, ["g", "g"]],
  [`${shapeId("a")}.groups`, Array.from({ length: 33 }, (_, i) => `g${i}`)],
  [`${shapeId("a")}.groups`, ["__proto__"]],
  [`${shapeId("a")}.groups`, undefined],
  [`${shapeId("a")}.groupMotions`, {}],
  [`${shapeId("a")}.groupMotions`, []],
  [`${shapeId("line")}.motion`, "move"],
  [`${shapeId("line")}.motion.type`, "spin"],
  [`${shapeId("line")}.motion.x`, undefined],
  [`${shapeId("line")}.motion.y`, "1"],
  [`${shapeId("line")}.motion.duration`, 0],
  [`${shapeId("line")}.motion.delay`, -1],
  [`${shapeId("line")}.motion.repeat`, "twice"],
  [`${shapeId("line")}.motion.unknown`, 1],
  [`${shapeId("line")}.motion.toString`, 1],
  [`${shapeId("line")}.motion.turns`, 1],
  [`${shapeId("word")}.motion.turns`, "1"],
  [`${shapeId("picture")}.motion.scale`, -1],
  [`${shapeId("a")}.motion.to`, "away"],
  [`${shapeId("b")}.motion.duration`, undefined],
];

describe("a broken value is refused by the schema and by draw", () => {
  it.each(BROKEN)("%s = %j", (path, value) => {
    const data = changed(sheet, path, value);
    expect(passesReader(data)).toBe(false);
    expect(passesSchema(data)).toBe(false);
  });

  it("a broken motion of a group", () => {
    const data = changed(sheet, `shapes.a.groupMotions.${groupId()}.duration`, 0);
    expect(passesReader(data)).toBe(false);
    expect(passesSchema(data)).toBe(false);
  });

  it("an infinite canvas with a size", () => {
    for (const path of ["width", "height"]) {
      const data = changed(infinite, path, 800);
      expect(passesReader(data), path).toBe(false);
      expect(passesSchema(data), path).toBe(false);
    }
  });
});

const LONG_IN_UNITS = "\u{1F600}".repeat(101);

describe("where the schema and the reader differ", () => {
  it("the key of a shape is its id", () => {
    const data = changed(sheet, "shapes.line.id", "other");
    expect(passesReader(data)).toBe(false);
    expect(passesSchema(data)).toBe(true);
    expect(DRAWING_SCHEMA.description).toContain("key of a shape");
  });

  it("the keys of groupMotions are in the groups of the shape", () => {
    const data = changed(sheet, "shapes.a.groups", ["other"]);
    expect(passesReader(data)).toBe(false);
    expect(passesSchema(data)).toBe(true);
    expect(DRAWING_SCHEMA.description).toContain("keys of groupMotions and groupFilters");
  });

  it.each([
    "background",
    "shapes.line.style.strokeStyle",
    "shapes.line.style.shadowColor",
    "shapes.word.style.fillStyle",
  ])("the reader counts the length of %s in UTF-16 code units", (path) => {
    const data = changed(sheet, path, LONG_IN_UNITS);
    expect(passesReader(data)).toBe(false);
    expect(passesSchema(data)).toBe(true);
    expect(DRAWING_SCHEMA.description).toContain("UTF-16 code units");
  });
});

function places(value: unknown, path: string[] = []): string[][] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    [...path, key],
    ...places(child, [...path, key]),
  ]);
}

const POOL: readonly unknown[] = [
  null,
  true,
  false,
  0,
  1,
  2,
  -1,
  0.5,
  33,
  "",
  "0",
  "1",
  "a",
  "a b",
  "__proto__",
  "constructor",
  "toString",
  "path",
  "stroke",
  "move",
  "rotate",
  "scale",
  "fade",
  "blink",
  "draw",
  "morph",
  "in",
  "loop",
  "serif",
  "round",
  "nonzero",
  "#fff",
  "M0 0",
  PICTURE,
  "a".repeat(201),
  LONG_IN_UNITS,
  [],
  ["a"],
  ["a", "a"],
  [1, 0, 0, 1, 0, 0],
  {},
  [{ type: "glitch", duration: 1 }],
  { type: "glitch", duration: 1 },
  { type: "mosaic", duration: 1, to: "in" },
  "glitch",
  "mosaic",
  { type: "blink", duration: 1 },
  { type: "draw", duration: 1 },
  { type: "morph", d: "M0 0", duration: 1 },
  { type: "morph", d: "M0 0", to: "in", duration: 1 },
  { type: "morph", duration: 1 },
  { value: "x", size: 1, family: "serif" },
  { src: PICTURE, width: 1, height: 1 },
];

const { motion, ...flat } = KEYS;
const NAMES = [
  ...new Set(["points", "pressures", ...Object.values({ ...flat, ...motion }).flat()]),
];

const change = fc.record({
  at: fc.nat(),
  kind: fc.constantFrom("set", "delete", "add", "copy"),
  value: fc.constantFrom(...POOL),
  name: fc.constantFrom(...NAMES, "unknown", "__proto__", "toString"),
  from: fc.nat(),
});

function apply(data: unknown, changes: readonly Change[]): unknown {
  let text = JSON.stringify(data);
  for (const { at, kind, value, name, from } of changes) {
    const copy = JSON.parse(text);
    const all = places(copy);
    const path = all[at % all.length];
    if (!path) continue;
    let parent = copy;
    for (const key of path.slice(0, -1)) parent = parent[key];
    const key = path.at(-1) as string;
    const other = all[from % all.length] as string[];
    if (kind === "delete") delete parent[key];
    else if (kind === "set") parent[key] = value;
    else if (kind === "copy") parent[key] = other.reduce((o, k) => o?.[k], JSON.parse(text));
    else if (Array.isArray(parent)) parent.push(value);
    else Object.defineProperty(parent, name, { value, enumerable: true, configurable: true });
    text = JSON.stringify(copy);
  }
  return JSON.parse(text);
}

type Change = typeof change extends fc.Arbitrary<infer T> ? T : never;

const rulesHold = (data: unknown): boolean => {
  const shapes = (data as Json).shapes;
  return Object.entries((shapes ?? {}) as Json).every(([key, shape]) => {
    const { id, groups, groupMotions, groupFilters } = (shape ?? {}) as Json;
    return (
      id === key &&
      Object.keys({ ...(groupMotions as Json), ...(groupFilters as Json) }).every((g) =>
        (groups as unknown[])?.includes(g),
      )
    );
  });
};

const colorsFit = (data: unknown): boolean => {
  const colors = shapesOf(data).flatMap((shape) => {
    const style = (shape?.style ?? {}) as Json;
    return [style.fillStyle, style.strokeStyle, style.shadowColor];
  });
  return [(data as Json).background, ...colors].every(
    (color) => typeof color !== "string" || color.length <= 200,
  );
};

const coveredBySchema = (data: unknown): boolean =>
  (data as Json).schema !== 1 && !shapesOf(data).some((shape) => shape?.type === "stroke");

describe("random changes of a drawing get the same answer from the schema and the reader", () => {
  it("apart from the two rules and the count of the length of a color", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(sheet, infinite),
        fc.array(change, { minLength: 1, maxLength: 3 }),
        (base, changes) => {
          const data = apply(base, changes) as Json;
          fc.pre(coveredBySchema(data));
          expect(passesReader(data)).toBe(passesSchema(data) && rulesHold(data) && colorsFit(data));
        },
      ),
      { numRuns: 3000 },
    );
  });
});

describe("the fields of the schema are those of the reader", () => {
  const { $defs, properties } = DRAWING_SCHEMA;
  const names = (schema: { properties: object }): string[] => Object.keys(schema.properties).sort();
  const sorted = (keys: readonly string[]): string[] => [...keys].sort();

  it("of a drawing", () => {
    expect(names({ properties })).toEqual(sorted(KEYS.drawing));
  });

  it("of a shape", () => {
    expect(names($defs.shape)).toEqual(sorted(KEYS.shape));
  });

  it("of a style, a text and an image", () => {
    expect(names($defs.style)).toEqual(sorted(KEYS.style));
    expect(names($defs.text)).toEqual(sorted(KEYS.text));
    expect(names($defs.image)).toEqual(sorted(KEYS.image));
  });

  it("of a filter", () => {
    expect(names($defs.filter)).toEqual(sorted(KEYS.filter));
    expect($defs.filter.properties.type.enum).toEqual(VALUES.filter);
  });

  it("of every kind of motion", () => {
    const kinds = Object.fromEntries(
      $defs.motion.oneOf.map((kind) => [kind.properties.type.const, names(kind)]),
    );
    expect(kinds).toEqual(
      Object.fromEntries(Object.entries(KEYS.motion).map(([k, keys]) => [k, sorted(keys)])),
    );
  });

  it("allows the values of the reader", () => {
    const { style, text, shape, repeat, easing, to, motion } = $defs;
    expect(style.properties.fillRule.enum).toEqual(VALUES.fillRule);
    expect(style.properties.lineCap.enum).toEqual(VALUES.lineCap);
    expect(style.properties.lineJoin.enum).toEqual(VALUES.lineJoin);
    expect(text.properties.family.enum).toEqual(VALUES.family);
    expect(repeat.enum).toEqual(VALUES.repeat);
    for (const type of ["fade", "draw"]) {
      expect(
        motion.oneOf.find((kind) => kind.properties.type.const === type)?.properties.to?.$ref,
      ).toBe("#/$defs/to");
    }
    expect(to.enum).toEqual(VALUES.to);
    expect(easing.enum).toEqual(VALUES.easing);
    expect(shape.properties.z.pattern).toBe(Z_PATTERN.source);
    // `source` writes "/" as "\\/", which the pattern of a JSON Schema does not need
    const source = INLINE_RASTER_DATA_URL.source.replaceAll("\\/", "/");
    expect($defs.image.properties.src.pattern).toBe(source);
  });

  it("has the patterns and the most groups of the reader", () => {
    const { id, shape, image } = $defs;
    const agree = (path: string, pattern: string) =>
      fc.assert(
        fc.property(
          fc.stringMatching(new RegExp(pattern)),
          fc.nat(),
          fc.constantFrom("", "0", "é", " ", "=", "/", "\n", "a".repeat(64)),
          (fits, at, more) => {
            const place = at % (fits.length + 1);
            for (const value of [fits, fits.slice(0, place) + more + fits.slice(place)]) {
              const data = changed(sheet, path, path.endsWith("groups") ? [value] : value);
              expect(passesReader(data), value).toBe(passesSchema(data));
            }
          },
        ),
        { numRuns: 50 },
      );
    agree("shapes.line.z", shape.properties.z.pattern);
    agree("shapes.picture.image.src", image.properties.src.pattern);
    agree("shapes.word.groups", id.pattern);
    for (const name of [...id.not.enum, "toString"]) {
      const data = changed(sheet, "shapes.word.groups", [name]);
      expect(passesReader(data), name).toBe(name === "toString");
      expect(passesSchema(data), name).toBe(name === "toString");
    }
    const groups = (count: number) => Array.from({ length: count }, (_, i) => `g${i}`);
    const most = shape.properties.groups.maxItems;
    expect(passesReader(changed(sheet, "shapes.word.groups", groups(most)))).toBe(true);
    expect(passesReader(changed(sheet, "shapes.word.groups", groups(most + 1)))).toBe(false);
  });
});

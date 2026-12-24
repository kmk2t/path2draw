import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { type Drawing, type DrawingChange, draw, type ShapeDraft } from "../index.ts";
import { planReplacement } from "./replace-image.ts";

afterEach(() => vi.unstubAllGlobals());

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PIXELS = { width: 100, height: 50 };
const BOX = { width: 400, height: 100 };
const LINE = "M0 0L10 10";

const picture = (more: object = {}) => ({
  id: "picture",
  d: `M0 0H${BOX.width}V${BOX.height}H0Z`,
  image: { src: PIXEL, ...BOX },
  ...more,
});

const traced = (count = 2): ShapeDraft[] =>
  Array.from({ length: count }, (_, i) => ({
    d: `M${i} 0L10 10`,
    style: { fillStyle: "#123456" },
    ...(count > 1 && { groups: ["traced"] }),
  }));

const open = (...shapes: object[]): Drawing => {
  const drawing = draw(fakeCanvas(), { width: 800, height: 600 });
  drawing.update(shapes as ShapeDraft[]);
  return drawing;
};

const replace = (drawing: Drawing, drafts = traced()) => {
  const replacement = planReplacement(drawing, "picture", PIXELS, drafts);
  if (!replacement) throw new Error("there is no image to replace");
  replacement.write();
  return replacement.ids;
};

const order = (drawing: Drawing) => drawing.shapes.map((shape) => shape.id);

type Six = readonly [number, number, number, number, number, number];
const on = ([a, b, c, d, e, f]: Six, x: number, y: number) =>
  [a * x + c * y + e, b * x + d * y + f] as const;

describe("the place of the shapes", () => {
  const turn = Math.PI / 6;
  it.each<[string, Six]>([
    ["as it was put in", [1, 0, 0, 1, 0, 0]],
    ["moved and larger", [3, 0, 0, 3, 40, 20]],
    ["turned", [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 70, 30]],
    ["mirrored", [-1, 0, 0, 1, 500, 0]],
  ])("is the box of the image, corner on corner: %s", (_, transform) => {
    const drawing = open(picture({ transform }));
    const [id] = replace(drawing);
    const matrix = drawing.getByIds([id as string])[0]?.transform as Six;
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const pixel = on(matrix, x * PIXELS.width, y * PIXELS.height);
      const corner = on(transform, x * BOX.width, y * BOX.height);
      expect(pixel[0]).toBeCloseTo(corner[0], 9);
      expect(pixel[1]).toBeCloseTo(corner[1], 9);
    }
  });

  it("keeps a transform of the shape itself, under that of the image", () => {
    const drawing = open(picture());
    const [id] = replace(drawing, [{ d: LINE, transform: [1, 0, 0, 1, 10, 5] }]);
    const matrix = drawing.getByIds([id as string])[0]?.transform as Six;
    expect(on(matrix, 0, 0)).toEqual([40, 10]);
  });
});

describe("the stacking order", () => {
  it("is that of the image, the shapes in the order they came", () => {
    const drawing = open({ id: "below", d: LINE }, picture(), { id: "above", d: LINE });
    const ids = replace(drawing, traced(500));
    expect(order(drawing)).toEqual(["below", ...ids, "above"]);
    expect(Math.max(...drawing.shapes.map(({ z }) => z.length))).toBeLessThan(8);
  });

  it("holds when the image and the shape above it have the same z", () => {
    const drawing = open({ id: "a", d: LINE, z: "V" }, picture({ z: "V" }), {
      id: "z",
      d: LINE,
      z: "V",
      locked: true,
    });
    expect(order(drawing)).toEqual(["a", "picture", "z"]);
    const ids = replace(drawing);
    expect(order(drawing)).toEqual(["a", ...ids, "z"]);
  });
});

describe("what the shapes take over", () => {
  it("is the opacity of the image", () => {
    const drawing = open(picture({ style: { globalAlpha: 0.5 } }));
    const ids = replace(drawing, [{ d: LINE }, { d: LINE, style: { globalAlpha: 0.5 } }]);
    const alphas = drawing.getByIds(ids).map((shape) => shape.style.globalAlpha);
    expect(alphas).toEqual([0.5, 0.25]);
  });

  const groupsAfter = (own: string[], drafts: ShapeDraft[]) => {
    const drawing = open(picture({ groups: own }));
    return drawing.getByIds(replace(drawing, drafts)).map((shape) => shape.groups);
  };
  const nested = (count: number) => Array.from({ length: count }, (_, i) => `g${i}`);

  it("is its groups, with the new one inside them", () => {
    expect(groupsAfter(["face"], traced())).toEqual([
      ["face", "traced"],
      ["face", "traced"],
    ]);
  });

  it("is its groups alone for one shape", () => {
    expect(groupsAfter(["face"], traced(1))).toEqual([["face"]]);
    expect(groupsAfter([], traced(1))).toEqual([undefined]);
  });

  it("leaves the new group out where it would be one too many", () => {
    expect(groupsAfter(nested(31), traced())[0]).toHaveLength(32);
    expect(groupsAfter(nested(32), traced())).toEqual([nested(32), nested(32)]);
  });
});

describe("the write", () => {
  it("is one step of undo, which brings back the same image", () => {
    const drawing = open({ id: "below", d: LINE }, picture({ transform: [2, 0, 0, 2, 9, 9] }), {
      id: "above",
      d: LINE,
    });
    const before = drawing.toJSON();
    const ids = replace(drawing);
    const after = drawing.toJSON();
    expect(drawing.getByIds(["picture"])).toEqual([]);
    drawing.undo();
    expect(drawing.toJSON()).toEqual(before);
    drawing.redo();
    expect(drawing.toJSON()).toEqual(after);
    expect(order(drawing)).toEqual(["below", ...ids, "above"]);
  });

  it("keeps moving with the groups of the image", () => {
    const spin = { type: "rotate", turns: 1, duration: 2 } as const;
    const drawing = open(picture({ groups: ["g"] }), { id: "b", d: LINE, groups: ["g"] });
    drawing.update([{ id: "g", motion: spin }]);
    for (const shape of drawing.getByIds(replace(drawing))) {
      expect(shape.groups?.[0]).toBe("g");
      expect(shape.groupMotions).toEqual({ g: spin });
    }
  });

  it("calls onChange once, with the image as null and every shape", () => {
    const drawing = open(picture());
    const changes: DrawingChange[] = [];
    drawing.onChange((change) => changes.push(change));
    const ids = replace(drawing);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.shapes).toEqual({
      picture: null,
      ...Object.fromEntries(drawing.getByIds(ids).map((shape) => [shape.id, shape])),
    });
  });

  it("does not happen when a shape is broken", () => {
    const drawing = open(picture());
    const before = drawing.toJSON();
    expect(() => planReplacement(drawing, "picture", PIXELS, [{ d: "nonsense" }])).toThrow();
    expect(drawing.toJSON()).toEqual(before);
  });

  it("finds nothing to replace without the image", () => {
    const drawing = open({ id: "a", d: LINE });
    expect(planReplacement(drawing, "picture", PIXELS, traced())).toBeUndefined();
    expect(planReplacement(drawing, "a", PIXELS, traced())).toBeUndefined();
  });
});

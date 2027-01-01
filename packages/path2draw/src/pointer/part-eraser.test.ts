import { describe, expect, it } from "vitest";
import { type FakeStore, fakeStore, type Shape } from "../../testing/fake-store.ts";
import { sample, toolOn } from "../../testing/tool.ts";
// colocation-ignore: the patches have to be ones that a store takes
import { createSceneStore } from "../core/memory-store.ts";
import { partEraserTool } from "./part-eraser.ts";

const LINE = { strokeStyle: "#1f2328", lineWidth: 2 };
const FILL = "#f08c00";

function eraseAt(d: string, x: number, y: number): Shape[] {
  const store = fakeStore([
    { type: "path", id: "a", z: "a", d, style: { ...LINE, fillStyle: FILL } },
  ]);
  const hit = { test: () => true, pick: () => undefined };
  toolOn(partEraserTool({ radius: 4 }), store, { hit })
    .press(sample(x, y))
    ?.end?.(sample(x, y));
  return Object.values(store.getScene().shapes);
}

describe("partEraserTool on a filled line", () => {
  it("keeps the fill of an open line that has an inside, and leaves the rest of its line above it", () => {
    const shapes = eraseAt("M10 10L90 10L50 60", 50, 10);
    expect(shapes.filter((s) => s.style.strokeStyle === undefined)).toEqual([
      expect.objectContaining({ id: "a", style: { fillStyle: FILL } }),
    ]);
    expect(shapes.filter((s) => s.style.strokeStyle !== undefined)).toHaveLength(2);
  });

  it.each([
    ["a straight line of two points", "M10 10L90 10"],
    ["a straight line of three points", "M10 10L50 10L90 10"],
    ["a dot of the pen", "M50 10l0.01 0"],
  ])("cuts %s like a line without a fill, as its fill covers nothing", (_, d) => {
    const shapes = eraseAt(d, 50, 10);
    expect(shapes.every((s) => s.style.strokeStyle !== undefined)).toBe(true);
  });
});

const textShape = (more: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id: "t",
    z: "t",
    d: "M0 0H40V12H0Z",
    style: { fillStyle: FILL },
    text: { value: "Hello", size: 10, family: "sans-serif" },
    ...more,
  }) as Shape;

describe("partEraserTool on a text", () => {
  it("removes it whole, in one undo step, also with an outline color", () => {
    for (const style of [{ fillStyle: FILL }, { fillStyle: FILL, ...LINE }]) {
      const store = fakeStore([textShape({ style })]);
      const { drafts, press } = toolOn(partEraserTool({ radius: 4 }), store, {
        hit: { test: (shape) => shape.id === "t", pick: () => undefined },
      });
      const drag = press(sample(20, 6));
      drag?.move?.([sample(25, 6)]);
      drag?.end?.(sample(30, 6));
      expect(store.getScene().shapes).toEqual({});
      expect(store.steps).toHaveLength(1);
      expect(drafts.at(0)).toEqual([{ op: "delete", id: "t" }]);
    }
  });

  it("leaves it when the eraser does not touch it", () => {
    const store = fakeStore([textShape()]);
    const before = store.getScene();
    toolOn(partEraserTool({ radius: 4 }), store, {
      hit: { test: () => false, pick: () => undefined },
    })
      .press(sample(80, 80))
      ?.end?.(sample(80, 80));
    expect(store.getScene()).toBe(before);
  });
});

const imageShape = (more: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id: "i",
    z: "i",
    d: "M0 0H40V30H0Z",
    style: {},
    image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
    ...more,
  }) as Shape;

describe("partEraserTool on an image", () => {
  it("removes it whole, in one undo step, also with an outline color in its style", () => {
    for (const style of [{}, { ...LINE }]) {
      const store = fakeStore([imageShape({ style })]);
      const { drafts, press } = toolOn(partEraserTool({ radius: 4 }), store, {
        hit: { test: (shape) => shape.id === "i", pick: () => undefined },
      });
      const drag = press(sample(20, 15));
      drag?.move?.([sample(25, 15)]);
      drag?.end?.(sample(30, 15));
      expect(store.getScene().shapes).toEqual({});
      expect(store.steps).toHaveLength(1);
      expect(drafts.at(0)).toEqual([{ op: "delete", id: "i" }]);
    }
  });

  it("leaves it when the eraser does not touch it, or may not", () => {
    const store = fakeStore([imageShape()]);
    const before = store.getScene();
    toolOn(partEraserTool({ radius: 4 }), store, {
      hit: { test: () => false, pick: () => undefined },
    })
      .press(sample(80, 80))
      ?.end?.(sample(80, 80));
    toolOn(partEraserTool({ radius: 4 }), store, {
      hit: { test: () => true, pick: () => undefined },
      touchable: () => false,
    })
      .press(sample(20, 15))
      ?.end?.(sample(20, 15));
    expect(store.getScene()).toBe(before);
  });
});

describe("partEraserTool and shapes it may not touch", () => {
  const line = (): Shape => ({ type: "path", id: "a", z: "a", d: "M10 10L90 10", style: LINE });
  const hit = { test: () => true, pick: () => undefined };

  it("does not cut a line that env.touchable refuses", () => {
    const store = fakeStore([line()]);
    const before = store.getScene();
    toolOn(partEraserTool({ radius: 4 }), store, { hit, touchable: () => false })
      .press(sample(50, 10))
      ?.end?.(sample(50, 10));
    expect(store.getScene()).toBe(before);
    expect(store.steps).toEqual([]);
  });

  it("leaves a text that env.touchable refuses", () => {
    const store = fakeStore([textShape()]);
    const before = store.getScene();
    toolOn(partEraserTool({ radius: 4 }), store, { hit, touchable: () => false })
      .press(sample(20, 6))
      ?.end?.(sample(20, 6));
    expect(store.getScene()).toBe(before);
  });

  it("leaves a line as it was when env.touchable started to refuse it during the press", () => {
    const store = fakeStore([line()]);
    const before = store.getScene();
    let frozen = false;
    const drag = toolOn(partEraserTool({ radius: 4 }), store, {
      hit,
      touchable: () => !frozen,
    }).press(sample(50, 10));
    frozen = true;
    drag?.end?.(sample(50, 10));
    expect(store.getScene()).toBe(before);
    expect(store.steps).toEqual([]);
  });
});

describe("the part eraser on a line of a group", () => {
  it("leaves the pieces in the group of the line", () => {
    const groups = ["body", "eye"];
    const store = fakeStore([
      { type: "path", id: "a", z: "a", d: "M10 10L90 10", style: LINE, groups },
      { type: "path", id: "b", z: "b", d: "M10 90L90 90", style: LINE, groups },
    ]);
    const hit = { test: (shape: Shape) => shape.id === "a", pick: () => undefined };
    toolOn(partEraserTool({ radius: 4 }), store, { hit })
      .press(sample(50, 10))
      ?.end?.(sample(50, 10));
    const shapes = Object.values(store.getScene().shapes);
    expect(shapes).toHaveLength(3);
    for (const shape of shapes) expect(shape).toMatchObject({ groups });
  });
});

it("the pieces of a line that turns into another do not all turn into it", () => {
  const motion = { type: "morph", d: "M0 0L9 9", duration: 1 } as const;
  const piecesAfter = (x: number) => {
    const line = { type: "path", id: "a", z: "a", d: "M10 10L90 10", style: LINE, motion } as const;
    // Not the fake one, which takes patches that a store refuses
    const store = createSceneStore({ schema: 2, width: 100, height: 100, shapes: { a: line } });
    const hit = { test: () => true, pick: () => undefined };
    toolOn(partEraserTool({ radius: 4 }), store as unknown as FakeStore, { hit })
      .press(sample(x, 10))
      ?.end?.(sample(x, 10));
    return Object.values(store.getScene().shapes);
  };
  expect(piecesAfter(90)).toEqual([expect.objectContaining({ motion })]);
  const pieces = piecesAfter(50);
  expect(pieces).toHaveLength(2);
  for (const piece of pieces) expect(piece).not.toHaveProperty("motion");
});

it("a line that is erased does not come back with the form its shape turns into", () => {
  const style = { fillStyle: "#f00", ...LINE };
  const motion = { type: "morph", d: "M0 0L9 9L0 9Z", style, duration: 1 } as const;
  const box = { type: "path", id: "a", z: "a", d: "M10 10H90V90H10Z", style, motion } as const;
  const store = createSceneStore({ schema: 2, width: 100, height: 100, shapes: { a: box } });
  const hit = { test: () => true, pick: () => undefined };
  toolOn(partEraserTool({ radius: 4 }), store as unknown as FakeStore, { hit })
    .press(sample(50, 10))
    ?.end?.(sample(50, 10));
  const fill = { fillStyle: "#f00" };
  expect(store.getScene().shapes.a).toMatchObject({ style: fill, motion: { style: fill } });
  expect(store.getScene().shapes.a?.style).toEqual(fill);
  expect((store.getScene().shapes.a as { motion?: object }).motion).toEqual({
    ...motion,
    style: fill,
  });
});

it("the pieces of a line keep moving with its group", () => {
  const groupMotions = { g: { type: "blink", duration: 1 } } as const;
  const line = { type: "path", id: "a", z: "a", d: "M10 10L90 10", style: LINE } as const;
  const store = fakeStore([{ ...line, groups: ["g"], groupMotions } as Shape]);
  const hit = { test: () => true, pick: () => undefined };
  toolOn(partEraserTool({ radius: 4 }), store, { hit })
    .press(sample(50, 10))
    ?.end?.(sample(50, 10));
  const pieces = Object.values(store.getScene().shapes);
  expect(pieces).toHaveLength(2);
  for (const piece of pieces) expect(piece).toMatchObject({ groups: ["g"], groupMotions });
});

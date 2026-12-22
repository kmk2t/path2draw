import { describe, expect, expectTypeOf, it } from "vitest";
import { fakeStore, type Patch, type Shape } from "../../testing/fake-store.ts";
import { sample, toolOn } from "../../testing/tool.ts";
import { type EraserToolOptions, eraserTool } from "./eraser.ts";

function runDrag(options: Parameters<typeof eraserTool>[0]): void {
  const store = fakeStore([
    {
      type: "path",
      id: "a",
      z: "a",
      d: "M10 10L50 50",
      style: { strokeStyle: "#000", lineWidth: 2 },
    },
  ]);
  const hit = { test: () => false, pick: () => undefined };
  const drag = toolOn(eraserTool(options), store, { hit }).press(sample(10, 10));
  drag?.move?.([sample(50, 50)]);
  drag?.end?.(sample(50, 50));
}

describe("eraserTool radius validation", () => {
  it.each([false, true])("rejects static 0, negative, NaN, and Infinity (part: %s)", (part) => {
    for (const radius of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => eraserTool({ part, radius })).toThrow(RangeError);
    }
    expect(() => eraserTool({ part, radius: "4" as never })).toThrow(TypeError);
  });

  it.each([false, true])(
    "validates dynamic radius callback return values without hanging (part: %s)",
    (part) => {
      for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => runDrag({ part, radius: () => bad })).toThrow(RangeError);
      }
      for (const bad of [undefined, null, "8"]) {
        expect(() => runDrag({ part, radius: () => bad as never })).toThrow(TypeError);
      }
      expect(() => runDrag({ part, radius: () => 4 })).not.toThrow();
    },
  );
});

describe("eraserTool and shapes it may not touch", () => {
  const line = (id: string, z: string): Shape => ({
    type: "path",
    id,
    z,
    d: "M10 10L50 50",
    style: { strokeStyle: "#000", lineWidth: 2 },
  });
  const hit = { test: () => true, pick: () => undefined };
  const deletes = (patches: readonly Patch[]): string[] =>
    patches.flatMap((p) => (p.op === "delete" ? [p.id] : []));

  it("skips a shape that env.touchable refuses, also in the draft", () => {
    const store = fakeStore([line("a", "a"), line("b", "b")]);
    const { drafts, press } = toolOn(eraserTool(), store, {
      hit,
      touchable: (shape) => shape.id !== "b",
    });
    const drag = press(sample(10, 10));
    drag?.move?.([sample(30, 30)]);
    drag?.end?.(sample(50, 50));
    expect(Object.keys(store.getScene().shapes)).toEqual(["b"]);
    for (const draft of drafts) expect(deletes(draft)).not.toContain("b");
  });

  it("keeps a shape that was locked during the press, and erases the others in one step", () => {
    const store = fakeStore([line("a", "a"), line("b", "b")]);
    const drag = toolOn(eraserTool(), store, { hit }).press(sample(10, 10));
    store.apply({ op: "update", id: "a", props: { locked: true } });
    const before = store.steps.length;
    drag?.end?.(sample(20, 20));
    expect(Object.keys(store.getScene().shapes)).toEqual(["a"]);
    expect(store.steps.length).toBe(before + 1);
  });

  it("keeps a shape that env.touchable started to refuse during the press", () => {
    const store = fakeStore([line("a", "a"), line("b", "b")]);
    let frozen = false;
    const drag = toolOn(eraserTool(), store, {
      hit,
      touchable: (shape) => !(frozen && shape.id === "a"),
    }).press(sample(10, 10));
    frozen = true;
    drag?.end?.(sample(20, 20));
    expect(Object.keys(store.getScene().shapes)).toEqual(["a"]);
  });
});

describe("eraserTool on a text", () => {
  it("removes the text it touches whole, in one undo step", () => {
    const text: Shape = {
      type: "path",
      id: "t",
      z: "t",
      d: "M0 0H40V12H0Z",
      style: { fillStyle: "#123" },
      text: { value: "Hello", size: 10, family: "serif" },
    };
    const store = fakeStore([text]);
    const hit = { test: (shape: Shape) => shape.id === "t", pick: () => undefined };
    toolOn(eraserTool(), store, { hit }).press(sample(20, 6))?.end?.(sample(20, 6));
    expect(store.getScene().shapes).toEqual({});
    expect(store.steps).toHaveLength(1);
  });
});

describe("eraserTool on an image", () => {
  it("removes the image it touches whole, in one undo step", () => {
    const image: Shape = {
      type: "path",
      id: "i",
      z: "i",
      d: "M0 0H40V30H0Z",
      style: {},
      image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
    };
    const store = fakeStore([image]);
    const hit = { test: (shape: Shape) => shape.id === "i", pick: () => undefined };
    toolOn(eraserTool(), store, { hit }).press(sample(20, 15))?.end?.(sample(20, 15));
    expect(store.getScene().shapes).toEqual({});
    expect(store.steps).toHaveLength(1);
  });
});

describe("eraserTool options", () => {
  it("every option is optional, and so is the options object", () => {
    expectTypeOf<Record<never, never>>().toExtend<EraserToolOptions>();
    expectTypeOf(eraserTool).toBeCallableWith();
  });
});

describe("eraserTool on a line of a group", () => {
  it("removes that line only", () => {
    const line = (id: string): Shape => ({
      type: "path",
      id,
      z: id,
      d: "M10 10L50 50",
      style: { strokeStyle: "#000", lineWidth: 2 },
      groups: ["body"],
    });
    const store = fakeStore([line("a"), line("b")]);
    const hit = { test: (shape: Shape) => shape.id === "a", pick: () => undefined };
    toolOn(eraserTool(), store, { hit }).press(sample(10, 10))?.end?.(sample(10, 10));
    expect(store.getScene().shapes).toEqual({ b: line("b") });
  });
});

import { describe, expect, it } from "vitest";
import { sampleScene } from "../../testing/scene.ts";
import { createSceneStore } from "./memory-store.ts";
import { sameValues, withChanges } from "./shape-changes.ts";
import type { Scene, Shape } from "./types.ts";

const sample = (): Scene => sampleScene() as unknown as Scene;

const line: Shape = {
  type: "path",
  id: "c",
  z: "l",
  d: "M0 0L5 5",
  style: { strokeStyle: "#000" },
};

describe("withChanges", () => {
  it("puts a shape, removes one for null, and leaves the others as they are", () => {
    const { shapes } = sample();
    const next = withChanges(shapes, { c: line, a: null });
    expect(Object.keys(next).sort()).toEqual(["b", "c"]);
    expect(next.b).toBe(shapes.b);
    expect(next.c).toBe(line);
    expect(shapes.a).toBeDefined();
  });

  it("replaces a shape whole", () => {
    const { shapes } = sample();
    const a: Shape = { ...line, id: "a" };
    expect(withChanges(shapes, { a }).a).toBe(a);
  });

  it("gives back the same object when nothing changes", () => {
    const { shapes } = sample();
    expect(withChanges(shapes, {})).toBe(shapes);
    expect(withChanges(shapes, { none: null })).toBe(shapes);
    expect(withChanges(shapes, { a: shapes.a as Shape })).toBe(shapes);
  });
});

describe("sameValues", () => {
  const a = sample().shapes.a as Shape;

  it("is true for a copy, whatever the order of the properties", () => {
    const copy = JSON.parse(JSON.stringify(a));
    expect(sameValues(a, copy)).toBe(true);
    const { style, ...rest } = copy;
    const reordered = { style: Object.fromEntries(Object.entries(style).reverse()), ...rest };
    expect(sameValues(a, reordered)).toBe(true);
  });

  it("counts a property that is undefined as left out", () => {
    expect(sameValues(a, { ...a, hidden: undefined })).toBe(true);
    expect(sameValues({ ...a, style: { ...a.style, lineWidth: undefined } }, a)).toBe(true);
  });

  const changes: [string, Partial<Shape>][] = [
    ["z", { z: "x" }],
    ["path data", { d: "M1 1L2 2" } as Partial<Shape>],
    ["a style", { style: { ...a.style, globalAlpha: 1 } }],
    ["the dash", { style: { ...a.style, lineDash: [2, 4] } }],
    ["a style added", { style: { ...a.style, strokeStyle: "#000" } }],
    ["transform", { transform: [1, 0, 0, 1, 5, 6] }],
    ["no transform", { transform: undefined }],
    ["hidden", { hidden: true }],
    ["locked", { locked: true }],
  ];
  for (const [what, change] of changes) {
    it(`is false when ${what} differs`, () => {
      expect(sameValues(a, { ...a, ...change })).toBe(false);
      expect(sameValues({ ...a, ...change }, a)).toBe(false);
    });
  }

  it("is false for a missing shape", () => {
    expect(sameValues(undefined, a)).toBe(false);
  });
});

describe("a write outside the history, as the store does it", () => {
  it("does not change canUndo or canRedo, and stays after undo(), redo() and a cancelled step", () => {
    const store = createSceneStore(sample());
    const step = store.beginStep();
    store.apply({ op: "delete", id: "a" });
    step.commit();
    store.undo();
    expect([store.canUndo, store.canRedo]).toEqual([false, true]);
    store.writeOutsideHistory({ c: line, b: null });
    expect([store.canUndo, store.canRedo]).toEqual([false, true]);
    store.redo();
    expect(Object.keys(store.getScene().shapes)).toEqual(["c"]);
    store.undo();
    expect(Object.keys(store.getScene().shapes).sort()).toEqual(["a", "c"]);

    const cancelled = store.beginStep();
    store.apply({ op: "delete", id: "a" });
    store.writeOutsideHistory({ d: { ...line, id: "d" } });
    cancelled.cancel();
    expect(Object.keys(store.getScene().shapes).sort()).toEqual(["a", "c", "d"]);
  });
});

import { describe, expect, it } from "vitest";
import { sampleScene } from "../../testing/scene.ts";
import { applyPatch } from "./patch.ts";
import { changedShapes, withChanges } from "./shape-changes.ts";
import type { Patch, Scene, Shape } from "./types.ts";

const sample = (): Scene => sampleScene() as unknown as Scene;

const line: Shape = {
  type: "path",
  id: "c",
  z: "l",
  d: "M0 0L5 5",
  style: { strokeStyle: "#000" },
};

describe("changedShapes", () => {
  it("is empty for the same shapes, and for a scene whose shapes were not touched", () => {
    const scene = sample();
    expect(changedShapes(scene.shapes, scene.shapes)).toEqual({});
    expect(changedShapes(scene.shapes, { ...scene.shapes })).toEqual({});
  });

  it("has an added shape, and null for a removed one", () => {
    const scene = sample();
    expect(changedShapes(scene.shapes, { ...scene.shapes, c: line })).toEqual({ c: line });
    const { a: _a, ...rest } = scene.shapes;
    expect(changedShapes(scene.shapes, rest)).toEqual({ a: null });
  });

  const changes: [string, Patch][] = [
    ["style", { op: "update", id: "a", props: { style: { fillStyle: "#0f0" } } }],
    ["transform", { op: "update", id: "a", props: { transform: [2, 0, 0, 2, 0, 0] } }],
    ["no transform", { op: "update", id: "a", props: { transform: null } }],
    ["hidden", { op: "update", id: "a", props: { hidden: true } }],
    ["locked", { op: "update", id: "a", props: { locked: true } }],
    ["z", { op: "update", id: "a", props: { z: "x" } }],
    ["path data", { op: "update", id: "a", props: { d: "M1 1L2 2" } }],
  ];
  for (const [what, patch] of changes) {
    it(`has only the shape whose ${what} changed, as it is now`, () => {
      const scene = sample();
      const after = applyPatch(scene, patch);
      expect(changedShapes(scene.shapes, after.shapes)).toEqual({ a: after.shapes.a });
    });
  }

  it("has the points of a stroke that changed, and leaves the others out", () => {
    const scene = sample();
    const after = applyPatch(scene, {
      op: "update",
      id: "b",
      props: { points: [0, 0, 9, 9, 8, 8] },
    });
    const changed = changedShapes(scene.shapes, after.shapes);
    expect(Object.keys(changed)).toEqual(["b"]);
  });
});

describe("withChanges", () => {
  it("puts a shape, removes one for null, and leaves the others as they are", () => {
    const { shapes } = sample();
    const next = withChanges(shapes, { c: line, a: null });
    expect(Object.keys(next).sort()).toEqual(["b", "c"]);
    expect(next.b).toBe(shapes.b);
    expect(next.c).toBe(line);
    expect(shapes.a).toBeDefined();
  });

  it("gives back the same object when nothing changes", () => {
    const { shapes } = sample();
    expect(withChanges(shapes, {})).toBe(shapes);
    expect(withChanges(shapes, { none: null })).toBe(shapes);
  });

  it("undoes what changedShapes found", () => {
    const scene = sample();
    const after = applyPatch(applyPatch(scene, { op: "delete", id: "a" }), {
      op: "put",
      shape: line,
    });
    expect(withChanges(scene.shapes, changedShapes(scene.shapes, after.shapes))).toEqual(
      after.shapes,
    );
  });
});

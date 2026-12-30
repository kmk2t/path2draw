import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sampleScene } from "../../testing/scene.ts";
import { validationError } from "../../testing/validation-error.ts";
import { applyPatch, applyPatches, editScene, sortedShapes, tryApplyPatch } from "./patch.ts";

type Scene = Parameters<typeof applyPatch>[0];
type Patch = Parameters<typeof applyPatch>[1];
type Shape = ReturnType<typeof sortedShapes>[number];
type PathShape = Extract<Shape, { type: "path" }>;
type Matrix = NonNullable<Shape["transform"]>;

const path = (id: string, z: string): PathShape => ({ type: "path", id, z, d: "M 0 0", style: {} });

describe("applyPatch", () => {
  it("put: add and replace. The original Scene is unchanged", () => {
    const s = sampleScene();
    const before = JSON.stringify(s);
    const s2 = applyPatch(s, { op: "put", shape: path("c", "Z") });
    expect(Object.keys(s2.shapes)).toEqual(["a", "b", "c"]);
    const s3 = applyPatch(s2, { op: "put", shape: { ...path("c", "Z"), d: "M 1 1" } });
    expect(s3.shapes.c).toMatchObject({ d: "M 1 1" });
    expect(JSON.stringify(s)).toBe(before);
    expect(s2.shapes.a).toBe(s.shapes.a); // shapes that were not touched keep the same reference
  });
  it("update: hidden and locked are set with true and removed with null", () => {
    const s = sampleScene();
    const s2 = applyPatch(s, { op: "update", id: "a", props: { hidden: true, locked: true } });
    expect(s2.shapes.a).toMatchObject({ hidden: true, locked: true });
    const s3 = applyPatch(s2, { op: "update", id: "a", props: { hidden: null } });
    expect(s3.shapes.a).not.toHaveProperty("hidden");
    expect(s3.shapes.a).toMatchObject({ locked: true });
    expect(s3.shapes.a).toEqual({ ...s.shapes.a, locked: true });
    for (const bad of [false, 1, "true"]) {
      expect(tryApplyPatch(s, { op: "update", id: "a", props: { hidden: bad } }).ok).toBe(false);
      expect(tryApplyPatch(s, { op: "update", id: "a", props: { locked: bad } }).ok).toBe(false);
    }
  });
  it("update: change attributes, remove with null, and replace style wholesale", () => {
    const s = sampleScene();
    const s2 = applyPatch(s, {
      op: "update",
      id: "a",
      props: { z: "H", transform: null, style: { lineWidth: 2 }, d: "M 9 9" },
    });
    expect(s2.shapes.a).toEqual({
      type: "path",
      id: "a",
      z: "H",
      d: "M 9 9",
      style: { lineWidth: 2 },
    });
    expect(s.shapes.a?.transform).toBeDefined();
  });
  it("update: does nothing when there is no shape (returns the same Scene)", () => {
    const s = sampleScene();
    expect(applyPatch(s, { op: "update", id: "zzz", props: { z: "H" } })).toBe(s);
    expect(applyPatch(s, { op: "delete", id: "zzz" })).toBe(s);
  });
  it("update: rejects changes with attributes that do not fit the type, or that remove required attributes", () => {
    const s = sampleScene();
    expect(tryApplyPatch(s, { op: "update", id: "a", props: { points: [1, 2] } }).ok).toBe(false);
    expect(tryApplyPatch(s, { op: "update", id: "b", props: { d: "M 0 0" } }).ok).toBe(false);
    expect(tryApplyPatch(s, { op: "update", id: "b", props: { points: [1, 2, 3, 4] } }).ok).toBe(
      false,
    ); // the count does not match pressures
    expect(
      tryApplyPatch(s, { op: "update", id: "b", props: { points: [1, 2, 3, 4, 5, 6] } }).ok,
    ).toBe(true);
  });
  it("delete", () => {
    const s2 = applyPatch(sampleScene(), { op: "delete", id: "a" });
    expect(Object.keys(s2.shapes)).toEqual(["b"]);
  });
  it("an inherited property name (such as constructor) used as an ID is treated as absent in the first place", () => {
    const s = sampleScene();
    expect(tryApplyPatch(s, { op: "update", id: "constructor", props: { z: "H" } }).ok).toBe(false);
    expect(tryApplyPatch(s, { op: "delete", id: "toString" }).ok).toBe(true);
  });
  it("an invalid patch is a ValidationError (tryApplyPatch does not throw)", () => {
    const s = sampleScene();
    expect(() => applyPatch(s, { op: "put", shape: { ...path("c", "Z"), z: "" } })).toThrow(
      validationError(),
    );
    const r = tryApplyPatch(s, { op: "bogus" });
    expect(r.ok).toBe(false);
  });
  it("sortedShapes is in z order (ties in z by id order)", () => {
    let s: Scene = sampleScene();
    s = applyPatches(s, [
      { op: "put", shape: path("d", "G") },
      { op: "put", shape: path("c", "N") },
    ]);
    expect(sortedShapes(s).map((x) => x.id)).toEqual(["a", "d", "c", "b"]);
  });
});

// Even when sequences of patches are applied at random, the Scene keeps passing validation and can round-trip through JSON.
describe("applyPatch (fast-check)", () => {
  const start = sampleScene();
  function expectValid(scene: Scene): void {
    const { shapes, ...rest } = scene;
    const { shapes: _, ...restAtStart } = start;
    expect(rest).toStrictEqual(restAtStart);
    for (const [id, shape] of Object.entries(shapes)) {
      expect(shape.id).toBe(id);
      expect(tryApplyPatch(scene, { op: "put", shape }).ok, id).toBe(true);
    }
  }

  const idArb = fc.constantFrom("a", "b", "c", "d", "e");
  const num6 = fc
    .double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 })
    .map((n) => n + 0);
  const matrixArb: fc.Arbitrary<Matrix> = fc.tuple(num6, num6, num6, num6, num6, num6);
  const styleArb = fc.record(
    {
      fillStyle: fc.constantFrom("#f00", "rgba(0,0,0,0.5)", "red"),
      fillRule: fc.constantFrom("nonzero", "evenodd"),
      lineWidth: fc.double({
        noNaN: true,
        noDefaultInfinity: true,
        min: 0.01,
        max: 100,
      }),
      lineCap: fc.constantFrom("butt", "round", "square"),
      lineDash: fc.array(fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 50 }), {
        maxLength: 4,
      }),
      globalAlpha: fc.double({ noNaN: true, min: 0, max: 1 }),
    },
    { requiredKeys: [] },
  );
  const zArb = fc.stringMatching(/^[0-9A-Za-z]{0,4}[1-9A-Za-z]$/);
  // -0 becomes 0 through JSON (the same as a value), so normalize to +0 so the round-trip comparison with toEqual does not break
  const coord = fc
    .double({ noNaN: true, noDefaultInfinity: true, min: -1e4, max: 1e4 })
    .map((n) => n + 0);
  const shapeArb: fc.Arbitrary<Shape> = fc.oneof(
    fc.record({
      type: fc.constant("path" as const),
      id: idArb,
      z: zArb,
      d: fc.constantFrom("", "M 0 0 L 1 1", "M 5 5 Z"),
      style: styleArb,
    }),
    fc
      .record({ id: idArb, z: zArb, n: fc.nat(8), style: styleArb, withPressure: fc.boolean() })
      .chain(({ n, withPressure, ...rest }) =>
        fc.record({
          type: fc.constant("stroke" as const),
          ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, fc.constant(v)])),
          points: fc.array(coord, { minLength: n * 2, maxLength: n * 2 }),
          ...(withPressure
            ? {
                pressures: fc.array(
                  fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 }),
                  { minLength: n, maxLength: n },
                ),
              }
            : {}),
        }),
      ) as fc.Arbitrary<Shape>,
  );
  const propsArb = fc.record(
    {
      z: zArb,
      transform: fc.option(matrixArb, { nil: null }),
      style: styleArb,
      d: fc.constantFrom("M 1 1", ""),
      points: fc.array(coord, { maxLength: 8 }).map((a) => a.slice(0, a.length - (a.length % 2))),
      pressures: fc.constant(null),
      hidden: fc.constantFrom(true as const, null),
      locked: fc.constantFrom(true as const, null),
    },
    { requiredKeys: [] },
  );
  const patchArb: fc.Arbitrary<Patch> = fc.oneof(
    shapeArb.map((shape): Patch => ({ op: "put", shape })),
    fc.record({ op: fc.constant("update" as const), id: idArb, props: propsArb }),
    fc.record({ op: fc.constant("delete" as const), id: idArb }),
  );

  it("in any order (skipping rejected ones), it always passes validation and is unchanged by a JSON round trip", () => {
    fc.assert(
      fc.property(fc.array(patchArb, { maxLength: 40 }), (patches) => {
        let scene: Scene = sampleScene();
        for (const patch of patches) {
          const r = tryApplyPatch(scene, patch);
          if (r.ok) scene = r.value;
          expectValid(scene);
        }
        expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
        expect(structuredClone(scene)).toEqual(scene);
      }),
      { numRuns: 300 },
    );
  });
  it("put of shapeArb is always accepted (the generator does not disagree with validation)", () => {
    fc.assert(
      fc.property(shapeArb, (shape) => {
        expect(tryApplyPatch(sampleScene(), { op: "put", shape }).ok).toBe(true);
      }),
    );
  });
});

describe("editScene", () => {
  it("copies the scene once for all patches, and leaves the given one as it was", () => {
    const given = sampleScene();
    const before = JSON.stringify(given);
    const edit = editScene(given);
    expect(edit.scene).toBe(given);
    edit.apply({ op: "delete", id: "zzz" });
    expect(edit.done()).toBe(given);
    edit.apply({ op: "put", shape: path("c", "Z") });
    const { scene } = edit;
    expect(scene).not.toBe(given);
    edit.apply({ op: "update", id: "c", props: { d: "M 1 1" } });
    edit.apply({ op: "delete", id: "a" });
    expect(edit.scene).toBe(scene);
    expect(Object.keys(scene.shapes)).toEqual(["b", "c"]);
    expect(scene.shapes.c).toMatchObject({ d: "M 1 1" });
    expect(edit.done()).toEqual(scene);
    expect(JSON.stringify(given)).toBe(before);
  });
  it("gives what the patches give one at a time, also after one that is not valid", () => {
    const id = fc.constantFrom("a", "b", "c", "7", "3", "not valid!");
    const patch = fc.oneof(
      fc.record({ op: fc.constant("delete"), id }),
      fc.record({
        op: fc.constant("update"),
        id,
        props: fc.constantFrom({ z: "H" }, { z: "bad!" }, { hidden: true }, { points: [1, 2] }),
      }),
      fc.record({ op: fc.constant("put"), shape: id.map((i) => path(i, "K")) }),
    );
    fc.assert(
      fc.property(fc.array(patch, { maxLength: 12 }), (patches) => {
        const edit = editScene(sampleScene());
        let scene: Scene = sampleScene();
        for (const p of patches) {
          const one = tryApplyPatch(scene, p);
          const all = edit.apply(p);
          expect(all).toEqual(one.ok ? null : one.issues);
          if (one.ok) scene = one.value;
        }
        expect(JSON.stringify(edit.done())).toBe(JSON.stringify(scene));
      }),
    );
  });
});

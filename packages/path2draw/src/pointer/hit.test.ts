import { describe, expect, it } from "vitest";
import type { Shape } from "../../testing/fake-store.ts";
import { createHitTester, touchable, touchableFor } from "./hit.ts";

const line = (id: string, z: string, more: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id,
    z,
    d: "M0 0L10 10",
    style: { strokeStyle: "#000", lineWidth: 2 },
    ...more,
  }) as Shape;

describe("touchable", () => {
  it("refuses a hidden shape and a locked one", () => {
    expect(touchable(line("a", "a"))).toBe(true);
    expect(touchable(line("a", "a", { hidden: true }))).toBe(false);
    expect(touchable(line("a", "a", { locked: true }))).toBe(false);
  });
});

describe("touchableFor", () => {
  it("asks env.touchable when the env has it", () => {
    const hidden = line("a", "a", { hidden: true });
    expect(touchableFor({ touchable: () => true }, hidden)).toBe(true);
    expect(touchableFor({ touchable: () => false }, line("a", "a"))).toBe(false);
  });

  it("falls back to touchable without env.touchable", () => {
    expect(touchableFor({}, line("a", "a"))).toBe(true);
    expect(touchableFor({}, line("a", "a", { locked: true }))).toBe(false);
  });

  it("is false for no shape", () => {
    expect(touchableFor({ touchable: () => true }, undefined)).toBe(false);
    expect(touchableFor({}, undefined)).toBe(false);
  });
});

describe("createHitTester", () => {
  const ctx = {
    save() {},
    restore() {},
    setTransform() {},
    setLineDash() {},
    isPointInStroke: () => true,
    isPointInPath: () => true,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    lineDashOffset: 0,
  } as unknown as CanvasRenderingContext2D;
  const cache = { get: () => ({}) as Path2D, set: () => {} };

  it("picks the topmost shape that is hit", () => {
    const bottom = line("a", "a");
    const top = line("b", "b");
    expect(createHitTester(ctx, { cache }).pickIn([bottom, top], 5, 5)).toBe(top);
  });

  it("skips hidden and locked shapes by default", () => {
    const bottom = line("a", "a");
    const shapes = [bottom, line("b", "b", { hidden: true }), line("c", "c", { locked: true })];
    expect(createHitTester(ctx, { cache }).pickIn(shapes, 5, 5)).toBe(bottom);
  });

  it("skips the shapes the touchable option refuses", () => {
    const bottom = line("a", "a");
    const shapes = [bottom, line("b", "b")];
    const hit = createHitTester(ctx, { cache, touchable: (s) => s.id !== "b" });
    expect(hit.pickIn(shapes, 5, 5)).toBe(bottom);
  });

  it("lets the touchable option pick a locked shape", () => {
    const locked = line("a", "a", { locked: true });
    expect(createHitTester(ctx, { cache, touchable: () => true }).pickIn([locked], 5, 5)).toBe(
      locked,
    );
  });

  it("picks nothing when every shape is refused", () => {
    const hit = createHitTester(ctx, { cache, touchable: () => false });
    expect(hit.pickIn([line("a", "a")], 5, 5)).toBeUndefined();
  });
});

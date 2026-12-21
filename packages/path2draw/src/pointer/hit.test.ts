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

describe("createHitTester on a text", () => {
  const text = (more: Partial<Shape> = {}): Shape =>
    ({
      type: "path",
      id: "t",
      z: "t",
      d: "M0 0H40V12H0Z",
      style: { fillStyle: "#123" },
      text: { value: "Hello", size: 10, family: "sans-serif" },
      ...more,
    }) as Shape;

  function tester() {
    const asked: { d: string; x: number; y: number }[] = [];
    let [scale, moveX, moveY] = [1, 0, 0];
    const insideBox = (path: Path2D, x: number, y: number) => {
      asked.push({ d: (path as unknown as { d: string }).d, x, y });
      const [localX, localY] = [(x - moveX) / scale, (y - moveY) / scale];
      return localX >= 0 && localX <= 40 && localY >= 0 && localY <= 12;
    };
    const boxCtx = {
      save() {},
      restore() {},
      setLineDash() {},
      setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
        [scale, moveX, moveY] = [a, e, f];
      },
      isPointInStroke: () => false,
      isPointInPath: insideBox,
    } as unknown as CanvasRenderingContext2D;
    const paths = {
      get: (shape: Shape) => ({ d: shape.type === "path" ? shape.d : "" }) as unknown as Path2D,
      set: () => {},
    };
    return { hit: createHitTester(boxCtx, { cache: paths }), asked };
  }

  it("is hit anywhere in the box of its d, and asks the canvas with the path of that box", () => {
    const { hit, asked } = tester();
    expect(hit.test(text(), 20, 6)).toBe(true);
    expect(hit.test(text(), 39, 11)).toBe(true);
    expect(asked).toEqual([
      { d: "M0 0H40V12H0Z", x: 20, y: 6 },
      { d: "M0 0H40V12H0Z", x: 39, y: 11 },
    ]);
  });

  it("is not hit outside the box: the box alone rules it out, before the canvas is asked", () => {
    const { hit, asked } = tester();
    expect(hit.test(text(), 50, 6)).toBe(false);
    expect(hit.test(text(), 20, -5)).toBe(false);
    expect(asked).toEqual([]);
  });

  it("is hit where its transform puts the box", () => {
    const { hit } = tester();
    const moved = text({ transform: [2, 0, 0, 2, 100, 100] });
    expect(hit.test(moved, 20, 6)).toBe(false);
    expect(hit.test(moved, 140, 110)).toBe(true);
    expect(hit.pickIn([moved], 140, 110)).toBe(moved);
  });
});

describe("createHitTester on an image", () => {
  const image = (more: Partial<Shape> = {}): Shape =>
    ({
      type: "path",
      id: "i",
      z: "i",
      d: "M0 0H40V30H0Z",
      style: {},
      image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
      ...more,
    }) as Shape;

  function tester() {
    const asked: { d: string; x: number; y: number; rule: unknown }[] = [];
    let [scale, moveX, moveY] = [1, 0, 0];
    const ctx = {
      save() {},
      restore() {},
      setLineDash() {},
      setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
        [scale, moveX, moveY] = [a, e, f];
      },
      isPointInStroke: () => false,
      isPointInPath: (path: Path2D, x: number, y: number, rule: unknown) => {
        asked.push({ d: (path as unknown as { d: string }).d, x, y, rule });
        const [localX, localY] = [(x - moveX) / scale, (y - moveY) / scale];
        return localX >= 0 && localX <= 40 && localY >= 0 && localY <= 30;
      },
    } as unknown as CanvasRenderingContext2D;
    const paths = {
      get: (shape: Shape) => ({ d: shape.type === "path" ? shape.d : "" }) as unknown as Path2D,
      set: () => {},
    };
    return { hit: createHitTester(ctx, { cache: paths }), asked };
  }

  it("is hit anywhere in the box of its d, with no fill or outline in its style", () => {
    const { hit, asked } = tester();
    expect(hit.test(image(), 20, 15)).toBe(true);
    expect(hit.test(image(), 39, 29)).toBe(true);
    expect(asked.map(({ d }) => d)).toEqual(["M0 0H40V30H0Z", "M0 0H40V30H0Z"]);
  });

  it("is not hit outside the box, and is hit where its transform puts the box", () => {
    const { hit } = tester();
    expect(hit.test(image(), 60, 15)).toBe(false);
    const moved = image({ transform: [2, 0, 0, 2, 100, 100] });
    expect(hit.test(moved, 20, 15)).toBe(false);
    expect(hit.test(moved, 140, 130)).toBe(true);
    expect(hit.pickIn([moved], 140, 130)).toBe(moved);
  });

  it("is picked as the topmost shape, and is not picked while hidden or locked", () => {
    const { hit } = tester();
    const below = image({ id: "below", z: "a" });
    const above = image({ id: "above", z: "b" });
    expect(hit.pickIn([below, above], 20, 15)).toBe(above);
    expect(hit.pickIn([below, image({ id: "h", z: "c", hidden: true })], 20, 15)).toBe(below);
    expect(hit.pickIn([image({ locked: true })], 20, 15)).toBeUndefined();
  });
});

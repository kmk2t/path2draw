import { describe, expect, it } from "vitest";
import { boundsWithEffects, drawnBounds, overlaps } from "./drawn-bounds.ts";
import type { PathShape, StrokeShape } from "./types.ts";

const path = (d: string, rest: Partial<PathShape> = {}): PathShape => ({
  type: "path",
  id: "a",
  z: "G",
  d,
  style: { fillStyle: "#000" },
  ...rest,
});
const stroke = (points: number[], rest: Partial<StrokeShape> = {}): StrokeShape => ({
  type: "stroke",
  id: "s",
  z: "G",
  points,
  style: { strokeStyle: "#000", lineWidth: 2, lineCap: "butt", lineJoin: "bevel" },
  ...rest,
});

describe("drawnBounds", () => {
  it("is the box of the path when it is only filled", () => {
    expect(drawnBounds(path("M 10 20 L 30 20 L 30 50 Z"))).toEqual({
      x: 10,
      y: 20,
      width: 20,
      height: 30,
    });
  });

  it("adds half the line width on each side of a stroke", () => {
    const style = {
      strokeStyle: "#000",
      lineWidth: 4,
      lineCap: "butt",
      lineJoin: "bevel",
    } as const;
    expect(drawnBounds(path("M 10 10 L 30 10", { style }))).toEqual({
      x: 8,
      y: 8,
      width: 24,
      height: 4,
    });
  });

  it("adds what a square cap and a miter join reach beyond the path", () => {
    const base = {
      strokeStyle: "#000",
      lineWidth: 10,
      lineCap: "butt",
      lineJoin: "bevel",
    } as const;
    const square = drawnBounds(path("M 0 0 L 100 0", { style: { ...base, lineCap: "square" } }));
    expect(square?.x).toBeCloseTo(-5 * Math.SQRT2);
    const miter = drawnBounds(
      path("M 0 0 L 100 0", { style: { ...base, lineJoin: "miter", miterLimit: 3 } }),
    );
    expect(miter).toEqual({ x: -15, y: -15, width: 130, height: 30 });
  });

  it("does not add a line width when the shape has no stroke", () => {
    const shape = path("M 0 0 L 10 10", { style: { fillStyle: "#000", lineWidth: 50 } });
    expect(drawnBounds(shape)).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it("moves the box with a transform, and the line width is scaled with it", () => {
    const style = {
      strokeStyle: "#000",
      lineWidth: 2,
      lineCap: "butt",
      lineJoin: "bevel",
    } as const;
    const moved = path("M 0 0 L 10 0", { style, transform: [2, 0, 0, 2, 100, 50] });
    // the local box is (-1, -1) to (11, 1): twice as large, then moved by (100, 50)
    expect(drawnBounds(moved)).toEqual({ x: 98, y: 48, width: 24, height: 4 });
  });

  it("is the box around the turned box when the transform rotates", () => {
    const turned = path("M 0 0 H 10 V 20 H 0 Z", { transform: [0, 1, -1, 0, 0, 0] });
    const box = drawnBounds(turned);
    expect(box?.x).toBeCloseTo(-20);
    expect(box?.y).toBeCloseTo(0);
    expect(box?.width).toBeCloseTo(20);
    expect(box?.height).toBeCloseTo(10);
  });

  it("is the box of the curve of a freehand line, plus the line width", () => {
    const box = drawnBounds(stroke([0, 0, 10, 40, 20, 0, 30, 40]));
    expect(box).not.toBeNull();
    const { x, y, width, height } = box as NonNullable<typeof box>;
    expect(x).toBeLessThanOrEqual(-1);
    expect(y).toBeLessThanOrEqual(-1);
    expect(x + width).toBeGreaterThanOrEqual(31);
    expect(y + height).toBeGreaterThanOrEqual(41);
    expect(width).toBeLessThan(40);
    expect(height).toBeLessThan(50);
  });

  it("is the box of the dot for a freehand line of one point", () => {
    const box = drawnBounds(stroke([5, 5, 5, 5]));
    expect(box?.x).toBeCloseTo(4, 1);
    expect(box?.y).toBeCloseTo(4, 1);
    expect(box?.width).toBeCloseTo(2, 1);
  });

  it("is null when no box can be told, so that the shape is drawn always", () => {
    expect(drawnBounds(path("M 0 0"))).toBeNull();
    expect(drawnBounds(path(""))).toBeNull();
  });

  it("is worked out again only for a changed shape", () => {
    const shape = path("M 0 0 L 10 10");
    const first = drawnBounds(shape);
    expect(drawnBounds(shape)).toBe(first);
    const changed = { ...shape, d: "M 0 0 L 50 50" };
    expect(drawnBounds(changed)).toEqual({ x: 0, y: 0, width: 50, height: 50 });
    expect(drawnBounds(shape)).toBe(first);
  });
});

describe("overlaps", () => {
  const box = { x: 10, y: 10, width: 10, height: 10 };
  it("is true for boxes that share an area or touch", () => {
    expect(overlaps(box, { x: 15, y: 15, width: 100, height: 100 })).toBe(true);
    expect(overlaps(box, { x: 20, y: 10, width: 5, height: 5 })).toBe(true);
    expect(overlaps(box, { x: 0, y: 0, width: 100, height: 100 })).toBe(true);
  });
  it("is true when a number is not a number, so that the shape is drawn", () => {
    expect(overlaps({ x: Number.NaN, y: 10, width: 1, height: 1 }, box)).toBe(true);
    expect(overlaps(box, { x: 0, y: 10, width: Number.NaN, height: 1 })).toBe(true);
  });
  it("is false for boxes apart on one side", () => {
    expect(overlaps(box, { x: 21, y: 10, width: 5, height: 5 })).toBe(false);
    expect(overlaps(box, { x: 10, y: 0, width: 5, height: 9 })).toBe(false);
    expect(overlaps(box, { x: 0, y: 10, width: 9, height: 5 })).toBe(false);
    expect(overlaps(box, { x: 10, y: 21, width: 5, height: 5 })).toBe(false);
  });
});

describe("boundsWithEffects", () => {
  const plain = path("M0 0H10V10H0Z");
  const withStyle = (style: PathShape["style"]) =>
    path("M0 0H10V10H0Z", { style: { fillStyle: "#000", ...style } });

  it("is the drawn box of a shape without effects, also with a shadow that is not drawn", () => {
    expect(boundsWithEffects(plain)).toEqual(drawnBounds(plain));
    expect(boundsWithEffects(withStyle({ shadowBlur: 9, shadowOffsetX: 9 }))).toEqual(
      drawnBounds(plain),
    );
    expect(boundsWithEffects(withStyle({ shadowColor: "#000" }))).toEqual(drawnBounds(plain));
  });

  it("takes in the shadow on its side", () => {
    const style = { shadowColor: "#000", shadowOffsetX: 5, shadowOffsetY: -7 };
    expect(boundsWithEffects(withStyle(style))).toEqual({ x: 0, y: -7, width: 15, height: 17 });
  });

  it("reaches three standard deviations out for a blur, and leaves drawnBounds as it is", () => {
    const blurred = withStyle({ blur: 2 });
    expect(boundsWithEffects(blurred)).toEqual({ x: -6, y: -6, width: 22, height: 22 });
    expect(boundsWithEffects(withStyle({ shadowColor: "#000", shadowBlur: 4 }))).toEqual(
      boundsWithEffects(blurred),
    );
    expect(drawnBounds(blurred)).toEqual(drawnBounds(plain));
  });
});

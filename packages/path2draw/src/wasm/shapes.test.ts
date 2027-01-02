import { describe, expect, it } from "vitest";
import type { PathShape, StrokeShape } from "../core/types.ts";
import { boxWithEffects, lineBox, readPath } from "./shapes.ts";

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

describe("lineBox", () => {
  it("is the box of the path when it is only filled", () => {
    expect(lineBox(path("M 10 20 L 30 20 L 30 50 Z"))).toEqual({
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
    expect(lineBox(path("M 10 10 L 30 10", { style }))).toEqual({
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
    const square = lineBox(path("M 0 0 L 100 0", { style: { ...base, lineCap: "square" } }));
    expect(square?.x).toBeCloseTo(-5 * Math.SQRT2);
    const miter = lineBox(
      path("M 0 0 L 100 0", { style: { ...base, lineJoin: "miter", miterLimit: 3 } }),
    );
    expect(miter).toEqual({ x: -15, y: -15, width: 130, height: 30 });
  });

  it("does not add a line width when the shape has no stroke", () => {
    const shape = path("M 0 0 L 10 10", { style: { fillStyle: "#000", lineWidth: 50 } });
    expect(lineBox(shape)).toEqual({ x: 0, y: 0, width: 10, height: 10 });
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
    expect(lineBox(moved)).toEqual({ x: 98, y: 48, width: 24, height: 4 });
  });

  it("is the box around the turned box when the transform rotates", () => {
    const turned = path("M 0 0 H 10 V 20 H 0 Z", { transform: [0, 1, -1, 0, 0, 0] });
    const box = lineBox(turned);
    expect(box?.x).toBeCloseTo(-20);
    expect(box?.y).toBeCloseTo(0);
    expect(box?.width).toBeCloseTo(20);
    expect(box?.height).toBeCloseTo(10);
  });

  it("is the box of the curve of a freehand line, plus the line width", () => {
    const box = lineBox(stroke([0, 0, 10, 40, 20, 0, 30, 40]));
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
    const box = lineBox(stroke([5, 5, 5, 5]));
    expect(box?.x).toBeCloseTo(4, 1);
    expect(box?.y).toBeCloseTo(4, 1);
    expect(box?.width).toBeCloseTo(2, 1);
  });

  it("is null when no box can be told, so that the shape is drawn always", () => {
    expect(lineBox(path("M 0 0"))).toBeNull();
    expect(lineBox(path(""))).toBeNull();
  });
});

describe("boxWithEffects", () => {
  const plain = path("M0 0H10V10H0Z");
  const withStyle = (style: PathShape["style"]) =>
    path("M0 0H10V10H0Z", { style: { fillStyle: "#000", ...style } });

  it("is the drawn box of a shape without effects, also with a shadow that is not drawn", () => {
    expect(boxWithEffects(plain)).toEqual(lineBox(plain));
    expect(boxWithEffects(withStyle({ shadowBlur: 9, shadowOffsetX: 9 }))).toEqual(lineBox(plain));
    expect(boxWithEffects(withStyle({ shadowColor: "#000" }))).toEqual(lineBox(plain));
  });

  it("takes in the shadow on its side", () => {
    const style = { shadowColor: "#000", shadowOffsetX: 5, shadowOffsetY: -7 };
    expect(boxWithEffects(withStyle(style))).toEqual({ x: 0, y: -7, width: 15, height: 17 });
  });

  it("reaches three standard deviations out for a blur, and leaves lineBox as it is", () => {
    const blurred = withStyle({ blur: 2 });
    expect(boxWithEffects(blurred)).toEqual({ x: -6, y: -6, width: 22, height: 22 });
    expect(boxWithEffects(withStyle({ shadowColor: "#000", shadowBlur: 4 }))).toEqual(
      boxWithEffects(blurred),
    );
    expect(lineBox(blurred)).toEqual(lineBox(plain));
  });
});

describe("the box of path data", () => {
  const box = (d: string) => readPath(d).box;
  const rounded = (d: string) => Object.values(box(d) ?? {}).map((n) => Math.round(n * 1e6) / 1e6);

  it("is null for one that draws nothing", () => {
    expect(box("")).toBeNull();
    expect(box("M5 5")).toBeNull();
  });

  it("is that of the lines", () => {
    expect(box("M10 20L30 5")).toEqual({ x: 10, y: 5, width: 20, height: 15 });
    expect(box("M10 20h30v40h-30z")).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it("reaches as far as the curve, not as its control points", () => {
    expect(box("M0 0Q50 100 100 0")).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(box("M0 0C0 100 100 100 100 0")).toEqual({ x: 0, y: 0, width: 100, height: 75 });
  });

  it("is that of the part of an ellipse that an arc takes", () => {
    expect(rounded("M70 50A20 20 0 0 1 30 50A20 20 0 0 1 70 50")).toEqual([30, 30, 40, 40]);
    expect(rounded("M10 0A10 10 0 0 1 0 10")).toEqual([0, 0, 10, 10]);
    expect(rounded("M0 20A20 10 90 0 1 0 -20A20 10 90 0 1 0 20")).toEqual([-10, -20, 20, 40]);
  });

  it("ends where the data has a fault, which is told", () => {
    expect(readPath("M0 0L1 1 2")).toMatchObject({ error: { index: 10 }, box: { width: 1 } });
    expect(readPath("M0 0L9 9").error).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import type { Scene, Shape } from "../core/types.ts";
import { drawShapes } from "./draw.ts";

function recorder() {
  const drawn: string[] = [];
  let current = "";
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === "fill" || key === "stroke") return () => drawn.push(current);
      return target[key as string] ?? (() => undefined);
    },
    set: (target, key, value) => {
      if (key === "fillStyle" || key === "strokeStyle") current = String(value);
      return Reflect.set(target, key, value);
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

const box = (id: string, x: number, y: number, rest: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id,
    z: id,
    d: `M ${x} ${y} h 10 v 10 h -10 Z`,
    style: { fillStyle: id },
    ...rest,
  }) as Shape;
const sceneOf = (...shapes: Shape[]): Scene => ({
  schema: 1,
  width: 1000,
  height: 1000,
  shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
});

describe("drawShapes with a view", () => {
  const view = { x: 0, y: 0, width: 100, height: 100 };

  it("draws every shape without a view, as before", () => {
    const { ctx, drawn } = recorder();
    drawShapes(ctx, sceneOf(box("a", 0, 0), box("b", 500, 500)));
    expect(drawn).toEqual(["a", "b"]);
  });

  it("draws only the shapes that reach into the view, in the order of z", () => {
    const { ctx, drawn } = recorder();
    const scene = sceneOf(box("c", 95, 95), box("b", 500, 500), box("a", 0, 0), box("d", 101, 0));
    drawShapes(ctx, scene, { view });
    expect(drawn).toEqual(["a", "c"]);
  });

  it("draws a shape outside the view whose line reaches into it", () => {
    const { ctx, drawn } = recorder();
    const thick = box("t", 120, 0, {
      style: { strokeStyle: "t", lineWidth: 50, lineCap: "butt", lineJoin: "bevel" },
    });
    drawShapes(ctx, sceneOf(thick, box("far", 400, 0)), { view });
    expect(drawn).toEqual(["t"]);
  });

  it("draws a shape moved into the view by its transform", () => {
    const { ctx, drawn } = recorder();
    const moved = box("m", 900, 900, { transform: [1, 0, 0, 1, -850, -850] });
    drawShapes(ctx, sceneOf(moved, box("n", 900, 900)), { view });
    expect(drawn).toEqual(["m"]);
  });

  it("draws a shape whose transform is not a number", () => {
    const { ctx, drawn } = recorder();
    const nan = Number.NaN;
    const broken = box("x", 500, 500, { transform: [nan, nan, nan, nan, nan, nan] });
    drawShapes(ctx, sceneOf(broken), { view });
    expect(drawn).toEqual(["x"]);
  });

  it("always draws a shape whose box cannot be told", () => {
    const { ctx, drawn } = recorder();
    drawShapes(ctx, sceneOf(box("z", 0, 0, { d: "M 500 500 Z" } as Partial<Shape>)), { view });
    expect(drawn).toEqual(["z"]);
  });
});

import { describe, expect, it } from "vitest";
import { drawnBox, drawnPathData, reshaped, uprightOf } from "./drawn.ts";

const LINE = { id: "a", z: "a", d: "M0 0L10 10", style: { strokeStyle: "#111" } };

describe("drawnBox", () => {
  it("works out the box again only for another list of shapes", () => {
    const shapes = [LINE];
    const box = drawnBox(shapes);
    expect(drawnBox(shapes)).toBe(box);
    const moved = drawnBox([{ ...LINE, d: "M0 0L20 20" }]);
    expect(moved.width).toBeGreaterThan(box.width);
  });
});

describe("reshaped", () => {
  const morph = { type: "morph", d: "M0 0L10 20", duration: 1 } as const;

  it("gives the form of a morph what it gives the shape, so both stay where they were", () => {
    const transform = [0, 3, -2, 0, 50, 60] as const;
    const shape = { ...LINE, transform, motion: morph };
    const upright = uprightOf(shape);
    if (!upright) throw new Error("no form");
    const turned = reshaped(shape, upright.d, upright);
    expect(turned.transform).toEqual([0, 1, -1, 0, 50, 60]);
    expect(turned.motion).toEqual({ ...morph, d: "M0 0L30 40" });
    const flat = reshaped(shape, drawnPathData(shape) as string);
    expect(flat.motion).toEqual({ ...morph, d: "M50 60L10 90" });
    const style = { strokeStyle: "#f00", lineWidth: 2 };
    const thick = { ...LINE, transform: [3, 0, 0, 3, 0, 0], motion: { ...morph, style } } as const;
    expect(reshaped(thick, drawnPathData(thick) as string).motion).toMatchObject({
      style: { strokeStyle: "#f00", lineWidth: 6 },
    });
  });

  it("writes no motion when there is no morph or no transform", () => {
    expect(reshaped({ ...LINE, motion: morph }, "M0 0L5 5")).toEqual({ id: "a", d: "M0 0L5 5" });
    const motion = { type: "blink", duration: 1 } as const;
    const moved = { ...LINE, motion, transform: [1, 0, 0, 1, 5, 5] as const };
    expect(reshaped(moved, "M5 5L9 9")).not.toHaveProperty("motion");
  });
});

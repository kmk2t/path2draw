import { describe, expect, it } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { sample, toolOn } from "../../testing/tool.ts";
import { partEraserTool } from "./part-eraser.ts";

const LINE = { strokeStyle: "#1f2328", lineWidth: 2 };
const FILL = "#f08c00";

function eraseAt(d: string, x: number, y: number): Shape[] {
  const store = fakeStore([
    { type: "path", id: "a", z: "a", d, style: { ...LINE, fillStyle: FILL } },
  ]);
  const hit = { test: () => true, pick: () => undefined };
  toolOn(partEraserTool({ radius: 4 }), store, { hit })
    .press(sample(x, y))
    ?.end?.(sample(x, y));
  return Object.values(store.getScene().shapes);
}

describe("partEraserTool on a filled line", () => {
  it("keeps the fill of an open line that has an inside, and leaves the rest of its line above it", () => {
    const shapes = eraseAt("M10 10L90 10L50 60", 50, 10);
    expect(shapes.filter((s) => s.style.strokeStyle === undefined)).toEqual([
      expect.objectContaining({ id: "a", style: { fillStyle: FILL } }),
    ]);
    expect(shapes.filter((s) => s.style.strokeStyle !== undefined)).toHaveLength(2);
  });

  it.each([
    ["a straight line of two points", "M10 10L90 10"],
    ["a straight line of three points", "M10 10L50 10L90 10"],
    ["a dot of the pen", "M50 10l0.01 0"],
  ])("cuts %s like a line without a fill, as its fill covers nothing", (_, d) => {
    const shapes = eraseAt(d, 50, 10);
    expect(shapes.every((s) => s.style.strokeStyle !== undefined)).toBe(true);
  });
});

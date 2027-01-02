import { unseenIds } from "../core/morph-pairs.ts";
import type { ShapeData } from "../publicInterface.ts";
import { createHitTester, type HitTester } from "./hit.ts";
import { hitSurface } from "./new-store.ts";
import { shapeDataOf, shapeFromData } from "./shape-data.ts";

let tester: HitTester | null = null;

export function shapeAt(
  shapes: readonly ShapeData[],
  x: number,
  y: number,
  tolerance = 4,
): ShapeData | undefined {
  if (!Array.isArray(shapes)) {
    throw new TypeError("shapeAt: pass an array of shapes, such as drawing.shapes");
  }
  for (const [name, value] of [
    ["x", x],
    ["y", y],
    ["tolerance", tolerance],
  ] as const) {
    if (typeof value !== "number") throw new TypeError(`shapeAt: pass a number as ${name}`);
  }
  const ordered = shapes.map((shape) => {
    if (typeof shape !== "object" || shape === null) {
      throw new TypeError("shapeAt: pass an array of shapes, such as drawing.shapes");
    }
    return shapeFromData(shape);
  });
  const unseen = unseenIds(Object.fromEntries(ordered.map((shape) => [shape.id, shape])), []);
  const seen = unseen.size ? ordered.filter(({ id }) => !unseen.has(id)) : ordered;
  tester ??= createHitTester(hitSurface("shapeAt"));
  const hit = tester.pickIn(seen, x, y, tolerance);
  if (!hit) return undefined;
  return shapes[ordered.indexOf(hit)] ?? shapeDataOf(hit);
}

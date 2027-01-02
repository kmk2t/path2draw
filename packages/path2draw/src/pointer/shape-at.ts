import type { ShapeData } from "../publicInterface.ts";
import { topmostAt } from "../wasm/shapes.ts";
import { shapeFromData } from "./shape-data.ts";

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
  for (const shape of shapes) {
    if (typeof shape !== "object" || shape === null) {
      throw new TypeError("shapeAt: pass an array of shapes, such as drawing.shapes");
    }
  }
  if (shapes.length === 0) return undefined;
  return shapes[topmostAt(shapes.map(shapeFromData), x, y, tolerance)];
}

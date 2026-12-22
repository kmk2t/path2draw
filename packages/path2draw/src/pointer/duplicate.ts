import { IDENTITY } from "../core/matrix.ts";
import type { Drawing } from "../publicInterface.ts";

export function duplicateShapes(
  drawing: Drawing,
  ids: readonly string[],
  options: { offset?: { x: number; y: number } } = {},
): string[] {
  if (typeof drawing?.update !== "function") {
    throw new TypeError("duplicateShapes: the first argument must be a drawing");
  }
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new TypeError("duplicateShapes: pass an array of ids (strings)");
  }
  const { x, y } = options?.offset ?? { x: 16, y: 16 };
  if (typeof x !== "number" || typeof y !== "number") {
    throw new TypeError("duplicateShapes: offset must be an object with the numbers x and y");
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError("duplicateShapes: offset must have finite numbers");
  }
  const wanted = new Set(ids);
  const originals = drawing.shapes.filter((shape) => wanted.has(shape.id));
  const top = originals.at(-1);
  if (!top) return [];
  const eachUnderTheOneBefore = originals.reverse().map(({ id: _, transform, ...shape }) => {
    const [a, b, c, d, e, f] = transform ?? IDENTITY;
    return {
      ...shape,
      transform: [a, b, c, d, e + x, f + y] as const,
      z: { above: top.id },
    };
  });
  const topToBottom = drawing.update(eachUnderTheOneBefore);
  return topToBottom.reverse();
}

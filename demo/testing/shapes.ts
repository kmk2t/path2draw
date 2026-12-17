import type { Drawing, PathStyle, ShapeData, ShapeProps } from "path2draw";

let added = 0;

/** Adds a shape under a new id (`shape-1`, `shape-2`, …) with `drawing.update`, and returns the id */
export function addShape(
  drawing: Drawing,
  d: NonNullable<ShapeProps["d"]>,
  style?: PathStyle,
): string {
  const id = `shape-${++added}`;
  drawing.update([{ id, d, ...(style && { style }) }]);
  return id;
}

/** The ids of the shapes, bottom to top */
export const idsOf = (drawing: Drawing): string[] => drawing.shapes.map((shape) => shape.id);

/** The shape of `id`, or `undefined` if the drawing has none */
export const shapeOf = (drawing: Drawing, id: string): ShapeData | undefined =>
  drawing.getByIds([id])[0];

/** The transform of the shape as a `DOMMatrix` (the identity when it has none) */
export const matrixOf = (shape: ShapeData | undefined): DOMMatrix =>
  new DOMMatrix(shape?.transform?.slice());

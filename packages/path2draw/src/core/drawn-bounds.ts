import { type Bounds, commandsBounds } from "./bounds.ts";
import { applyToPoint, IDENTITY } from "./matrix.ts";
import { parsePathData } from "./parse.ts";
import { strokeToPathData } from "./stroke.ts";
import { type ResolvedStyle, resolveStyle } from "./style.ts";
import type { Shape } from "./types.ts";

export function strokeReach(stroke: NonNullable<ResolvedStyle["stroke"]>): number {
  let k = 1;
  if (stroke.cap === "square") k = Math.SQRT2;
  if (stroke.join === "miter") k = Math.max(k, stroke.miterLimit);
  return (stroke.width / 2) * k;
}

function work(shape: Shape): Bounds | null {
  const { stroke } = resolveStyle(shape.style);
  const box = commandsBounds(
    parsePathData(shape.type === "path" ? shape.d : strokeToPathData(shape)).commands,
  );
  if (!box) return null;
  const reach = stroke ? strokeReach(stroke) : 0;
  const matrix = shape.transform ?? IDENTITY;
  const [a, b, c, d] = matrix;
  // The box around the box (the line width added) turned by the matrix: from its middle and half the sides
  const halfWidth = box.width / 2 + reach;
  const halfHeight = box.height / 2 + reach;
  const [middleX, middleY] = applyToPoint(matrix, box.x + box.width / 2, box.y + box.height / 2);
  const w = Math.abs(a) * halfWidth + Math.abs(c) * halfHeight;
  const h = Math.abs(b) * halfWidth + Math.abs(d) * halfHeight;
  return { x: middleX - w, y: middleY - h, width: 2 * w, height: 2 * h };
}

const known = new WeakMap<Shape, Bounds | null>();

/**
 * The box around what is drawn of the shape (the line width, the caps and joins, and `transform` included), in drawing units.
 * `null` when no box can be told (a path with no line, such as `M 0 0`): the caller draws the shape always. Shapes are not changed (a change means a new object), so
 * the box is worked out again only for a changed shape.
 */
export function drawnBounds(shape: Shape): Bounds | null {
  let box = known.get(shape);
  if (box === undefined) {
    box = work(shape);
    known.set(shape, box);
  }
  return box;
}

/** Whether the boxes share an area or touch. A number that is not one (NaN) counts as overlapping, so that the shape is drawn. */
export const overlaps = (a: Bounds, b: Bounds): boolean =>
  !(a.x > b.x + b.width || b.x > a.x + a.width || a.y > b.y + b.height || b.y > a.y + a.height);

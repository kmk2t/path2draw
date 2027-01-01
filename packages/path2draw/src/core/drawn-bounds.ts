import { type Bounds, commandsBounds } from "./bounds.ts";
import { imageOf } from "./image.ts";
import { applyToPoint, IDENTITY } from "./matrix.ts";
import { asSeen } from "./morph-pairs.ts";
import { parsePathData } from "./parse.ts";
import { pathBox } from "./path-box.ts";
import { strokeToPathData } from "./stroke.ts";
import { type ResolvedStyle, resolveStyle } from "./style.ts";
import type { Scene, Shape } from "./types.ts";

export function strokeReach(stroke: NonNullable<ResolvedStyle["stroke"]>): number {
  let k = 1;
  if (stroke.cap === "square") k = Math.SQRT2;
  if (stroke.join === "miter") k = Math.max(k, stroke.miterLimit);
  return (stroke.width / 2) * k;
}

function work(shape: Shape): Bounds | null {
  const { stroke } = resolveStyle(shape.style);
  const box =
    shape.type === "path"
      ? pathBox(shape)
      : commandsBounds(parsePathData(strokeToPathData(shape)).commands);
  if (!box) return null;
  const reach = stroke && !imageOf(shape) ? strokeReach(stroke) : 0;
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

export const BLUR_REACH_IN_SIGMAS = 3;

export function boundsWithEffects(shape: Shape): Bounds | null {
  const box = drawnBounds(shape);
  const { shadow, blur } = resolveStyle(shape.style);
  if (!box || !(shadow || blur)) return box;
  const { x, y, blur: shadowBlur } = shadow ?? { x: 0, y: 0, blur: 0 };
  const reach = BLUR_REACH_IN_SIGMAS * Math.hypot(blur, shadowBlur / 2);
  return {
    x: box.x + Math.min(x, 0) - reach,
    y: box.y + Math.min(y, 0) - reach,
    width: box.width + Math.abs(x) + 2 * reach,
    height: box.height + Math.abs(y) + 2 * reach,
  };
}

/**
 * The part of the drawing its exports show, in drawing units: the sheet; on an infinite canvas,
 * the box around what is drawn of the shapes that are not hidden, with 16 units on each side,
 * rounded out to whole units (1 × 1 at the origin when nothing is drawn).
 */
export function exportBox(scene: Scene): Bounds {
  if (scene.width !== Number.POSITIVE_INFINITY) {
    return { x: 0, y: 0, width: scene.width, height: scene.height };
  }
  const margin = 16;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const shape of Object.values(asSeen(scene).shapes)) {
    const { fill, stroke } = resolveStyle(shape.style);
    const box = !shape.hidden && (fill || stroke || imageOf(shape)) && boundsWithEffects(shape);
    if (!box) continue;
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  if (!(left <= right && top <= bottom)) return { x: 0, y: 0, width: 1, height: 1 };
  // whole units, so that an image has the same scale on both axes
  const x = Math.floor(left - margin);
  const y = Math.floor(top - margin);
  return { x, y, width: Math.ceil(right + margin) - x, height: Math.ceil(bottom + margin) - y };
}

/** Whether the boxes share an area or touch. A number that is not one (NaN) counts as overlapping, so that the shape is drawn. */
export const overlaps = (a: Bounds, b: Bounds): boolean =>
  !(a.x > b.x + b.width || b.x > a.x + a.width || a.y > b.y + b.height || b.y > a.y + a.height);

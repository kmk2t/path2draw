import { PathData } from "../core/path-data.ts";
import type { Shape, ShapeProps } from "../core/types.ts";

type FlatXYPairs = readonly number[];

/** What a shape gets when what was grabbed is dragged, in the coordinates of the path */
export type Pull = (dx: number, dy: number) => ShapeProps;

/** A line or a curve between the points `from` and `to` */
export interface Segment {
  from: number;
  to: number;
  cubic: readonly number[];
  curved?: boolean;
}

export interface Curve {
  segments: readonly Segment[];
  bend(segment: number, t: number): Pull;
  moveControls?(segment: number, moves: readonly [number, number, number, number]): ShapeProps;
}

/** The points of a path that can be dragged */
export interface Handles {
  spots: FlatXYPairs;
  move(handle: number, dx: number, dy: number): ShapeProps;
  curve?: Curve;
  edgeFrom?: number;
  radiusAt?: number;
  addRemove?: {
    closed?: boolean;
    remove(handle: number): ShapeProps;
    add(segment: number, t: number): ShapeProps;
  };
}

export interface Nearest {
  /** The place of the curve, or -1 */
  readonly at: number;
  /** How far along it, from 0 to 1 */
  readonly t: number;
  readonly away: number;
}

/** Path data, and the points of it. Each tool has its own in JavaScript, for a drawing without this */
export interface PathMaker {
  handlesOf(shape: Shape, unitsPerCssPx: number): Handles | null;
  nearest(cubics: readonly (readonly number[])[], x: number, y: number): Nearest;
  lines(points: FlatXYPairs, isClosed: boolean): string;
  /** The line of the pen */
  fitted(points: FlatXYPairs, tolerance: number): string;
  /** Between two opposite corners */
  ellipse(x0: number, y0: number, x1: number, y1: number): string;
  roundRect(x0: number, y0: number, x1: number, y1: number, radius: number): string;
}

/** The path data of lines from point to point */
export function linesData(
  { paths }: { readonly paths?: PathMaker | undefined },
  points: FlatXYPairs,
  isClosed = false,
): string {
  if (paths) return paths.lines(points, isClosed);
  const path = new PathData();
  for (let i = 0; i < points.length; i += 2)
    path.lineTo(...(points.slice(i, i + 2) as [number, number]));
  if (isClosed) path.closePath();
  return path.toString();
}

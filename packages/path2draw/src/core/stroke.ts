import { roundTo } from "./round.ts";
import type { StrokeShape } from "./types.ts";

export interface Point {
  x: number;
  y: number;
}

/** A function that builds `d` from a list of points. Can be plugged into `smoothing` of `strokeToPathData`. */
export type Smoother = (points: readonly Point[]) => string;

export interface StrokeToPathDataOptions {
  /**
   * - `'bezier'` (default): `Convert.bezierCurveCommands` from the original svg-drawing. Builds control points from the two neighboring points.
   * - `'none'`: connects with straight lines.
   * - A function: builds `d` from a list of points (can wrap `perfect-freehand` and the like).
   */
  smoothing?: "bezier" | "none" | Smoother;
  /** Control point length ratio for `'bezier'` (default 0.2, same as the original). */
  ratio?: number;
  /**
   * With `'bezier'`, restrains control points so that the curve does not overshoot outside the points (default true).
   * - At a corner (a point where the direction changes by more than 45°), shortens the control points, and leaves a sharp corner at 90° or more.
   * - Limits the control point length to half the segment length (so it does not overshoot even if the spacing between points changes suddenly).
   *
   * `false` uses the same calculation as the original (for a point list with gentle curves and even spacing, both give the same result).
   */
  clamp?: boolean;
}

const DEFAULT_RATIO = 0.2;
/** If the direction change is at most this, control points are not restrained (cos 45°). */
const SMOOTH_COS = Math.SQRT1_2;
/** Upper limit of the control point length (as a ratio of the segment length). Even both ends together do not exceed the segment length. */
const MAX_HANDLE = 0.5;

const DECIMALS = 2;
const DOT_LENGTH = 10 ** -DECIMALS;

/** Same rounding as the original (2 decimal places). */
export const round = (n: number): number => roundTo(n, DECIMALS);

/** The target `traceStroke` draws into. Requires only three methods of the standard `CanvasPath` (`Path2D`, ctx). */
export interface StrokeTarget {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
}

export interface TraceStrokeOptions {
  /** `'bezier'` (default) or `'none'` (straight lines). Same meaning as in `strokeToPathData`. */
  smoothing?: "bezier" | "none";
  ratio?: number;
  clamp?: boolean;
}

export function pointsOf(stroke: Pick<StrokeShape, "points">): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 1 < stroke.points.length; i += 2) {
    out.push({ x: stroke.points[i] as number, y: stroke.points[i + 1] as number });
  }
  return out;
}

// Original Convert._controlPoint: converts start + (next - prev) to polar coordinates, scales by ratio, and converts back to Cartesian.
// To get the same floating-point results as the original, the calculation that goes through atan2, cos and sin is kept as is.
// `limit` is the upper limit of the control point length (when `clamp`). When the limit is not reached, the value is the same as the original.
function controlPoint(
  prev: Point,
  start: Point,
  next: Point,
  ratio: number,
  limit = Number.POSITIVE_INFINITY,
): [number, number] {
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const value = Math.min(Math.sqrt(dx ** 2 + dy ** 2) * ratio, limit);
  const angle = Math.atan2(dy, dx);
  return [start.x + Math.cos(angle) * value, start.y + Math.sin(angle) * value];
}

/**
 * The smoothness (0 to 1) at point `b`. 1 if the direction change along `a`→`b`→`c` is 45° or less, 0 if 90° or more (stays a sharp corner).
 * Placing a control point along the direction connecting the neighboring points (`c - a`) bulges outside the polyline at a sharp corner, so that is restrained.
 */
function smoothness(a: Point, b: Point, c: Point): number {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (len === 0) return 1; // An end point or overlapping points. No direction change
  return Math.max(0, Math.min(1, (ux * vx + uy * vy) / len / SMOOTH_COS));
}

function isDot(p: readonly Point[]): boolean {
  const first = p[0];
  return !!first && p.length >= 2 && p.every((q) => q.x === first.x && q.y === first.y);
}

/** A line of length 0 draws nothing on a canvas (Chrome, WebKit), but a dot in SVG. */
function traceDot(path: StrokeTarget, at: Point): void {
  const x = round(at.x);
  const y = round(at.y);
  path.moveTo(x, y);
  path.lineTo(round(x + DOT_LENGTH), y);
}

function traceLine(path: StrokeTarget, p: readonly Point[]): void {
  p.forEach((q, i) => {
    if (i === 0) path.moveTo(round(q.x), round(q.y));
    else path.lineTo(round(q.x), round(q.y));
  });
}

function traceBezier(path: StrokeTarget, p: readonly Point[], ratio: number, clamp: boolean): void {
  if (p.length < 3) {
    traceLine(path, p);
    return;
  }
  const at = (i: number) => p[i] as Point;
  path.moveTo(round(at(0).x), round(at(0).y));
  for (let i = 1; i < p.length; i++) {
    const p1 = at(Math.max(i - 2, 0));
    const p2 = at(i - 1);
    const p3 = at(i);
    const p4 = at(i < p.length - 1 ? i + 1 : i);
    const limit = clamp ? Math.hypot(p3.x - p2.x, p3.y - p2.y) * MAX_HANDLE : undefined;
    const r1 = clamp ? ratio * smoothness(p1, p2, p3) : ratio;
    const r2 = clamp ? ratio * smoothness(p2, p3, p4) : ratio;
    const [c1x, c1y] = controlPoint(p1, p2, p3, r1, limit);
    const [c2x, c2y] = controlPoint(p4, p3, p2, r2, limit);
    path.bezierCurveTo(round(c1x), round(c1y), round(c2x), round(c2y), round(p3.x), round(p3.y));
  }
}

/**
 * Draws a list of freehand points into the given path with `moveTo`, `lineTo` and `bezierCurveTo`.
 * Same rounding as `strokeToPathData` (2 decimal places). A browser `Path2D` or a ctx can be passed as is.
 */
export function traceStroke(
  path: StrokeTarget,
  stroke: Pick<StrokeShape, "points">,
  { smoothing = "bezier", ratio = DEFAULT_RATIO, clamp = true }: TraceStrokeOptions = {},
): void {
  const pts = pointsOf(stroke);
  if (isDot(pts)) {
    traceDot(path, pts[0] as Point);
    return;
  }
  if (smoothing === "none") traceLine(path, pts);
  else traceBezier(path, pts, ratio, clamp);
}

function pathDataBuilder(): { target: StrokeTarget; result: () => string } {
  const parts: string[] = [];
  const add = (type: string, values: readonly number[]) =>
    parts.push(`${type} ${values.join(" ")}`);
  return {
    target: {
      moveTo: (x, y) => add("M", [x, y]),
      lineTo: (x, y) => add("L", [x, y]),
      bezierCurveTo: (a, b, c, d, x, y) => add("C", [a, b, c, d, x, y]),
    },
    result: () => parts.join(" "),
  };
}

/** Converts a list of freehand points to SVG path data. An empty string if there are no points. */
export function strokeToPathData(
  stroke: Pick<StrokeShape, "points">,
  options: StrokeToPathDataOptions = {},
): string {
  const { smoothing = "bezier", ratio = DEFAULT_RATIO, clamp = true } = options;
  if (typeof smoothing === "function") return smoothing(pointsOf(stroke));
  const { target, result } = pathDataBuilder();
  traceStroke(target, stroke, { smoothing, ratio, clamp });
  return result();
}

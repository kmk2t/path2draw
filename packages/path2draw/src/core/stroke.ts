import { roundTo } from "./round.ts";
import type { StrokeShape } from "./types.ts";
import { core, eachCommand } from "./wasm/core.ts";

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
const DECIMALS = 2;

/** Same rounding as the original (2 decimal places). */
export const round = (n: number): number => roundTo(n, DECIMALS);

/** The target `traceStroke` draws into. Requires only three methods of the standard `CanvasPath` (`Path2D`, ctx). */
export interface StrokeTarget {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
}

export interface PathTarget extends StrokeTarget {
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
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

const CURVED = 1;
const CLAMPED = 2;
const AS_DATA = 4;

function trace(
  { points }: Pick<StrokeShape, "points">,
  { smoothing = "bezier", ratio = DEFAULT_RATIO, clamp = true }: TraceStrokeOptions,
  as = 0,
): void {
  const { run, putNumbers } = core();
  const how = (smoothing === "none" ? 0 : CURVED) | (clamp ? CLAMPED : 0) | as;
  run.stroke(...putNumbers(points), how, ratio);
}

export function drawCommands(path: PathTarget, flat: ArrayLike<number>): void {
  const methods = {
    M: "moveTo",
    L: "lineTo",
    Q: "quadraticCurveTo",
    C: "bezierCurveTo",
    Z: "closePath",
  } as const;
  eachCommand(flat, (type, numbers) => {
    const draw = path[methods[type as keyof typeof methods]] as (...numbers: number[]) => void;
    draw.apply(path, numbers);
  });
}

/**
 * Draws a list of freehand points into the given path with `moveTo`, `lineTo` and `bezierCurveTo`.
 * Same rounding as `strokeToPathData` (2 decimal places). A browser `Path2D` or a ctx can be passed as is.
 */
export function traceStroke(
  path: StrokeTarget,
  stroke: Pick<StrokeShape, "points">,
  options: TraceStrokeOptions = {},
): void {
  trace(stroke, options);
  drawCommands(path as PathTarget, core().numbers());
}

/** Converts a list of freehand points to SVG path data. An empty string if there are no points. */
export function strokeToPathData(
  stroke: Pick<StrokeShape, "points">,
  options: StrokeToPathDataOptions = {},
): string {
  const { smoothing } = options;
  if (typeof smoothing === "function") return smoothing(pointsOf(stroke));
  trace(stroke, options as TraceStrokeOptions, AS_DATA);
  return core().text();
}

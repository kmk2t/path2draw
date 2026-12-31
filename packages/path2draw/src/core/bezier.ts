import type { Command } from "./commands.ts";
import type { Point } from "./stroke.ts";
import { core, flatten } from "./wasm/core.ts";

export type Cubic = readonly [number, number, number, number, number, number, number, number];

export function split(seg: readonly number[], t: number): [number[], number[]] {
  const left: number[] = [];
  const right: number[] = [];
  let level = [...seg];
  while (level.length) {
    left.push(level[0] as number, level[1] as number);
    right.unshift(level.at(-2) as number, level.at(-1) as number);
    const from = level;
    level = from.slice(0, -2).map((n, i) => n + ((from[i + 2] as number) - n) * t);
  }
  return [left, right];
}

export function pointAt(seg: readonly number[], t: number): [number, number] {
  return split(seg, t)[0].slice(-2) as [number, number];
}

/** The `t` (0 to 1) of the point of a Bézier curve (2 to 4 points, flat) nearest to `(x, y)` */
export function nearestT(seg: readonly number[], x: number, y: number): number {
  const { run, putNumbers } = core();
  return run.nearest(...putNumbers(seg), x, y);
}

export function quadToCubic(
  x0: number,
  y0: number,
  qx: number,
  qy: number,
  x: number,
  y: number,
): Cubic {
  const third = (from: number, to: number): number => from + ((to - from) * 2) / 3;
  return [x0, y0, third(x0, qx), third(y0, qy), third(x, qx), third(y, qy), x, y];
}

const EIGHTH_TURN = Math.PI / 4;

/**
 * The SVG arc from (x0, y0) as cubic Bézier curves, one for each `turn` or less (by default an
 * eighth of a turn, where each is less than a millionth of the radius away from the arc). The
 * radii are as `parsePathData` leaves them: greater than 0, with the ends apart. Ends so close
 * that the computation collapses give no curve at all.
 */
export function arcToCubics(
  x0: number,
  y0: number,
  rx: number,
  ry: number,
  rotation: number,
  largeArc: number,
  sweep: number,
  x: number,
  y: number,
  turn = EIGHTH_TURN,
): Cubic[] {
  const { run, putNumbers } = core();
  run.arc(putNumbers([x0, y0, rx, ry, rotation, largeArc, sweep, x, y])[0], turn);
  return givenCubics();
}

function givenCubics(): Cubic[] {
  const flat = [...core().numbers()];
  return Array.from(
    { length: flat.length / 8 },
    (_, i) => flat.slice(i * 8, i * 8 + 8) as unknown as Cubic,
  );
}

export type Writable = Extract<Command, readonly ["M" | "L" | "Q" | "C" | "Z", ...number[]]>;

export function relativePathData(commands: readonly Writable[]): string {
  const { run, putNumbers, text } = core();
  run.relative(...putNumbers(flatten(commands)));
  return text();
}

export function joinCubics(a: readonly number[], b: readonly number[]): number[] {
  const { run, putNumbers, numbers } = core();
  run.join(putNumbers([...a, ...b])[0]);
  return [...numbers().subarray(2)];
}

export function fitCubics(
  points: readonly Point[],
  firstTangent: Point,
  lastTangent: Point,
  tolerance: number,
  reach = 1,
): Cubic[] {
  const { run, putNumbers } = core();
  const ends = [firstTangent, lastTangent].flatMap(({ x, y }) => [x, y]);
  const xy = points.flatMap(({ x, y }) => [x, y]);
  run.fit(...putNumbers(xy, ends), tolerance, reach);
  return givenCubics();
}

export const penTolerance = (lineWidth: number, pixel = 1): number =>
  Math.max(0.5 * pixel, Math.min(lineWidth / 4, pixel));

export function fittedPathData(points: number[], tolerance: number): string {
  const { run, putNumbers, text } = core();
  run.fitted(...putNumbers(points), tolerance);
  return text();
}

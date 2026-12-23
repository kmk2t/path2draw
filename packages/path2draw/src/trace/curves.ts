import { fitCubics, relativePathData, type Writable } from "../core/bezier.ts";
import type { Point } from "../core/stroke.ts";
import type { Pause } from "./ink.ts";

export const LONGEST_PATH = 60_000;

const DIRECTION_SPAN_POINTS = 3;

function cosAt(points: readonly Point[], i: number, reach: number): number {
  const n = points.length;
  const a = points[(i - reach + n) % n] as Point;
  const b = points[i] as Point;
  const c = points[(i + reach) % n] as Point;
  const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
  return (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
}

function findCorners(points: readonly Point[]): number[] {
  const CORNER_COS = Math.cos((42 * Math.PI) / 180);
  const n = points.length;
  if (n < 4 * DIRECTION_SPAN_POINTS) return [];
  const cosNearAndFar = (i: number) =>
    Math.max(cosAt(points, i, DIRECTION_SPAN_POINTS), cosAt(points, i, 2 * DIRECTION_SPAN_POINTS));
  const cos = points.map((_, i) => cosNearAndFar(i));
  const corners: number[] = [];
  cos.forEach((own, i) => {
    if (own > CORNER_COS) return;
    for (let k = 1; k <= DIRECTION_SPAN_POINTS; k++) {
      if ((cos[(i + k) % n] as number) < own || (cos[(i - k + n) % n] as number) <= own) return;
    }
    corners.push(i);
  });
  return corners;
}

export function meetingPoint(a: Point, b: Point, c: Point, d: Point): Point {
  const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / cross;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function cutOffTipOf(points: readonly Point[], i: number): Point {
  const NEAR = 2;
  const farthest = Math.min(2.5, points.length * 0.03);
  const at = (k: number) => points[(i + k + points.length) % points.length] as Point;
  const own = at(0);
  const tip = meetingPoint(
    at(-DIRECTION_SPAN_POINTS - 1),
    at(-NEAR),
    at(NEAR),
    at(DIRECTION_SPAN_POINTS + 1),
  );
  return Math.hypot(tip.x - own.x, tip.y - own.y) <= farthest ? tip : own;
}

export function direction(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

export function isStraight(run: readonly Point[], tolerance: number): boolean {
  const a = run[0] as Point;
  const along = direction(a, run.at(-1) as Point);
  return run.every((p) => Math.abs((p.x - a.x) * along.y - (p.y - a.y) * along.x) <= tolerance);
}

export function withoutPixelSteps(run: readonly Point[]): readonly Point[] {
  return run.map((p, i) => {
    const a = run[i - 1];
    const b = run[i + 1];
    return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 } : p;
  });
}

export function outlineCommands(points: readonly Point[], farthest: number): Writable[] {
  const LENGTH_TO_TOLERANCE = 1 / 150;
  const n = points.length;
  const tolerance = Math.min(farthest, n * LENGTH_TO_TOLERANCE);
  const corners = findCorners(points);
  const tips = new Map(corners.map((i) => [i, cutOffTipOf(points, i)]));
  const first = corners[0] ?? 0;
  const breaks = corners.length > 1 ? corners : [first, (first + (n >> 1)) % n];
  const placeOf = (i: number) => tips.get(i) ?? (points[i] as Point);
  const passing = (i: number, way: 1 | -1) =>
    direction(
      points[(i - way * DIRECTION_SPAN_POINTS + n * DIRECTION_SPAN_POINTS) % n] as Point,
      points[(i + way * DIRECTION_SPAN_POINTS + n * DIRECTION_SPAN_POINTS) % n] as Point,
    );

  const start = placeOf(first);
  const commands: Writable[] = [["M", start.x, start.y]];
  breaks.forEach((from, k) => {
    const to = breaks[(k + 1) % breaks.length] as number;
    const length = (to - from + n) % n || n;
    const end = placeOf(to);
    const run = [placeOf(from)];
    for (let j = tips.has(from) ? 2 : 1; j <= length - (tips.has(to) ? 2 : 1); j++) {
      run.push(points[(from + j) % n] as Point);
    }
    run.push(end);
    if (isStraight(run, tolerance)) {
      commands.push(["L", end.x, end.y]);
      return;
    }
    const smooth = withoutPixelSteps(run);
    const near = Math.min(DIRECTION_SPAN_POINTS, smooth.length - 1);
    const leaving = tips.has(from)
      ? direction(smooth[0] as Point, smooth[near] as Point)
      : passing(from, 1);
    const arriving = tips.has(to) ? direction(end, smooth.at(-1 - near) as Point) : passing(to, -1);
    for (const [, , a, b, c, d, x, y] of fitCubics(
      smooth,
      leaving,
      arriving,
      tolerance,
      DIRECTION_SPAN_POINTS,
    )) {
      commands.push(["C", a, b, c, d, x, y]);
    }
  });
  commands.push(["Z"]);
  return commands;
}

async function pathOfAll(
  outlines: readonly (readonly Point[])[],
  tolerance: number,
  scale: number,
  pause: Pause,
): Promise<string> {
  const commands: Writable[] = [];
  for (const outline of outlines) {
    for (const [type, ...at] of outlineCommands(outline, tolerance)) {
      commands.push([type, ...at.map((v) => v * scale)] as unknown as Writable);
    }
    await pause();
  }
  return relativePathData(commands);
}

function reachOf(outline: readonly Point[]): number {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of outline) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return Math.max(right - left, bottom - top);
}

function withFewerPoints(outline: readonly Point[], every: number): readonly Point[] {
  const FEWEST = 12;
  const step = Math.min(every, Math.floor(outline.length / FEWEST));
  if (step < 2) return outline;
  return Array.from({ length: Math.ceil(outline.length / step) }, (_, i) => {
    const near = outline.slice(i * step, (i + 1) * step);
    return {
      x: near.reduce((sum, { x }) => sum + x, 0) / near.length,
      y: near.reduce((sum, { y }) => sum + y, 0) / near.length,
    };
  });
}

export async function pathOfOutlines(
  outlines: readonly (readonly Point[])[],
  tolerance: number,
  scale: number,
  pause: Pause,
): Promise<string> {
  const COARSER = 1.5;
  const ROUNDS_WITH_EVERY_POINT = 4;
  const SMALLEST_REACH = 4;
  const [outer = [], ...holes] = outlines;
  let d = await pathOfAll(outlines, tolerance, scale, pause);
  for (let round = 1; d.length > LONGEST_PATH; round++) {
    const coarser = COARSER ** round;
    const every = Math.floor(COARSER ** (round - ROUNDS_WITH_EVERY_POINT));
    const kept = [outer, ...holes.filter((hole) => reachOf(hole) >= SMALLEST_REACH * coarser)].map(
      (outline) => withFewerPoints(outline, every),
    );
    d = await pathOfAll(kept, tolerance * coarser, scale, pause);
  }
  return d;
}

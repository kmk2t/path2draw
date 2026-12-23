import { fitCubics, type Writable } from "../core/bezier.ts";
import type { Point } from "../core/stroke.ts";

/** How many points on each side of a point tell its direction */
const REACH = 3;

/** How much the outline turns at a point, as the cosine of the angle, seen from `reach` points on each side */
function cosAt(points: readonly Point[], i: number, reach: number): number {
  const n = points.length;
  const a = points[(i - reach + n) % n] as Point;
  const b = points[i] as Point;
  const c = points[(i + reach) % n] as Point;
  const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
  return (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
}

/**
 * The points where a closed outline turns at once, the sharpest one of each turn. The round end of
 * a line turns as much, but little by little: seen from nearby, it hardly turns.
 */
function findCorners(points: readonly Point[]): number[] {
  const CORNER_COS = Math.cos((42 * Math.PI) / 180);
  const n = points.length;
  if (n < 4 * REACH) return [];
  const cos = points.map((_, i) => Math.max(cosAt(points, i, REACH), cosAt(points, i, 2 * REACH)));
  const corners: number[] = [];
  cos.forEach((own, i) => {
    if (own > CORNER_COS) return;
    for (let k = 1; k <= REACH; k++) {
      if ((cos[(i + k) % n] as number) < own || (cos[(i - k + n) % n] as number) <= own) return;
    }
    corners.push(i);
  });
  return corners;
}

/** Where the two sides of a corner meet: the threshold between pixels cuts its tip off. */
function tipOf(points: readonly Point[], i: number): Point {
  const NEAR = 2;
  const farthest = Math.min(2.5, points.length * 0.03);
  const at = (k: number) => points[(i + k + points.length) % points.length] as Point;
  const own = at(0);
  const [a, b, c, d] = [at(-REACH - 1), at(-NEAR), at(NEAR), at(REACH + 1)];
  const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / cross;
  const tip = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  return Math.hypot(tip.x - own.x, tip.y - own.y) <= farthest ? tip : own;
}

function direction(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

function isStraight(run: readonly Point[], tolerance: number): boolean {
  const a = run[0] as Point;
  const along = direction(a, run.at(-1) as Point);
  return run.every((p) => Math.abs((p.x - a.x) * along.y - (p.y - a.y) * along.x) <= tolerance);
}

/** Takes the steps of the pixels out of a run. Its two ends stay. */
function evened(run: readonly Point[]): readonly Point[] {
  return run.map((p, i) => {
    const a = run[i - 1];
    const b = run[i + 1];
    return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 } : p;
  });
}

/**
 * A closed outline as path data: lines between its corners where it is straight, curves elsewhere.
 * They stay within `farthest` pixels of the outline, and closer to a short one (a small letter).
 */
export function outlineCommands(points: readonly Point[], farthest: number): Writable[] {
  const LENGTH_TO_TOLERANCE = 1 / 150;
  const n = points.length;
  const tolerance = Math.min(farthest, n * LENGTH_TO_TOLERANCE);
  const corners = findCorners(points);
  const tips = new Map(corners.map((i) => [i, tipOf(points, i)]));
  const first = corners[0] ?? 0;
  const breaks = corners.length > 1 ? corners : [first, (first + (n >> 1)) % n];
  const placeOf = (i: number) => tips.get(i) ?? (points[i] as Point);
  const passing = (i: number, way: 1 | -1) =>
    direction(
      points[(i - way * REACH + n * REACH) % n] as Point,
      points[(i + way * REACH + n * REACH) % n] as Point,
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
    const smooth = evened(run);
    const near = Math.min(REACH, smooth.length - 1);
    const leaving = tips.has(from)
      ? direction(smooth[0] as Point, smooth[near] as Point)
      : passing(from, 1);
    const arriving = tips.has(to) ? direction(end, smooth.at(-1 - near) as Point) : passing(to, -1);
    for (const [, , a, b, c, d, x, y] of fitCubics(smooth, leaving, arriving, tolerance, REACH)) {
      commands.push(["C", a, b, c, d, x, y]);
    }
  });
  commands.push(["Z"]);
  return commands;
}

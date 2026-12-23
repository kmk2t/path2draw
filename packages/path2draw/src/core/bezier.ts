import { arcToCenter } from "./bounds.ts";
import { type Command, formatNumber } from "./commands.ts";
import { type Point, round, traceStroke } from "./stroke.ts";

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
  const NEAREST_T_STEPS = 16;
  let low = 0;
  let high = 1;
  let best = 0;
  for (let round = 0; round < 6; round++) {
    const step = (high - low) / NEAREST_T_STEPS;
    let near = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= NEAREST_T_STEPS; i++) {
      const [px, py] = pointAt(seg, low + step * i);
      const away = Math.hypot(px - x, py - y);
      if (away < near) [near, best] = [away, low + step * i];
    }
    [low, high] = [Math.max(0, best - step), Math.min(1, best + step)];
  }
  return best;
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
  const arc = arcToCenter(x0, y0, rx, ry, rotation, largeArc, sweep, x, y);
  const pieces = Math.max(1, Math.ceil(Math.abs(arc.delta) / turn - 1e-9));
  const step = arc.delta / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const cos = Math.cos(arc.phi);
  const sin = Math.sin(arc.phi);
  const on = (ux: number, uy: number): [number, number] => [
    arc.cx + cos * arc.rx * ux - sin * arc.ry * uy,
    arc.cy + sin * arc.rx * ux + cos * arc.ry * uy,
  ];
  const cubics: Cubic[] = [];
  let from: [number, number] = [x0, y0];
  for (let i = 1; i <= pieces; i++) {
    const a = arc.theta + step * (i - 1);
    const b = a + step;
    const to: [number, number] = i === pieces ? [x, y] : on(Math.cos(b), Math.sin(b));
    cubics.push([
      ...from,
      ...on(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)),
      ...on(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)),
      ...to,
    ]);
    from = to;
  }
  return cubics;
}

export type Writable = Extract<Command, readonly ["M" | "L" | "Q" | "C" | "Z", ...number[]]>;

export function relativePathData(commands: readonly Writable[]): string {
  let d = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  for (const [type, ...numbers] of commands) {
    if (type === "Z") {
      d += "z";
      x = startX;
      y = startY;
      continue;
    }
    const isM = type === "M";
    const rounded = numbers.map((n) => round(n));
    d += isM ? "M" : type.toLowerCase();
    d += rounded.map((n, i) => formatNumber(n - (isM ? 0 : i % 2 ? y : x), 2)).join(" ");
    x = rounded.at(-2) as number;
    y = rounded.at(-1) as number;
    if (isM) {
      startX = x;
      startY = y;
    }
  }
  return d;
}

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const len = (a: Point): number => Math.hypot(a.x, a.y);
const unit = (a: Point): Point => {
  const l = len(a);
  return l ? mul(a, 1 / l) : { x: 0, y: 0 };
};

type Seg = [Point, Point, Point, Point];

const bez = ([p0, p1, p2, p3]: Seg, t: number): Point => {
  const u = 1 - t;
  return add(
    add(mul(p0, u * u * u), mul(p1, 3 * u * u * t)),
    add(mul(p2, 3 * u * t * t), mul(p3, t * t * t)),
  );
};

const slope = ([p0, p1, p2, p3]: Seg, t: number): Point => {
  const u = 1 - t;
  return add(
    add(mul(sub(p1, p0), 3 * u * u), mul(sub(p2, p1), 6 * u * t)),
    mul(sub(p3, p2), 3 * t * t),
  );
};

const curvature = ([p0, p1, p2, p3]: Seg, t: number): Point =>
  add(mul(add(sub(p2, mul(p1, 2)), p0), 6 * (1 - t)), mul(add(sub(p3, mul(p2, 2)), p1), 6 * t));

function fitHandles(pts: readonly Point[], at: readonly number[], t1: Point, t2: Point): Seg {
  const a = pts[0] as Point;
  const b = pts.at(-1) as Point;
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  at.forEach((t, i) => {
    const a1 = mul(t1, 3 * t * (1 - t) ** 2);
    const a2 = mul(t2, 3 * t * t * (1 - t));
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    const rest = sub(pts[i] as Point, bez([a, a, b, b], t));
    x0 += dot(a1, rest);
    x1 += dot(a2, rest);
  });
  const det = c00 * c11 - c01 * c01;
  const chord = len(sub(b, a));
  let l = det ? (x0 * c11 - x1 * c01) / det : 0;
  let r = det ? (c00 * x1 - c01 * x0) / det : 0;
  const run = pts.slice(1).reduce((sum, p, i) => sum + len(sub(p, pts[i] as Point)), 0);
  const flungOff = l > run || r > run;
  if (l < chord * 1e-6 || r < chord * 1e-6 || flungOff) l = r = chord / 3;
  return [a, add(a, mul(t1, l)), add(b, mul(t2, r)), b];
}

function alongTheRun(pts: readonly Point[]): number[] {
  const at = [0];
  for (let i = 1; i < pts.length; i++) {
    at.push((at[i - 1] as number) + len(sub(pts[i] as Point, pts[i - 1] as Point)));
  }
  const total = at.at(-1) || 1;
  return at.map((v) => v / total);
}

export function joinCubics(a: readonly number[], b: readonly number[]): number[] {
  const SAMPLES_OF_EACH = 8;
  const pt = (n: readonly number[], i: number): Point => ({
    x: n[i] as number,
    y: n[i + 1] as number,
  });
  const seg = (n: readonly number[]): Seg => [pt(n, 0), pt(n, 2), pt(n, 4), pt(n, 6)];
  const [sa, sb] = [seg(a), seg(b)];
  const pts = [sa, sb].flatMap((s, last) =>
    Array.from({ length: SAMPLES_OF_EACH + last }, (_, i) => bez(s, i / SAMPLES_OF_EACH)),
  );
  const direction = (from: Point, to: Point, far: Point): Point => {
    const v = sub(to, from);
    return unit(len(v) ? v : sub(far, from));
  };
  const [, c1, c2, end] = fitHandles(
    pts,
    alongTheRun(pts),
    direction(sa[0], sa[1], sb[3]),
    direction(sb[3], sb[2], sa[0]),
  );
  return [c1.x, c1.y, c2.x, c2.y, end.x, end.y];
}

function fitRun(
  pts: readonly Point[],
  t1: Point,
  t2: Point,
  tolerance: number,
  out: Seg[],
  reach = 1,
): void {
  let at = alongTheRun(pts);
  let seg = fitHandles(pts, at, t1, t2);
  for (let tries = 0; ; tries++) {
    let worst = 0;
    let far = 1;
    for (let i = 1; i < pts.length - 1; i++) {
      const gap = len(sub(bez(seg, at[i] as number), pts[i] as Point));
      if (gap > worst) {
        worst = gap;
        far = i;
      }
    }
    if (worst <= tolerance || pts.length < 3) {
      out.push(seg);
      return;
    }
    if (tries > 3 || worst > tolerance * 4) {
      const before = pts[Math.max(0, far - reach)] as Point;
      const after = pts[Math.min(pts.length - 1, far + reach)] as Point;
      const mid = unit(sub(before, after));
      fitRun(pts.slice(0, far + 1), t1, mid, tolerance, out, reach);
      fitRun(pts.slice(far), mul(mid, -1), t2, tolerance, out, reach);
      return;
    }
    const now = seg;
    at = at.map((t, i) => {
      const off = sub(bez(now, t), pts[i] as Point);
      const v = slope(now, t);
      const den = dot(v, v) + dot(off, curvature(now, t));
      return den ? Math.max(0, Math.min(1, t - dot(off, v) / den)) : t;
    });
    seg = fitHandles(pts, at, t1, t2);
  }
}

export function fitCubics(
  points: readonly Point[],
  firstTangent: Point,
  lastTangent: Point,
  tolerance: number,
  reach = 1,
): Cubic[] {
  const out: Seg[] = [];
  if (points.length > 1) fitRun(points, firstTangent, lastTangent, tolerance, out, reach);
  return out.map((s) => [s[0].x, s[0].y, s[1].x, s[1].y, s[2].x, s[2].y, s[3].x, s[3].y]);
}

export const penTolerance = (lineWidth: number, pixel = 1): number =>
  Math.max(0.5 * pixel, Math.min(lineWidth / 4, pixel));

export function fittedPathData(points: number[], tolerance: number): string {
  const commands: Writable[] = [];
  traceStroke(
    {
      moveTo: (x, y) => commands.push(["M", x, y]),
      lineTo: (x, y) => commands.push(["L", x, y]),
      bezierCurveTo: (...n) => commands.push(["C", ...n]),
    },
    { points },
  );
  if (commands.length < 3) return relativePathData(commands);
  const segs: Seg[] = [];
  let from: Point = { x: commands[0]?.[1] as number, y: commands[0]?.[2] as number };
  for (const [, ...n] of commands.slice(1)) {
    const at = (i: number): Point => ({ x: n[i] as number, y: n[i + 1] as number });
    segs.push([from, at(0), at(2), at(4)]);
    from = at(4);
  }
  const fitted: Seg[] = [];
  let run: Point[] = [(segs[0] as Seg)[0]];
  segs.forEach((s, i) => {
    for (let k = 1; k <= 4; k++) run.push(bez(s, k / 4));
    const next = segs[i + 1];
    if (!next || !len(sub(s[3], s[2])) || !len(sub(next[1], next[0]))) {
      const end = run.length - 1;
      const first = unit(sub(run[1] as Point, run[0] as Point));
      const last = unit(sub(run[end - 1] as Point, run[end] as Point));
      fitRun(run, first, last, tolerance, fitted);
      run = [s[3]];
    }
  });
  const start = (fitted[0] as Seg)[0];
  return relativePathData([
    ["M", start.x, start.y],
    ...fitted.map((s): Writable => ["C", s[1].x, s[1].y, s[2].x, s[2].y, s[3].x, s[3].y]),
  ]);
}

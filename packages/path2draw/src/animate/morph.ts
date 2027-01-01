import { quadToCubic, split } from "../core/bezier.ts";
import type { PathShape, Shape } from "../core/types.ts";
import { type Line, linesOf, n } from "./lines.ts";
import { type Looks, looksOf, type MorphInPlace, styleBetween } from "./look.ts";

type Cubic = readonly number[];
type Point = readonly [x: number, y: number];

/** A line of cubic curves, with the part (0 to 1) of its length at which each of them ends. */
interface Way {
  readonly curves: readonly Cubic[];
  readonly ends: readonly number[];
  readonly closed: boolean;
}

/** Two forms of the same build: every number of the one becomes the number at its place in the other. */
export interface Morph {
  readonly from: readonly number[];
  readonly to: readonly number[];
  readonly lines: readonly { readonly curves: number; readonly closed: boolean }[];
}

function cubicOf(segment: readonly number[]): Cubic {
  const [x0, y0, x1, y1, x2, y2] = segment as [number, number, number, number, number, number];
  if (segment.length === 8) return segment;
  if (segment.length === 6) return quadToCubic(x0, y0, x1, y1, x2, y2);
  return quadToCubic(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2, x1, y1);
}

const wayOf = ({ segments, steps, length, closed }: Line): Way => ({
  curves: segments.map(cubicOf),
  ends: steps.map((ends, i) =>
    i === steps.length - 1 ? 1 : (ends.at(-1) as number) / (length || 1),
  ),
  closed,
});

function reversed({ curves, ends, closed }: Way): Way {
  const back = ([x0, y0, x1, y1, x2, y2, x3, y3]: Cubic) =>
    [x3, y3, x2, y2, x1, y1, x0, y0] as Cubic;
  return {
    curves: curves.map(back).reverse(),
    ends: [
      ...ends
        .slice(0, -1)
        .map((end) => 1 - end)
        .reverse(),
      1,
    ],
    closed,
  };
}

/** A line without an area as a closed one: there, and back the same way. */
function thereAndBack(way: Way): Way {
  const back = reversed(way);
  return {
    curves: [...way.curves, ...back.curves],
    ends: [...way.ends.map((end) => end / 2), ...back.ends.map((end) => (1 + end) / 2)],
    closed: true,
  };
}

/** The curves cut at `places`, which ascend to 1 and have every end of a curve among them. */
function cutAt({ curves, ends }: Way, places: readonly number[]): Cubic[] {
  const pieces: Cubic[] = [];
  let i = 0;
  let rest = curves[0] as Cubic;
  let from = 0;
  for (const place of places) {
    const end = ends[i] as number;
    if (place >= end && i < curves.length) {
      pieces.push(rest);
      i++;
      rest = curves[i] ?? rest;
    } else {
      const [before, after] = split(rest, (place - from) / (end - from));
      pieces.push(before);
      rest = after;
    }
    from = place;
  }
  return pieces;
}

/** The closed line with its start at `start`, a part (0 to 1) of its length. */
function startedAt(way: Way, start: number): Way {
  if (!start) return way;
  const places = way.ends.includes(start) ? way.ends : [...way.ends, start].sort((a, b) => a - b);
  const curves = cutAt(way, places);
  const first = places.indexOf(start) + 1;
  return {
    curves: [...curves.slice(first), ...curves.slice(0, first)],
    ends: [
      ...places.slice(first).map((place) => place - start),
      ...places.slice(0, first - 1).map((place) => place + 1 - start),
      1,
    ],
    closed: true,
  };
}

const POINTS = 32;

/** Points at an even pace along the line. */
function pointsOn({ curves, ends, closed }: Way): Point[] {
  let i = 0;
  return Array.from({ length: POINTS }, (_, k) => {
    const place = k / (closed ? POINTS : POINTS - 1);
    while (i < ends.length - 1 && (ends[i] as number) < place) i++;
    const from = ends[i - 1] ?? 0;
    const share = (place - from) / ((ends[i] as number) - from || 1);
    return split(curves[i] as Cubic, share)[0].slice(-2) as [number, number];
  });
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

function boxOf(points: readonly Point[]): Box {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  return { x: left + width / 2, y: top + height / 2, size: Math.hypot(width, height) || 1 };
}

/** The points as if their box had its middle at 0, 0 and a size of 1. */
function inOwnBox(points: readonly Point[]): Point[] {
  const { x, y, size } = boxOf(points);
  return points.map(([px, py]) => [(px - x) / size, (py - y) / size]);
}

function areaOf(points: readonly Point[]): number {
  return points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length] as Point;
    return sum + (x * nextY - nextX * y) / 2;
  }, 0);
}

/** The start and the direction of `to` with which its points have the shortest way from those of `from`. */
function turnedTowards(from: Way, to: Way): Way {
  const EVEN_STARTS = 16;
  const starts = from.closed
    ? [
        ...new Set([
          0,
          ...to.ends.slice(0, -1),
          ...Array.from({ length: EVEN_STARTS }, (_, i) => i / EVEN_STARTS),
        ]),
      ]
    : [];
  const goal = inOwnBox(pointsOn(from));
  const points = pointsOn(to);
  const { x, y, size } = boxOf(points);
  let best = to;
  let shortest = Number.POSITIVE_INFINITY;
  const candidates = from.closed
    ? starts.map((start) => () => startedAt(to, start))
    : [() => to, () => reversed(to)];
  for (const candidate of candidates) {
    const way = candidate();
    const length = pointsOn(way).reduce((sum, [px, py], i) => {
      const [goalX, goalY] = goal[i] as Point;
      return sum + ((px - x) / size - goalX) ** 2 + ((py - y) / size - goalY) ** 2;
    }, 0);
    if (length < shortest - 1e-9) [best, shortest] = [way, length];
  }
  return best;
}

/** Both lines cut into as many curves, so that the corners of each are ends of curves in both. */
function cutAlike(from: Way, to: Way): [Cubic[], Cubic[]] {
  const SAME_WITHIN = 1e-3;
  const LEAST_STEP = 1e-9;
  const places: [number[], number[]] = [[], []];
  const [a, b] = [from.ends.slice(0, -1), to.ends.slice(0, -1)];
  const add = (inFrom: number, inTo: number) => {
    places[0].push(Math.max(inFrom, (places[0].at(-1) ?? 0) + LEAST_STEP));
    places[1].push(Math.max(inTo, (places[1].at(-1) ?? 0) + LEAST_STEP));
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    const [x, y] = [a[i] ?? 2, b[j] ?? 2];
    if (Math.abs(x - y) < SAME_WITHIN) {
      add(x, y);
      i++;
      j++;
    } else if (x < y) {
      add(x, x);
      i++;
    } else {
      add(y, y);
      j++;
    }
  }
  return [cutAt(from, [...places[0], 1]), cutAt(to, [...places[1], 1])];
}

type Pair = { readonly curves: readonly [Cubic[], Cubic[]]; readonly closed: boolean };

function pairOf(from: Way, to: Way, filled: boolean): Pair {
  let [a, b] = [from, to];
  if (a.closed !== b.closed) {
    if (filled) [a, b] = [asOpen(a), asOpen(b)];
    else [a, b] = [a.closed ? a : thereAndBack(a), b.closed ? b : thereAndBack(b)];
  }
  return { curves: cutAlike(a, turnedTowards(a, b)), closed: a.closed };
}

const asOpen = (way: Way): Way => ({ ...way, closed: false });

/** The line, which has no other to go to, and the one point in its middle that it shrinks to. */
function toItsMiddle(way: Way): [Cubic[], Cubic[]] {
  const { x, y } = boxOf(pointsOn(way));
  return [[...way.curves], way.curves.map(() => [x, y, x, y, x, y, x, y])];
}

/** The lines of both that go together: the closest ones in place and size first. */
function matched(from: readonly Way[], to: readonly Way[]): [number, number][] {
  const [whole, wholeTo] = [from, to].map((ways) => boxOf(ways.flatMap(pointsOn))) as [Box, Box];
  const inWhole = (ways: readonly Way[], { x, y, size }: Box) =>
    ways.map((way) => {
      const box = boxOf(pointsOn(way));
      return { x: (box.x - x) / size, y: (box.y - y) / size, size: box.size / size };
    });
  const [a, b] = [inWhole(from, whole), inWhole(to, wholeTo)];
  const distances = a.flatMap((one, i) =>
    b.map((other, j) => ({
      i,
      j,
      far:
        Math.hypot(one.x - other.x, one.y - other.y) +
        Math.abs(one.size - other.size) +
        (from[i]?.closed === to[j]?.closed ? 0 : 1),
    })),
  );
  distances.sort((one, other) => one.far - other.far);
  const taken = [new Set<number>(), new Set<number>()] as const;
  return distances.flatMap(({ i, j }): [number, number][] => {
    if (taken[0].has(i) || taken[1].has(j)) return [];
    taken[0].add(i);
    taken[1].add(j);
    return [[i, j]];
  });
}

/** Which way around the largest closed line goes: 1, -1, or 0 without one. */
function directionOf(ways: readonly Way[]): number {
  const areas = ways.filter(({ closed }) => closed).map((way) => areaOf(pointsOn(way)));
  return Math.sign(
    areas.reduce((most, area) => (Math.abs(area) > Math.abs(most) ? area : most), 0),
  );
}

/** `undefined` when one of the two has no line. With `filled`, a line that is not closed has an area too. */
export function morphBetween(from: string, to: string, filled: boolean): Morph | undefined {
  const [a, b] = [linesOf(from).map(wayOf), linesOf(to).map(wayOf)];
  if (!a.length || !b.length) return undefined;
  // All of them or none: a hole is one only while it goes the other way around
  const targets = directionOf(a) * directionOf(b) < 0 ? b.map(reversed) : b;
  const pairs = matched(a, targets);
  const partnerOf = new Map(pairs);
  const taken = new Set(pairs.map(([, j]) => j));
  const all = [
    ...a.map((way, i): Pair => {
      const partner = targets[partnerOf.get(i) ?? -1];
      if (partner) return pairOf(way, partner, filled);
      return { curves: toItsMiddle(way), closed: way.closed };
    }),
    ...targets.flatMap((way, j): Pair[] => {
      if (taken.has(j)) return [];
      const [curves, middle] = toItsMiddle(way);
      return [{ curves: [middle, curves], closed: way.closed }];
    }),
  ];
  const numbersOf = (side: 0 | 1) =>
    all.flatMap(({ curves }) =>
      curves[side].flatMap((curve, i) => (i ? curve.slice(2) : [...curve])),
    );
  return {
    from: numbersOf(0),
    to: numbersOf(1),
    lines: all.map(({ curves, closed }) => ({ curves: curves[0].length, closed })),
  };
}

/** The path data of the numbers of a form. */
export function formToPathData(numbers: readonly number[], lines: Morph["lines"]): string {
  let at = 0;
  const next = (count: number) => {
    at += count;
    return numbers
      .slice(at - count, at)
      .map(n)
      .join(" ");
  };
  return lines
    .map(
      ({ curves, closed }) =>
        `M${next(2)}${Array.from({ length: curves }, () => `C${next(6)}`).join("")}${closed ? "Z" : ""}`,
    )
    .join("");
}

const morphs = new WeakMap<Shape, Morph | undefined>();
const looks = new WeakMap<Shape, Looks | undefined>();

/** How the shape turns into the path data of its motion; `undefined` for a shape that does not. */
export function morphOf(shape: Shape): Morph | undefined {
  if (shape.type !== "path" || shape.motion?.type !== "morph") return undefined;
  const { d, style: other } = shape.motion as MorphInPlace;
  if (d === undefined) return undefined;
  if (!morphs.has(shape)) {
    const filled = (shape.style.fillStyle ?? other?.fillStyle) !== undefined;
    morphs.set(shape, morphBetween(shape.d, d, filled));
  }
  return morphs.get(shape);
}

/** The shape when it has come this far (0 to 1) to the form of its motion. */
export function morphedShape(shape: Shape, share: number): Shape {
  const morph = share ? morphOf(shape) : undefined;
  if (!morph || shape.type !== "path" || shape.motion?.type !== "morph") return shape;
  const { from, to, lines } = morph;
  const now = from.map((number, i) => number + ((to[i] as number) - number) * share);
  const d = (share === 1 && shape.motion.d) || formToPathData(now, lines);
  if (!looks.has(shape)) looks.set(shape, looksOf(shape));
  const look = looks.get(shape);
  return {
    ...(shape as PathShape),
    d,
    ...(look && { style: styleBetween(shape.style, look, share) }),
  };
}

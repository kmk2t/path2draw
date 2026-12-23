import { fitCubics, relativePathData, type Writable } from "../core/bezier.ts";
import type { Point } from "../core/stroke.ts";
import type { Areas } from "./areas.ts";
import { direction, isStraight, LONGEST_PATH, meetingPoint, withoutPixelSteps } from "./curves.ts";
import type { Pause } from "./ink.ts";

const DEPTH_OF_ONE_PIXEL = 3;
const DEPTH_ACROSS_CORNER = 4;
const REACH = 8;
const CUT_OFF = 3;
const STEPS_AT_ONCE = 1024;
const MOST_ENDS = 6;
export const WIDEST_LINE = 1 / 25;

export interface Stroke {
  readonly start: Point;
  readonly d: string;
  readonly length: number;
  readonly lineWidth: number;
}

interface End {
  node: number;
  readonly points: readonly number[];
  other: End;
  goesOn?: End;
}

const clockwiseFromTop = (width: number) => [
  -width,
  1 - width,
  1,
  1 + width,
  width,
  width - 1,
  -1,
  -width - 1,
];

function withMarginOfOnePixel(label: Int32Array, width: number, height: number) {
  const areaAt = new Int32Array((width + 2) * (height + 2));
  const inked: number[] = [];
  for (let y = 0; y < height; y++) {
    const margin = 2 * y + width + 3;
    for (let at = y * width; at < (y + 1) * width; at++) {
      if (!label[at]) continue;
      areaAt[at + margin] = label[at] as number;
      inked.push(at + margin);
    }
  }
  return { areaAt, inked };
}

function depthsInThirdsOfPixel(
  inked: readonly number[],
  pixels: number,
  width: number,
): Uint16Array {
  const depth = new Uint16Array(pixels);
  const nearer = (at: number, way: 1 | -1) =>
    Math.min(
      (depth[at - way] as number) + DEPTH_OF_ONE_PIXEL,
      (depth[at - way * width] as number) + DEPTH_OF_ONE_PIXEL,
      (depth[at - way * (width + 1)] as number) + DEPTH_ACROSS_CORNER,
      (depth[at - way * (width - 1)] as number) + DEPTH_ACROSS_CORNER,
    );
  for (const at of inked) depth[at] = nearer(at, 1);
  for (let i = inked.length - 1; i >= 0; i--) {
    const at = inked[i] as number;
    depth[at] = Math.min(depth[at] as number, nearer(at, -1));
  }
  return depth;
}

const median = (values: ArrayLike<number>): number =>
  Uint16Array.from(values).sort()[values.length >> 1] ?? 0;

function areasTooThickForLines(
  areaAt: Int32Array,
  inked: readonly number[],
  pixels: readonly number[],
  depth: Uint16Array,
  width: number,
): Set<number> {
  const TIMES_THE_USUAL = 3;
  const LEAST_LENGTH_TO_WIDTH = 2;
  const LEAST_OF_WIDE_ONES = 8;
  const long = Math.max(width, areaAt.length / width);
  const WIDE = long / 100;
  const WIDEST = long * WIDEST_LINE;
  const deepest = new Uint16Array(pixels.length);
  const middles: number[] = [];
  for (const at of inked) {
    const area = areaAt[at] as number;
    const own = depth[at] as number;
    if (own > (deepest[area] as number)) deepest[area] = own;
    if (
      own >= (depth[at - 1] as number) &&
      own >= (depth[at + 1] as number) &&
      own >= (depth[at - width] as number) &&
      own >= (depth[at + width] as number)
    ) {
      middles.push(own);
    }
  }
  const usual = median(middles);
  const thick = new Set<number>();
  pixels.forEach((count, area) => {
    if (!area) return;
    const across = (2 * (deepest[area] as number)) / DEPTH_OF_ONE_PIXEL - 1;
    const least = across > WIDE ? LEAST_OF_WIDE_ONES : LEAST_LENGTH_TO_WIDTH;
    if (
      across > WIDEST ||
      (deepest[area] as number) > usual * TIMES_THE_USUAL ||
      count < across * across * least
    ) {
      thick.add(area);
    }
  });
  return thick;
}

async function thinnedByZhangSuen(
  mask: Uint8Array,
  inked: readonly number[],
  width: number,
  pause: Pause,
): Promise<number[]> {
  const PIXELS_AT_ONCE = 8192;
  const around = clockwiseFromTop(width);
  let left = inked.filter((at) => mask[at]);
  for (let removed = 1; removed; ) {
    removed = 0;
    for (const isSecondHalf of [false, true]) {
      const gone: number[] = [];
      for (let i = 0; i < left.length; i++) {
        if (i % PIXELS_AT_ONCE === 0) await pause();
        const at = left[i] as number;
        let count = 0;
        let starts = 0;
        let before = mask[at + (around[7] as number)] as number;
        for (let k = 0; k < 8; k++) {
          const own = mask[at + (around[k] as number)] as number;
          count += own;
          if (own && !before) starts++;
          before = own;
        }
        if (count < 2 || count > 6 || starts !== 1) continue;
        const [top, right, bottom, leftOne] = [
          mask[at - width],
          mask[at + 1],
          mask[at + width],
          mask[at - 1],
        ];
        const stays = isSecondHalf
          ? top && leftOne && (right || bottom)
          : right && bottom && (top || leftOne);
        if (!stays) gone.push(at);
      }
      for (const at of gone) mask[at] = 0;
      removed += gone.length;
      if (gone.length) left = left.filter((at) => mask[at]);
    }
  }
  return left.filter((at) => {
    const on = (k: number) => mask[at + (around[k % 8] as number)] as number;
    const count = around.reduce((sum, _, k) => sum + on(k), 0);
    const isStep = count <= 3 && [0, 2, 4, 6].some((k) => on(k) && on(k + 2) && !on(k + 5));
    if (isStep) mask[at] = 0;
    return !isStep;
  });
}

function branch(points: readonly number[], from: number, to: number): End {
  const start = { node: from, points } as End;
  start.other = { node: to, points: [...points].reverse(), other: start };
  return start;
}

async function branchesOf(
  mask: Uint8Array,
  line: readonly number[],
  width: number,
  pause: Pause,
): Promise<End[]> {
  const steps = clockwiseFromTop(width);
  const around = (at: number) => steps.map((step) => at + step).filter((next) => mask[next]);
  const nodeAt = new Map<number, number>();
  let nodes = 0;
  for (const [i, at] of line.entries()) {
    if (i % STEPS_AT_ONCE === 0) await pause();
    const count = around(at).length;
    if (count === 2 || nodeAt.has(at)) continue;
    nodeAt.set(at, nodes);
    const crossing = count > 2 ? [at] : [];
    for (const own of crossing) {
      for (const next of around(own)) {
        if (nodeAt.has(next) || around(next).length < 3) continue;
        nodeAt.set(next, nodes);
        crossing.push(next);
      }
    }
    nodes++;
  }

  const seen = new Set<number>();
  const follow = (start: number, first: number) => {
    const points = [start, first];
    for (let at = first; ; ) {
      seen.add(at);
      const nexts = around(at).filter((next) => next !== points.at(-2));
      const end = nexts.find((next) => nodeAt.has(next));
      if (end !== undefined) return [...points, end];
      const next = nexts.find((other) => !seen.has(other));
      if (next === undefined) return points;
      points.push(next);
      at = next;
    }
  };
  const branches: End[] = [];
  let step = 0;
  for (const [at, node] of nodeAt) {
    if (step++ % STEPS_AT_ONCE === 0) await pause();
    for (const next of around(at)) {
      const other = nodeAt.get(next);
      if (other !== undefined) {
        if (other !== node && at < next) branches.push(branch([at, next], node, other));
      } else if (!seen.has(next)) {
        const points = follow(at, next);
        branches.push(branch(points, node, nodeAt.get(points.at(-1) as number) ?? nodes++));
      }
    }
  }
  for (const at of line) {
    if (seen.has(at) || nodeAt.has(at)) continue;
    seen.add(at);
    const [next] = around(at);
    if (next === undefined) continue;
    const ring = branch([...follow(at, next), at], nodes, nodes++);
    branches.push(ring);
  }
  return branches;
}

function endsByNode(branches: readonly End[]): Map<number, End[]> {
  const meeting = new Map<number, End[]>();
  for (const end of branches.flatMap((start) => [start, start.other])) {
    const ends = meeting.get(end.node);
    if (ends) ends.push(end);
    else meeting.set(end.node, [end]);
  }
  return meeting;
}

const thicknessAt = ({ points, other }: End, depth: Uint16Array): number =>
  Math.max(depth[points[0] as number] as number, depth[other.points[0] as number] as number) /
  DEPTH_OF_ONE_PIXEL;

function withoutSpurs(branches: readonly End[], depth: Uint16Array): readonly End[] {
  const ROUNDS = 2;
  let kept = branches;
  for (let round = 0; round < ROUNDS; round++) {
    const meeting = endsByNode(kept);
    const isLoose = (end: End) => meeting.get(end.node)?.length === 1;
    kept = kept.filter(
      (start) =>
        isLoose(start) === isLoose(start.other) ||
        start.points.length > thicknessAt(start, depth) * 1.6 + 2,
    );
  }
  return kept;
}

function withBridgesAsCrossings(branches: readonly End[], depth: Uint16Array): readonly End[] {
  const ends = new Map([...endsByNode(branches)].map(([node, { length }]) => [node, length]));
  const joinedTo = new Map<number, number>();
  const nodeOf = (node: number): number => {
    let own = node;
    for (let next = joinedTo.get(own); next !== undefined; next = joinedTo.get(own)) own = next;
    return own;
  };
  const kept = branches.filter((start) => {
    const [here, there] = [nodeOf(start.node), nodeOf(start.other.node)];
    const [endsHere = 0, endsThere = 0] = [ends.get(here), ends.get(there)];
    const together = endsHere + endsThere - 2;
    if (here === there || endsHere < 3 || endsThere < 3 || together > MOST_ENDS) return true;
    if (start.points.length > thicknessAt(start, depth) * 2 + 1) return true;
    joinedTo.set(there, here);
    ends.set(here, together);
    return false;
  });
  for (const start of kept) {
    start.node = nodeOf(start.node);
    start.other.node = nodeOf(start.other.node);
  }
  return kept;
}

const placeOf = (at: number, width: number): Point => ({
  x: (at % width) - 0.5,
  y: Math.floor(at / width) - 0.5,
});

async function linkStraightOn(
  branches: readonly End[],
  width: number,
  pause: Pause,
): Promise<void> {
  const COS_AT_CROSSING = 0.6;
  const COS_WHERE_TWO_MEET = -0.2;
  const NEAR = 2;
  const leaving = ({ points }: End) =>
    direction(
      placeOf(points[Math.min(NEAR, points.length - 1)] as number, width),
      placeOf(points[Math.min(NEAR + REACH, points.length - 1)] as number, width),
    );
  let node = 0;
  for (const ends of endsByNode(branches).values()) {
    if (node++ % STEPS_AT_ONCE === 0) await pause();
    if (ends.length > MOST_ENDS * 2) continue;
    const ways = ends.map((end) => ({ end, way: leaving(end) }));
    const pairs = ways.flatMap((a, i) =>
      ways
        .slice(i + 1)
        .map((b) => ({ a: a.end, b: b.end, cos: -(a.way.x * b.way.x + a.way.y * b.way.y) })),
    );
    pairs.sort((p, q) => q.cos - p.cos);
    for (const { a, b, cos } of pairs) {
      if (cos < (ends.length === 2 ? COS_WHERE_TWO_MEET : COS_AT_CROSSING)) break;
      if (a.goesOn || b.goesOn) continue;
      a.goesOn = b;
      b.goesOn = a;
    }
  }
}

function joinedLines(branches: readonly End[]): number[][] {
  const used = new Set<End>();
  const walk = (start: End) => {
    const line: number[] = [];
    for (let end: End | undefined = start; end && !used.has(end); end = end.other.goesOn) {
      used.add(end).add(end.other);
      for (const at of end.points) if (at !== line.at(-1)) line.push(at);
    }
    return line;
  };
  const lines: number[][] = [];
  for (const start of branches) {
    const open = [start, start.other].find((end) => !end.goesOn);
    if (open && !used.has(open)) lines.push(walk(open));
  }
  for (const start of branches) {
    if (used.has(start)) continue;
    const line = walk(start);
    if (line[0] !== line.at(-1)) line.push(line[0] as number);
    lines.push(line);
  }
  return lines;
}

function cornersOf(points: readonly Point[], isClosed: boolean): number[] {
  const CORNER_COS = Math.cos((50 * Math.PI) / 180);
  const n = points.length;
  if (isClosed && n < 4 * REACH) return [];
  const at = (i: number) => points[isClosed ? (i + n) % n : i];
  const cos = points.map((point, i) => {
    const [before, after] = [at(i - REACH), at(i + REACH)];
    if (!before || !after) return 1;
    const [from, to] = [direction(before, point), direction(point, after)];
    return from.x * to.x + from.y * to.y;
  });
  return cos.flatMap((own, i) => {
    if (own > CORNER_COS) return [];
    for (let k = 1; k <= REACH; k++) {
      const [before, after] = isClosed
        ? [cos[(i - k + n) % n], cos[(i + k) % n]]
        : [cos[i - k], cos[i + k]];
      if ((before ?? 1) <= own || (after ?? 1) < own) return [];
    }
    return [i];
  });
}

function cornerBeforeThinning(points: readonly Point[], i: number, isClosed: boolean): Point {
  const FARTHEST = 4;
  const last = points.length - 1;
  const at = (k: number) => points[isClosed ? (i + k + last) % last : i + k] as Point;
  const own = at(0);
  const tip = meetingPoint(at(-REACH), at(-CUT_OFF), at(CUT_OFF), at(REACH));
  return Math.hypot(tip.x - own.x, tip.y - own.y) <= FARTHEST ? tip : own;
}

const smoothed = (points: readonly Point[]): readonly Point[] =>
  withoutPixelSteps(withoutPixelSteps(withoutPixelSteps(points)));

function pathOfLine(
  line: readonly number[],
  width: number,
  tolerance: number,
  scale: number,
): string {
  const NEAR = 4;
  const isClosed = line.length > NEAR && line[0] === line.at(-1);
  const places = line.map((at) => placeOf(at, width));
  let points = places;
  let corners: number[] = [];
  if (isClosed) {
    const ring = places.slice(1);
    corners = cornersOf(ring, true);
    const first = corners[0] ?? 0;
    points = [...ring.slice(first), ...ring.slice(0, first + 1)];
    corners = corners.slice(1).map((i) => i - first);
  } else {
    corners = cornersOf(places, false);
  }
  const isRound = isClosed && !corners.length;
  const last = points.length - 1;
  const breaks = [0, ...corners, last];
  const isCorner = (i: number) => (i && i < last) || (isClosed && !isRound);
  const placeAt = (i: number) =>
    isCorner(i) ? cornerBeforeThinning(points, i, isClosed) : (points[i] as Point);
  const start = placeAt(0);
  const through = direction(points.at(-1 - NEAR) ?? start, points[NEAR] ?? start);
  const commands: Writable[] = [["M", start.x * scale, start.y * scale]];
  for (let k = 1; k < breaks.length; k++) {
    const [from, to] = [breaks[k - 1] as number, breaks[k] as number];
    const end = placeAt(to);
    const run = [
      placeAt(from),
      ...points.slice(from + (isCorner(from) ? CUT_OFF : 1), to - (isCorner(to) ? CUT_OFF - 1 : 0)),
      end,
    ];
    if (!isRound && isStraight(run, tolerance)) {
      commands.push(["L", end.x * scale, end.y * scale]);
      continue;
    }
    const smooth = smoothed(run);
    const near = Math.min(NEAR, smooth.length - 1);
    const leaving = isRound ? through : direction(smooth[0] as Point, smooth[near] as Point);
    const arriving = isRound
      ? { x: -through.x, y: -through.y }
      : direction(end, smooth.at(-1 - near) as Point);
    for (const [, , ...at] of fitCubics(smooth, leaving, arriving, tolerance, 3)) {
      commands.push(["C", ...at.map((v) => v * scale)] as unknown as Writable);
    }
  }
  if (isClosed) commands.push(["Z"]);
  return relativePathData(commands);
}

function pathsOfLine(
  line: readonly number[],
  width: number,
  tolerance: number,
  scale: number,
): string[] {
  const d = pathOfLine(line, width, tolerance, scale);
  if (d.length <= LONGEST_PATH) return [d];
  const middle = line.length >> 1;
  return [line.slice(0, middle + 1), line.slice(middle)].flatMap((half) =>
    pathsOfLine(half, width, tolerance, scale),
  );
}

export async function findLines(
  { label, pixels }: Areas,
  imageWidth: number,
  imageHeight: number,
  tolerance: number,
  scale: number,
  pause: Pause,
): Promise<{ strokes: Stroke[]; thick: Set<number> }> {
  const HALF_PIXELS_AT_EDGES = 0.7;
  const width = imageWidth + 2;
  const { areaAt, inked } = withMarginOfOnePixel(label, imageWidth, imageHeight);
  await pause();
  const depth = depthsInThirdsOfPixel(inked, areaAt.length, width);
  await pause();
  const thick = areasTooThickForLines(areaAt, inked, pixels, depth, width);
  const mask = new Uint8Array(areaAt.length);
  for (const at of inked) if (!thick.has(areaAt[at] as number)) mask[at] = 1;
  await pause();
  const middle = await thinnedByZhangSuen(mask, inked, width, pause);
  const found = await branchesOf(mask, middle, width, pause);
  await pause();
  const branches = withBridgesAsCrossings(withoutSpurs(found, depth), depth);
  await pause();
  await linkStraightOn(branches, width, pause);
  const strokes: Stroke[] = [];
  const drawn = new Set(thick);
  for (const line of joinedLines(branches)) {
    await pause();
    drawn.add(areaAt[line[0] as number] as number);
    const across = (2 * median(line.map((at) => depth[at] as number))) / DEPTH_OF_ONE_PIXEL;
    const lineWidth = Math.round(Math.max(1, across - HALF_PIXELS_AT_EDGES) * scale * 10) / 10;
    const start = placeOf(line[0] as number, width);
    for (const d of pathsOfLine(line, width, tolerance, scale)) {
      strokes.push({ start, d, length: line.length, lineWidth });
    }
  }
  for (let area = 1; area < pixels.length; area++) if (!drawn.has(area)) thick.add(area);
  return { strokes, thick };
}

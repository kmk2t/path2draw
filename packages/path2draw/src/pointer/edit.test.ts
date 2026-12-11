import { describe, expect, it } from "vitest";
import { indicesOfHandlePoints } from "./edit.ts";

interface Point {
  x: number;
  y: number;
}

const LINE_WIDTH = 4;
const MAX_DRIFT = Math.max(LINE_WIDTH, 2);
const HAND_SHAKE = 0.35;
const POINTS_AT_ONE_SPEED = 7;
const PEN_TOOL_MIN_DISTANCE = 0.75;

function seededRandom(seed: number) {
  let state = seed;
  const uniform = (): number => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const gauss = (): number =>
    Math.sqrt(-2 * Math.log(uniform() + 1e-12)) * Math.cos(2 * Math.PI * uniform());
  return { uniform, gauss };
}

function smoothCurve(through: Point[], samples: number): Point[] {
  const out: Point[] = [];
  const at = (i: number) => through[Math.max(0, Math.min(through.length - 1, i))] as Point;
  for (let i = 0; i < through.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < samples; s++) {
      const t = s / samples;
      const blend = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push({ x: blend(p0.x, p1.x, p2.x, p3.x), y: blend(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(through.at(-1) as Point);
  return out;
}

function straightLines(through: Point[], samples: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < through.length - 1; i++) {
    const a = through[i] as Point;
    const b = through[i + 1] as Point;
    for (let s = 0; s < samples; s++) {
      out.push({ x: a.x + ((b.x - a.x) * s) / samples, y: a.y + ((b.y - a.y) * s) / samples });
    }
  }
  out.push(through.at(-1) as Point);
  return out;
}

function drawnByHand(curve: Point[], seed: number): number[] {
  const { uniform, gauss } = seededRandom(seed);
  const stepBetweenPoints = (): number => 1 + uniform() * 5;
  const lengthTo = [0];
  for (let k = 1; k < curve.length; k++) {
    const a = curve[k - 1] as Point;
    const b = curve[k] as Point;
    lengthTo.push((lengthTo[k - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengthTo.at(-1) as number;
  const out: number[] = [];
  let last: Point | null = null;
  let i = 0;
  let steps = 0;
  let step = stepBetweenPoints();
  for (let target = 0; target <= total; target += step) {
    while (i < lengthTo.length - 2 && (lengthTo[i + 1] as number) < target) i++;
    const a = curve[i] as Point;
    const b = curve[i + 1] as Point;
    const span = (lengthTo[i + 1] as number) - (lengthTo[i] as number) || 1;
    const u = (target - (lengthTo[i] as number)) / span;
    const p = {
      x: a.x + (b.x - a.x) * u + gauss() * HAND_SHAKE,
      y: a.y + (b.y - a.y) * u + gauss() * HAND_SHAKE,
    };
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= PEN_TOOL_MIN_DISTANCE) {
      out.push(+p.x.toFixed(2), +p.y.toFixed(2));
      last = p;
    }
    steps += 1;
    if (steps % POINTS_AT_ONE_SPEED === 0) step = stepBetweenPoints();
  }
  const end = curve.at(-1) as Point;
  out.push(+end.x.toFixed(2), +end.y.toFixed(2));
  return out;
}

const starCorners: Point[] = Array.from({ length: 6 }, (_, k) => {
  const angle = -Math.PI / 2 + ((k * 2) % 5) * ((Math.PI * 2) / 5);
  return { x: 150 + 80 * Math.cos(angle), y: 130 + 80 * Math.sin(angle) };
});

const HANDWRITING: Record<string, number[]> = {
  wave: drawnByHand(
    smoothCurve(
      [
        [40, 120],
        [70, 40],
        [100, 120],
        [130, 60],
        [150, 130],
        [185, 50],
        [210, 125],
        [250, 70],
        [280, 125],
      ].map(([x, y]) => ({ x, y }) as Point),
      40,
    ),
    101,
  ),
  circle: drawnByHand(
    smoothCurve(
      Array.from({ length: 13 }, (_, k) => ({
        x: 150 + 70 * Math.cos((k / 12) * Math.PI * 2),
        y: 130 + 70 * Math.sin((k / 12) * Math.PI * 2),
      })),
      40,
    ),
    202,
  ),
  star: drawnByHand(straightLines(starCorners, 60), 303),
  zigzag: drawnByHand(
    straightLines(
      [20, 60, 100, 140, 180, 220, 260].map((x, k) => ({ x, y: k % 2 ? 60 : 160 })),
      60,
    ),
    404,
  ),
};

/** The line through the points: straight from each point to the next. */
function lineThrough(points: number[]): Point[] {
  return Array.from({ length: points.length / 2 }, (_, i) => ({
    x: points[i * 2] as number,
    y: points[i * 2 + 1] as number,
  }));
}

function distanceToLine(p: Point, line: Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const squared = dx * dx + dy * dy;
    const u =
      squared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / squared));
    best = Math.min(best, Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy)));
  }
  return best;
}

function drift(a: Point[], b: Point[]): number {
  const oneWay = (from: Point[], to: Point[]) =>
    Math.max(...from.map((p) => distanceToLine(p, to)));
  return Math.max(oneWay(a, b), oneWay(b, a));
}

const all = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

const keptPoints = (points: number[]): number[] =>
  indicesOfHandlePoints(points, LINE_WIDTH).flatMap((i) => points.slice(i * 2, i * 2 + 2));

describe("thinning a long pen stroke to its handles", () => {
  for (const [name, points] of Object.entries(HANDWRITING)) {
    it(`${name}: 40 points or fewer are kept, and the line through them stays within the line width of the original`, () => {
      expect(points.length / 2).toBeGreaterThan(100);
      const kept = keptPoints(points);
      expect(kept.length / 2).toBeLessThanOrEqual(40);
      expect(kept.slice(0, 2)).toEqual(points.slice(0, 2));
      expect(kept.slice(-2)).toEqual(points.slice(-2));
      expect(drift(lineThrough(points), lineThrough(kept))).toBeLessThan(MAX_DRIFT);
    });
  }

  it("star: each of its five corners is still a point", () => {
    const kept = keptPoints(HANDWRITING.star as number[]);
    const fromTheHandShake = 3;
    for (const corner of starCorners.slice(0, 5)) {
      const nearest = Math.min(
        ...Array.from({ length: kept.length / 2 }, (_, i) =>
          Math.hypot((kept[i * 2] as number) - corner.x, (kept[i * 2 + 1] as number) - corner.y),
        ),
      );
      expect(nearest).toBeLessThan(fromTheHandShake);
    }
  });

  it("a short stroke as the pen made it is thinned too, to less than half of its points", () => {
    const points = (HANDWRITING.wave as number[]).slice(0, 100);
    const kept = keptPoints(points);
    expect(kept.length).toBeLessThanOrEqual(points.length / 2);
    expect(drift(lineThrough(points), lineThrough(kept))).toBeLessThan(MAX_DRIFT);
  });

  it("a stroke whose points all shape it keeps them all", () => {
    const zigzag = Array.from({ length: 12 }, (_, i) => [100 + i * 50, i % 2 ? 200 : 300]).flat();
    expect(indicesOfHandlePoints(zigzag, LINE_WIDTH)).toEqual(all(12));
  });

  it("zero, one or two points are all kept", () => {
    expect(indicesOfHandlePoints([], LINE_WIDTH)).toEqual([]);
    expect(indicesOfHandlePoints([5, 5], LINE_WIDTH)).toEqual([0]);
    expect(indicesOfHandlePoints([5, 5, 5, 5], LINE_WIDTH)).toEqual([0, 1]);
  });

  for (const [name, points] of Object.entries(HANDWRITING)) {
    it(`${name}: the kept points are all kept the next time, also after one of them is moved`, () => {
      const kept = keptPoints(points);
      const count = kept.length / 2;
      expect(indicesOfHandlePoints(kept, LINE_WIDTH)).toEqual(all(count));
      const middle = Math.floor(count / 2) * 2;
      const moved = [...kept];
      moved[middle] = (kept[middle] as number) + 15;
      moved[middle + 1] = (kept[middle + 1] as number) - 10;
      expect(indicesOfHandlePoints(moved, LINE_WIDTH)).toEqual(all(count));
    });
  }

  it("a stroke that goes out and comes back the same way keeps its far end", () => {
    for (const steps of [20, 60]) {
      const out = Array.from({ length: steps + 1 }, (_, i) => [100 + i * 5, 100]);
      const back = Array.from({ length: steps }, (_, i) => [100 + (steps - 1 - i) * 5, 100.4]);
      const points = [...out, ...back].flat();
      expect(indicesOfHandlePoints(points, LINE_WIDTH)).toEqual([0, steps, steps * 2]);
    }
  });

  it("a wider line is thinned more coarsely: half its width", () => {
    const points = HANDWRITING.wave as number[];
    expect(indicesOfHandlePoints(points, 20).length).toBeLessThan(
      indicesOfHandlePoints(points, 4).length,
    );
  });

  it("a very long stroke still ends with 40 points or fewer", () => {
    const points: number[] = [];
    for (let i = 0; i < 3000; i++) {
      points.push(400 + (i / 8) * Math.cos(i / 20), 300 + (i / 8) * Math.sin(i / 20));
    }
    const kept = indicesOfHandlePoints(points, LINE_WIDTH);
    expect(kept.length).toBeLessThanOrEqual(40);
    expect(kept.length).toBeGreaterThan(10);
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(2999);
  });

  it("the kept points are the same on every call", () => {
    const points = HANDWRITING.zigzag as number[];
    expect(indicesOfHandlePoints(points, LINE_WIDTH)).toEqual(
      indicesOfHandlePoints(points, LINE_WIDTH),
    );
  });
});

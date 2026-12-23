import { describe, expect, it } from "vitest";
import { handDrawn } from "../../testing/fixtures/hand-drawn.ts";
import traced from "../../testing/fixtures/hand-drawn-traced.json" with { type: "json" };
import { type AbsoluteCommand, readD } from "../../testing/path-d.ts";
import {
  type Cubic,
  fitCubics,
  fittedPathData,
  joinCubics,
  nearestT,
  pointAt,
  quadToCubic,
  relativePathData,
  split,
  type Writable,
} from "./bezier.ts";

type Point = Parameters<typeof fitCubics>[0][number];

const round = (n: number): number => +n.toFixed(2);

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POINTS = 64;
const ANY_CUBIC: Cubic = [10, 20, 80, -40, 120, 150, 200, 60];

function worstGap(a: (t: number) => [number, number], b: (t: number) => [number, number]): number {
  let worst = 0;
  for (let i = 0; i <= POINTS; i++) {
    const [ax, ay] = a(i / POINTS);
    const [bx, by] = b(i / POINTS);
    worst = Math.max(worst, Math.hypot(ax - bx, ay - by));
  }
  return worst;
}

describe("pointAt", () => {
  it("is the start at 0, the end at 1, and the middle of a straight cubic at 0.5", () => {
    expect(pointAt(ANY_CUBIC, 0)).toEqual([10, 20]);
    expect(pointAt(ANY_CUBIC, 1)).toEqual([200, 60]);
    expect(pointAt([0, 0, 10, 10, 20, 20, 30, 30], 0.5)).toEqual([15, 15]);
  });
});

describe("split", () => {
  it("draws the same curve before and after, within 1e-9", () => {
    const next = random(1);
    for (let n = 0; n < 50; n++) {
      const seg = Array.from({ length: 8 }, () => next() * 400 - 100) as unknown as Cubic;
      const t = 0.05 + next() * 0.9;
      const [left, right] = split(seg, t);
      expect(
        worstGap(
          (u) => pointAt(left, u),
          (u) => pointAt(seg, u * t),
        ),
      ).toBeLessThan(1e-9);
      expect(
        worstGap(
          (u) => pointAt(right, u),
          (u) => pointAt(seg, t + u * (1 - t)),
        ),
      ).toBeLessThan(1e-9);
      expect(left.slice(6)).toEqual(right.slice(0, 2));
    }
  });
});

describe("quadToCubic", () => {
  it("draws the same curve as the quadratic", () => {
    const [x0, y0, qx, qy, x, y] = [5, 5, 60, 140, 130, 20] as const;
    const cubic = quadToCubic(x0, y0, qx, qy, x, y);
    const quadraticAt = (t: number): [number, number] => {
      const u = 1 - t;
      return [u * u * x0 + 2 * u * t * qx + t * t * x, u * u * y0 + 2 * u * t * qy + t * t * y];
    };
    expect(worstGap((t) => pointAt(cubic, t), quadraticAt)).toBeLessThan(1e-9);
  });
});

describe("relativePathData", () => {
  it("writes M, then relative c, l and z, two decimals, no -0, no trailing zeros", () => {
    expect(
      relativePathData([["M", 10, 10], ["C", 20, 10, 30, 20, 30, 30], ["L", 10, 30], ["Z"]]),
    ).toBe("M10 10c10 0 20 10 20 20l-20 0z");
    expect(
      relativePathData([
        ["M", 0.004, -0.004],
        ["L", 0.004, 1.5],
      ]),
    ).toBe("M0 0l0 1.5");
  });

  it("reads back, over 100 pieces of random numbers, to the absolute positions rounded to two decimals", () => {
    const next = random(7);
    const at = (): number => next() * 800 + 0.001234;
    const commands: Writable[] = [["M", at(), at()]];
    for (let i = 0; i < 100; i++) {
      commands.push(["C", at(), at(), at(), at(), at(), at()]);
    }
    const d = relativePathData(commands);
    expect(d).toMatch(/^M[\d.]+ [\d.]+(c[-\d. ]+)+$/);
    const read = readD(d);
    expect(read).toHaveLength(commands.length);
    for (const [i, cmd] of commands.entries()) {
      const back = read[i] as readonly [string, ...number[]];
      expect(back[0]).toBe(cmd[0]);
      for (let k = 1; k < cmd.length; k++) {
        expect(back[k]).toBeCloseTo(round(cmd[k] as number), 9);
      }
    }
  });

  it("goes back to the start after z", () => {
    const d = relativePathData([["M", 5, 5], ["L", 15, 5], ["Z"], ["M", 50, 50], ["L", 60, 50]]);
    expect(d).toBe("M5 5l10 0zM50 50l10 0");
    expect(readD(d)).toEqual([["M", 5, 5], ["L", 15, 5], ["Z"], ["M", 50, 50], ["L", 60, 50]]);
  });
});

const PER_SEGMENT = 24;

function polyline(commands: readonly AbsoluteCommand[]): Point[] {
  const out: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  for (const [letter, ...n] of commands) {
    if (letter !== "M" && letter !== "L" && letter !== "C") continue;
    const end = { x: n.at(-2) as number, y: n.at(-1) as number };
    if (letter !== "C") {
      out.push(end);
    } else {
      const seg = [at.x, at.y, ...n];
      for (let k = 1; k <= PER_SEGMENT; k++) {
        const [x, y] = pointAt(seg, k / PER_SEGMENT);
        out.push({ x, y });
      }
    }
    at = end;
  }
  return out;
}

function distanceToLine(p: Point, line: readonly Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const u = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u));
  }
  return best;
}

function worstDistance(a: readonly Point[], b: readonly Point[]): number {
  return Math.max(...a.map((p) => distanceToLine(p, b)), ...b.map((p) => distanceToLine(p, a)));
}

const drawnLine = (name: string): Point[] => polyline(readD(traced[name as keyof typeof traced]));

describe("fitCubics", () => {
  it("fits one cubic to points on a cubic, keeping the ends and the end directions", () => {
    const seg: Cubic = [0, 0, 30, 20, 70, 20, 100, 0];
    const points = Array.from({ length: 21 }, (_, i) => {
      const [x, y] = pointAt(seg, i / 20);
      return { x, y };
    });
    const first = { x: 30 / Math.hypot(30, 20), y: 20 / Math.hypot(30, 20) };
    const last = { x: -30 / Math.hypot(30, 20), y: 20 / Math.hypot(30, 20) };
    const fitted = fitCubics(points, first, last, 0.5);
    expect(fitted).toHaveLength(1);
    expect(fitted[0]?.slice(0, 2)).toEqual([0, 0]);
    expect(fitted[0]?.slice(6)).toEqual([100, 0]);
  });

  it("cuts a run with a corner in two, each cut curve starting where the last one ended", () => {
    const points = [
      ...Array.from({ length: 11 }, (_, i) => ({ x: i * 10, y: 0 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 100, y: (i + 1) * 10 })),
    ];
    const fitted = fitCubics(points, { x: 1, y: 0 }, { x: 0, y: -1 }, 0.5);
    expect(fitted.length).toBeGreaterThan(1);
    for (let i = 1; i < fitted.length; i++) {
      expect((fitted[i] as Cubic).slice(0, 2)).toEqual((fitted[i - 1] as Cubic).slice(6));
    }
  });
});

describe("fitCubics on a short run", () => {
  it("keeps the handles no longer than the run, where the two end directions almost oppose", () => {
    const points = [
      { x: 166.64045647661155, y: 61.749416014473994 },
      { x: 166.77303871853582, y: 62.03820320238435 },
      { x: 167.0734341186424, y: 61.48792459938292 },
    ];
    const first = { x: 0.22909746027047073, y: -0.9734034896678869 };
    const last = { x: 0.15545379691931868, y: 0.9878431641831444 };
    const RUN_LENGTH = 0.95;
    for (const [x0, y0, x1, y1, x2, y2, x3, y3] of fitCubics(points, first, last, 0.2)) {
      expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThanOrEqual(RUN_LENGTH);
      expect(Math.hypot(x2 - x3, y2 - y3)).toBeLessThanOrEqual(RUN_LENGTH);
    }
  });
});

describe("fittedPathData", () => {
  it("writes a tap as a dot and two points as one line", () => {
    expect(fittedPathData([12.5, 8, 12.5, 8], 1)).toBe("M12.5 8l0.01 0");
    expect(fittedPathData([10, 10, 14.5, 7], 1)).toBe("M10 10l4.5 -3");
  });

  it.each(Object.entries(handDrawn))(
    "keeps a %s within 1 of the line that is drawn, in at most 40 curves",
    (name, points) => {
      const d = fittedPathData(points, 1);
      expect(d).toMatch(/^M-?[\d.]+ -?[\d.]+c/);
      const commands = readD(d);
      expect(commands.length - 1).toBeLessThanOrEqual(40);
      expect(worstDistance(polyline(commands), drawnLine(name))).toBeLessThanOrEqual(1);
    },
  );
});

describe("nearestT", () => {
  const curve: Cubic = [0, 0, 40, 120, 160, -80, 200, 40];

  it("gives back the t of a point that is on the curve", () => {
    for (const t of [0, 0.1, 0.37, 0.5, 0.82, 1]) {
      const [x, y] = pointAt(curve, t);
      expect(nearestT(curve, x, y)).toBeCloseTo(t, 4);
    }
  });

  it("finds the nearest point of a point off the curve, as well as a fine search does", () => {
    for (const [x, y] of [
      [50, 90],
      [150, 10],
      [-30, -30],
      [260, 60],
    ] as const) {
      const away = (t: number) => Math.hypot(pointAt(curve, t)[0] - x, pointAt(curve, t)[1] - y);
      const found = away(nearestT(curve, x, y));
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 10_000; i++) best = Math.min(best, away(i / 10_000));
      expect(found).toBeLessThanOrEqual(best + 1e-6);
    }
  });
});

describe("joinCubics", () => {
  it("gives back about the one cubic that two halves of it make", () => {
    const whole = [0, 0, 40, 90, 120, 100, 200, 20];
    const [left, right] = split(whole, 0.4);
    const [c1x, c1y, c2x, c2y, x, y] = joinCubics(left as number[], right as number[]);
    const joined = [0, 0, c1x, c1y, c2x, c2y, x, y] as number[];
    for (let i = 0; i <= 20; i++) {
      const [px, py] = pointAt(whole, i / 20);
      const [qx, qy] = pointAt(joined, nearestT(joined, px, py));
      expect(Math.hypot(px - (qx as number), py - (qy as number))).toBeLessThan(6);
    }
    expect([x, y]).toEqual([200, 20]);
  });

  it("keeps the direction of the outer control points, also when one has no length", () => {
    const [c1x, c1y, c2x, c2y] = joinCubics(
      [0, 0, 0, 0, 20, 10, 50, 0],
      [50, 0, 80, -10, 100, 30, 100, 0],
    ) as [number, number, number, number];
    expect(c1x).toBeGreaterThan(0);
    expect(c1y).toBeCloseTo(0, 5);
    expect(c2x).toBeCloseTo(100, 5);
    expect(c2y).toBeGreaterThan(0);
  });
});

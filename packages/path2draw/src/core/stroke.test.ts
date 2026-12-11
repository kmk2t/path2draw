import { describe, expect, it } from "vitest";
import { handDrawn } from "../../testing/fixtures/hand-drawn.ts";
import traced from "../../testing/fixtures/hand-drawn-traced.json" with { type: "json" };
import legacy from "../../testing/fixtures/legacy-bezier.json" with { type: "json" };
import { strokeToPathData, traceStroke } from "./stroke.ts";

// The fixture is a d made by applying the legacy svg-drawing's Convert.bezierCurveCommands (ratio 0.2 / 0.5) to the same lists of points.
// The same computation as the legacy one is `clamp: false` (by default, control points are restrained so the curve does not overshoot at corners and sudden changes in spacing).
describe("strokeToPathData (matches the legacy implementation. clamp: false)", () => {
  for (const c of legacy) {
    it(`${c.name}: ratio 0.2`, () => {
      expect(strokeToPathData({ points: c.points }, { clamp: false })).toBe(c.d);
    });
    it(`${c.name}: ratio 0.5`, () => {
      expect(strokeToPathData({ points: c.points }, { ratio: 0.5, clamp: false })).toBe(c.dRatio05);
    });
  }
});

/** Turns `d` (only M and C) into a list of cubic Béziers and returns the points traced finely along each segment. */
function sampleCurve(d: string): { x: number; y: number }[] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: { x: number; y: number }[] = [];
  let x0 = n[0] as number;
  let y0 = n[1] as number;
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20;
      const u = 1 - t;
      out.push({
        x: u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3,
        y: u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3,
      });
    }
    x0 = x3;
    y0 = y3;
  }
  return out;
}

/** The distance from a point to the polyline connecting a list of points. */
function distanceToPolyline(q: { x: number; y: number }, points: readonly number[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i] as number;
    const ay = points[i + 1] as number;
    const dx = (points[i + 2] as number) - ax;
    const dy = (points[i + 3] as number) - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(q.x - (ax + t * dx), q.y - (ay + t * dy)));
  }
  return best;
}

const maxDeviation = (points: readonly number[], d: string): number =>
  Math.max(...sampleCurve(d).map((q) => distanceToPolyline(q, points)));

describe("strokeToPathData (does not overshoot at corners)", () => {
  // peak, valley, peak (points are spaced 40 apart along straight sides, and the direction changes by 120° at the vertices)
  const zigzag = [
    0, 280, 20, 245.36, 40, 210.72, 60, 176.08, 80, 141.44, 100, 106.8, 120, 141.44, 140, 176.08,
    160, 210.72, 180, 245.36, 200, 280, 220, 245.36, 240, 210.72, 260, 176.08,
  ];

  it("the legacy computation bulges outside the polyline at a sharp corner (a bump)", () => {
    expect(
      maxDeviation(zigzag, strokeToPathData({ points: zigzag }, { clamp: false })),
    ).toBeGreaterThan(2);
  });

  it("by default, even at a sharp corner it does not leave the drawn polyline", () => {
    const d = strokeToPathData({ points: zigzag });
    expect(maxDeviation(zigzag, d)).toBeLessThan(0.05);
    // does not go above the vertex (100, 106.8) or below the valley (200, 280)
    const ys = sampleCurve(d).map((q) => q.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(106.8);
    expect(Math.max(...ys)).toBeLessThanOrEqual(280);
  });

  it("a right-angle corner does not leave it either", () => {
    const corner = [0, 0, 30, 0, 60, 0, 90, 0, 90, 30, 90, 60, 90, 90];
    expect(maxDeviation(corner, strokeToPathData({ points: corner }))).toBeLessThan(0.05);
  });

  it("does not overshoot even if the point spacing suddenly narrows (the end of a line drawn fast and stopped)", () => {
    const points = [0, 0, 100, 0, 102, 0, 104, 0];
    const xs = sampleCurve(strokeToPathData({ points })).map((q) => q.x);
    // x only advances: it does not go back or past the end point
    for (let i = 1; i < xs.length; i++)
      expect(xs[i] as number).toBeGreaterThanOrEqual((xs[i - 1] as number) - 1e-9);
    expect(Math.max(...xs)).toBeLessThanOrEqual(104);
    // the legacy computation goes back past the end point
    const legacyXs = sampleCurve(strokeToPathData({ points }, { clamp: false })).map((q) => q.x);
    expect(Math.max(...legacyXs)).toBeGreaterThan(104);
  });

  it("a gentle bend (up to 45°) keeps the same smoothness as the legacy one", () => {
    const gentle = [0, 0, 1, 1, 2, 1, 3, 0];
    expect(strokeToPathData({ points: gentle })).toBe(
      strokeToPathData({ points: gentle }, { clamp: false }),
    );
    const arc = [0, 0, 40, 5, 78, 20, 110, 44, 134, 76, 149, 114];
    expect(strokeToPathData({ points: arc })).toBe(
      strokeToPathData({ points: arc }, { clamp: false }),
    );
  });
});

describe("strokeToPathData (selectable smoothing)", () => {
  const points = [0, 0, 1, 1, 2, 1, 3, 0];
  it("'none' connects with straight lines (the same shape as the legacy snapshot)", () => {
    expect(strokeToPathData({ points }, { smoothing: "none" })).toBe("M 0 0 L 1 1 L 2 1 L 3 0");
  });
  it("an empty string if there are no points", () => {
    expect(strokeToPathData({ points: [] })).toBe("");
    expect(strokeToPathData({ points: [] }, { smoothing: "none" })).toBe("");
  });
  it("a function can be injected (the list of points is passed)", () => {
    const d = strokeToPathData(
      { points },
      { smoothing: (pts) => pts.map((p) => `${p.x},${p.y}`).join("|") },
    );
    expect(d).toBe("0,0|1,1|2,1|3,0");
  });
});

describe("traceStroke (has the same shape as strokeToPathData)", () => {
  function record(
    points: number[],
    options?: Parameters<typeof traceStroke>[2],
  ): { calls: string[]; d: string } {
    const calls: string[] = [];
    const rec =
      (name: string) =>
      (...v: number[]) =>
        calls.push(`${name} ${v.join(" ")}`);
    traceStroke(
      { moveTo: rec("M"), lineTo: rec("L"), bezierCurveTo: rec("C") },
      { points },
      options,
    );
    return { calls, d: calls.join(" ") };
  }

  const sizes = [0, 1, 2, 3, 6, 20];
  for (const smoothing of ["bezier", "none"] as const) {
    for (const clamp of [true, false]) {
      for (const n of sizes) {
        it(`${smoothing} clamp=${clamp} ${n} points`, () => {
          const points: number[] = [];
          for (let i = 0; i < n; i++) points.push(i * 7.123 + 1, Math.sin(i) * 31.456 + 50);
          expect(record(points, { smoothing, clamp }).d).toBe(
            strokeToPathData({ points }, { smoothing, clamp }),
          );
        });
      }
    }
  }

  it("calls nothing if there are 0 points", () => {
    expect(record([]).calls).toEqual([]);
  });

  it("points that are all in one place (a tap) give a line 0.01 long, which a round cap shows as a dot", () => {
    expect(record([5, 6, 5, 6]).calls).toEqual(["M 5 6", "L 5.01 6"]);
    expect(record([5, 6, 5, 6, 5, 6], { smoothing: "none" }).calls).toEqual(["M 5 6", "L 5.01 6"]);
    expect(record([5.004, 6.126, 5.004, 6.126]).calls).toEqual(["M 5 6.13", "L 5.01 6.13"]);
    expect(strokeToPathData({ points: [5, 6, 5, 6] })).toBe("M 5 6 L 5.01 6");
  });

  it("a stroke of one point, or one that moves, is not changed", () => {
    expect(record([5, 6]).calls).toEqual(["M 5 6"]);
    expect(record([5, 6, 5, 6, 9, 6], { smoothing: "none" }).calls).toEqual([
      "M 5 6",
      "L 5 6",
      "L 9 6",
    ]);
  });

  it("two points give a line", () => {
    const { calls } = record([0, 0, 10, 10]);
    expect(calls).toEqual(["M 0 0", "L 10 10"]);
  });
});

describe("the hand-drawn lines of testing/fixtures are drawn as hand-drawn-traced.json", () => {
  it.each(Object.entries(handDrawn))("%s", (name, points) => {
    expect(strokeToPathData({ points })).toBe(traced[name as keyof typeof traced]);
  });
});

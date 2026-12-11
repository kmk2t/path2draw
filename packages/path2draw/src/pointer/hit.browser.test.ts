import { describe, expect, it } from "vitest";
import { describeMachine, machineNow } from "../../testing/speed.ts";
import { createHitTester, type HitTester } from "./hit.ts";

type Shape = Parameters<HitTester["test"]>[0];
type Scene = Parameters<HitTester["pick"]>[0];

function newCtx(): CanvasRenderingContext2D {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("could not create a 2d context");
  return ctx;
}

function sceneOf(...shapes: Shape[]): Scene {
  return {
    schema: 1,
    width: 400,
    height: 400,
    shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
  };
}

const line = (style: Shape["style"] = {}, transform?: Shape["transform"]): Shape => ({
  id: "line",
  type: "stroke",
  z: "a",
  points: [10, 50, 90, 50],
  style: { strokeStyle: "#000", lineWidth: 10, lineCap: "round", ...style },
  ...(transform ? { transform } : {}),
});

const rect = (style: Shape["style"], transform?: Shape["transform"]): Shape => ({
  id: "rect",
  type: "path",
  z: "a",
  d: "M10 10H60V60H10Z",
  style,
  ...(transform ? { transform } : {}),
});

describe("freehand stroke", () => {
  const { test } = createHitTester(newCtx());
  it("on the line, and inside and outside the edge of the width", () => {
    expect(test(line(), 50, 50)).toBe(true);
    expect(test(line(), 50, 54.5)).toBe(true);
    expect(test(line(), 50, 45.5)).toBe(true);
    expect(test(line(), 50, 55.5)).toBe(false);
    expect(test(line(), 50, 44.5)).toBe(false);
    expect(test(line(), 200, 200)).toBe(false);
  });
  it("a round cap extends past the end of the line", () => {
    expect(test(line(), 5.5, 50)).toBe(true);
    expect(test(line(), 4, 50)).toBe(false);
  });
  it("inside and outside tolerance", () => {
    expect(test(line(), 50, 57, 2)).toBe(true);
    expect(test(line(), 50, 58, 2)).toBe(false);
    expect(test(line(), 50, 57, 0)).toBe(false);
  });
});

describe("filled shape", () => {
  const { test } = createHitTester(newCtx());
  const fill: Shape["style"] = { fillStyle: "#f00" };
  it("inside and outside", () => {
    expect(test(rect(fill), 30, 30)).toBe(true);
    expect(test(rect(fill), 70, 30)).toBe(false);
    expect(test(rect(fill), 30, 5)).toBe(false);
  });
  it("inside and outside tolerance from the edge", () => {
    expect(test(rect(fill), 62, 30, 3)).toBe(true);
    expect(test(rect(fill), 62, 30, 1)).toBe(false);
    expect(test(rect(fill), 64, 30, 3)).toBe(false);
    expect(test(rect(fill), 30, 7.5, 3)).toBe(true);
  });
  it("evenodd hole", () => {
    const d = "M0 0H100V100H0Z M30 30H70V70H30Z";
    const shape = (rule: "evenodd" | "nonzero"): Shape => ({
      id: "hole",
      type: "path",
      z: "a",
      d,
      style: { fillStyle: "#000", fillRule: rule },
    });
    expect(test(shape("evenodd"), 50, 50)).toBe(false);
    expect(test(shape("evenodd"), 10, 10)).toBe(true);
    expect(test(shape("nonzero"), 50, 50)).toBe(true);
    expect(test(shape("evenodd"), 50, 50, 25)).toBe(true);
    expect(test(shape("evenodd"), 50, 50, 15)).toBe(false);
  });
  it("the inside of a closed shape with only a stroke is not hit", () => {
    const stroked: Shape["style"] = { strokeStyle: "#000", lineWidth: 4 };
    expect(test(rect(stroked), 30, 30)).toBe(false);
    expect(test(rect(stroked), 30, 10)).toBe(true);
    expect(test(rect(stroked), 30, 13)).toBe(false);
  });
  it("a path is not hit outside its shape, though inside its bounding box", () => {
    const tri: Shape = {
      id: "tri",
      type: "path",
      z: "a",
      d: "M0 0H100L0 100Z",
      style: { fillStyle: "#000" },
    };
    expect(test(tri, 20, 20, 4)).toBe(true);
    expect(test(tri, 90, 90, 4)).toBe(false);
  });
  it("a shape with neither fill nor stroke is not hit", () => {
    expect(test(rect({}), 30, 30)).toBe(false);
  });
});

describe("transform", () => {
  const { test } = createHitTester(newCtx());
  const fill: Shape["style"] = { fillStyle: "#000" };
  it("translation", () => {
    const s = rect(fill, [1, 0, 0, 1, 100, 0]);
    expect(test(s, 130, 30)).toBe(true);
    expect(test(s, 30, 30)).toBe(false);
  });
  it("rotation (90 degrees)", () => {
    const s = rect(fill, [0, 1, -1, 0, 0, 0]);
    expect(test(s, -30, 30)).toBe(true);
    expect(test(s, 30, 30)).toBe(false);
  });
  it("scaling (the stroke width doubles too)", () => {
    const s = rect(fill, [2, 0, 0, 2, 0, 0]);
    expect(test(s, 100, 100)).toBe(true);
    expect(test(s, 130, 130)).toBe(false);
    const l = line({}, [2, 0, 0, 2, 0, 0]);
    expect(test(l, 100, 108)).toBe(true);
    expect(test(l, 100, 112)).toBe(false);
  });
  it("the tolerance is in drawing units, also on a scaled shape", () => {
    const l = line({}, [4, 0, 0, 4, 0, 0]);
    const edge = 50 * 4 + (10 * 4) / 2;
    expect(test(l, 200, edge + 3, 4)).toBe(true);
    expect(test(l, 200, edge + 5, 4)).toBe(false);
  });
});

describe("dashed line", () => {
  it("hits even in the gaps", () => {
    const { test } = createHitTester(newCtx());
    const dashed: Shape = {
      id: "d",
      type: "path",
      z: "a",
      d: "M0 50H200",
      style: { strokeStyle: "#000", lineWidth: 4, lineDash: [4, 20] },
    };
    expect(test(dashed, 2, 50)).toBe(true);
    expect(test(dashed, 14, 50)).toBe(true);
    expect(test(dashed, 14, 56)).toBe(false);
  });
});

describe("pick", () => {
  it("skips a hidden or locked shape, and finds the one under it", () => {
    const { pick } = createHitTester(newCtx());
    const low = { ...rect({ fillStyle: "#f00" }), id: "low", z: "a" };
    const hidden: Shape = { ...rect({ fillStyle: "#00f" }), id: "hidden", z: "b", hidden: true };
    const locked: Shape = { ...rect({ fillStyle: "#00f" }), id: "locked", z: "c", locked: true };
    expect(pick(sceneOf(low, hidden, locked), 30, 30)?.id).toBe("low");
    expect(pick(sceneOf(hidden, locked), 30, 30)).toBeUndefined();
  });
  it("of overlapping shapes, the one with the larger z", () => {
    const { pick } = createHitTester(newCtx());
    const low = { ...rect({ fillStyle: "#f00" }), id: "low", z: "a" };
    const high = { ...rect({ fillStyle: "#00f" }), id: "high", z: "b" };
    expect(pick(sceneOf(low, high), 30, 30)?.id).toBe("high");
    expect(pick(sceneOf(high, low), 30, 30)?.id).toBe("high");
    expect(pick(sceneOf(low, high), 300, 300)).toBeUndefined();
  });
  it("when the top shape is missed, the one below", () => {
    const { pick } = createHitTester(newCtx());
    const low = { ...rect({ fillStyle: "#f00" }), id: "low", z: "a" };
    const high: Shape = {
      id: "high",
      type: "stroke",
      z: "b",
      points: [200, 200, 220, 200],
      style: { strokeStyle: "#000" },
    };
    expect(pick(sceneOf(low, high), 30, 30)?.id).toBe("low");
  });
});

describe("does not change the ctx state", () => {
  it("lineWidth, transform, and dash stay as they were after test", () => {
    const ctx = newCtx();
    ctx.lineWidth = 7;
    ctx.setTransform(3, 0, 0, 3, 5, 6);
    ctx.setLineDash([1, 2]);
    ctx.lineDashOffset = 3;
    ctx.lineCap = "square";
    ctx.lineJoin = "bevel";
    ctx.miterLimit = 2;
    const { test } = createHitTester(ctx);
    test(
      line(
        { lineDash: [3, 3], lineWidth: 20, lineCap: "butt", lineJoin: "round" },
        [2, 0, 0, 2, 1, 1],
      ),
      50,
      50,
      4,
    );
    test(rect({ fillStyle: "#000" }, [0, 1, -1, 0, 0, 0]), 30, 30, 4);
    expect(ctx.lineWidth).toBe(7);
    expect(ctx.getTransform().toJSON()).toMatchObject({ a: 3, b: 0, c: 0, d: 3, e: 5, f: 6 });
    expect(ctx.getLineDash()).toEqual([1, 2]);
    expect(ctx.lineDashOffset).toBe(3);
    expect(ctx.lineCap).toBe("square");
    expect(ctx.lineJoin).toBe("bevel");
    expect(ctx.miterLimit).toBe(2);
  });
});

/** A copy of the app's previous hit test `hits` (the freehand part). Kept here so it can still be compared after the app is switched. */
function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistance(p: number[], x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 3 < p.length; i += 2) {
    best = Math.min(
      best,
      distanceToSegment(
        x,
        y,
        p[i] as number,
        p[i + 1] as number,
        p[i + 2] as number,
        p[i + 3] as number,
      ),
    );
  }
  return best;
}

/** A fixed random sequence (so the result does not change from run to run). */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function walk(rand: () => number, n: number, w: number, h: number): number[] {
  let x = rand() * w;
  let y = rand() * h;
  let a = rand() * Math.PI * 2;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    pts.push(x, y);
    a += (rand() - 0.5) * 0.6;
    x += Math.cos(a) * 4;
    y += Math.sin(a) * 4;
  }
  return pts;
}

describe("comparison with the current hits (freehand, no transform, round cap)", () => {
  it("points sufficiently near and sufficiently far from the line give the same answer", () => {
    const { test } = createHitTester(newCtx());
    const rand = rng(1);
    let near = 0;
    let far = 0;
    for (let k = 0; k < 40; k++) {
      const width = 2 + Math.floor(rand() * 10);
      const radius = Math.floor(rand() * 8);
      const shape: Shape = {
        id: `s${k}`,
        type: "stroke",
        z: "a",
        points: walk(rand, 30, 300, 300),
        style: { strokeStyle: "#000", lineWidth: width, lineCap: "round", lineJoin: "round" },
      };
      const reach = radius + width / 2;
      const p = (shape as { points: number[] }).points;
      for (let i = 0; i < 60; i++) {
        const j = Math.floor(rand() * (p.length / 2)) * 2;
        const x = (p[j] as number) + (rand() - 0.5) * 40;
        const y = (p[j + 1] as number) + (rand() - 0.5) * 40;
        const d = minDistance(p, x, y);
        if (Math.abs(d - reach) <= 1) continue;
        const old = d <= reach;
        if (old) near++;
        else far++;
        expect(test(shape, x, y, radius), `k=${k} (${x}, ${y}) d=${d} reach=${reach}`).toBe(old);
      }
    }
    expect(near).toBeGreaterThan(100);
    expect(far).toBeGreaterThan(100);
  });
});

describe("speed", () => {
  it("with 2000 shapes (100 points each), one pick and a test against all shapes at 20 locations", () => {
    const ctx = newCtx();
    const rand = rng(7);
    const shapes: Shape[] = [];
    for (let i = 0; i < 2000; i++) {
      // Each shape goes on top of the ones before: "a00001" < "a00011" < "a00021" < …
      const z = `a${String(i).padStart(4, "0")}1`;
      shapes.push({
        id: `s${i}`,
        type: "stroke",
        z,
        points: walk(rand, 100, 1600, 1200),
        style: { strokeStyle: "#000", lineWidth: 4, lineCap: "round", lineJoin: "round" },
      });
    }
    const scene = { ...sceneOf(...shapes), width: 1600, height: 1200 };
    const run = ({ test, pick }: ReturnType<typeof createHitTester>) => {
      const t0 = performance.now();
      pick(scene, 800, 600, 4);
      for (let i = 0; i < 20; i++) {
        const x = 700 + i * 10;
        for (const shape of shapes) test(shape, x, 600, 4);
      }
      return performance.now() - t0;
    };
    const medianOf = (times: number[]) => times.sort((a, b) => a - b)[times.length >> 1] as number;
    // The first run of a tester builds the Path2D, the bounding box and so on; each tester has its own
    const first = medianOf([1, 2, 3].map(() => run(createHitTester(ctx))));
    const tester = createHitTester(ctx);
    run(tester);
    const median = medianOf(Array.from({ length: 7 }, () => run(tester)));
    const machine = machineNow("shapes");
    const { slowness } = machine;
    console.info(
      `pointer perf: first ${first.toFixed(1)}ms / median of 2nd and later ${median.toFixed(1)}ms on ${describeMachine(machine)}`,
    );
    // The target is 16ms on Chromium (a CI runner takes 10 to 18ms, and a slow one about 30ms). The limits
    // catch a tester that skips the bounding boxes (about 1100ms), not a slow runner. WebKit is slower than
    // Chromium.
    const chromium = navigator.userAgent.includes("Chrome");
    expect(median).toBeLessThan((chromium ? 64 : 150) * slowness);
    expect(first).toBeLessThan((chromium ? 240 : 400) * slowness);
  });
});

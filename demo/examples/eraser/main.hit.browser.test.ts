import { shapeAt } from "path2draw";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { type Board, board } from "../../testing/eraser-board.ts";
import { describeMachine, machineNow } from "../../testing/speed.ts";

const PATH_AT_LIMITS_MS = {
  chromium: { median: 64, first: 240 },
  other: { median: 150, first: 400 },
};

const LINE = "M10 50L90 50";
const RECT = "M10 10H60V60H10Z";
const lineStyle = { strokeStyle: "#000000", lineWidth: 10, lineCap: "round" } as const;
const fill = { fillStyle: "#ff0000" } as const;

const hits = (b: Board, id: string, x: number, y: number, tolerance = 0) =>
  shapeAt(b.drawing.shapes, x, y, tolerance)?.id === id;

describe("shapeAt on a line", () => {
  it("hits on the line, and inside and outside the edge of the width", () => {
    const b = board(null);
    const line = b.add(LINE, lineStyle);
    expect(hits(b, line, 50, 50)).toBe(true);
    expect(hits(b, line, 50, 54.5)).toBe(true);
    expect(hits(b, line, 50, 45.5)).toBe(true);
    expect(hits(b, line, 50, 55.5)).toBe(false);
    expect(hits(b, line, 50, 44.5)).toBe(false);
    expect(hits(b, line, 200, 200)).toBe(false);
  });

  it("a round cap extends past the end of the line", () => {
    const b = board(null);
    const line = b.add(LINE, lineStyle);
    expect(hits(b, line, 5.5, 50)).toBe(true);
    expect(hits(b, line, 4, 50)).toBe(false);
  });

  it("reaches as far as the tolerance past the edge, and the default tolerance is 4", () => {
    const b = board(null);
    const line = b.add(LINE, lineStyle);
    expect(hits(b, line, 50, 57, 2)).toBe(true);
    expect(hits(b, line, 50, 58, 2)).toBe(false);
    expect(hits(b, line, 50, 57, 0)).toBe(false);
    expect(shapeAt(b.drawing.shapes, 50, 58)?.id).toBe(line);
    expect(shapeAt(b.drawing.shapes, 50, 60)?.id).toBeUndefined();
  });

  it("hits a dashed line in the gaps too", () => {
    const b = board(null);
    const dashed = b.add("M0 50H200", { strokeStyle: "#000000", lineWidth: 4, lineDash: [4, 20] });
    expect(hits(b, dashed, 2, 50)).toBe(true);
    expect(hits(b, dashed, 14, 50)).toBe(true);
    expect(hits(b, dashed, 14, 56)).toBe(false);
  });
});

describe("shapeAt on a filled shape", () => {
  it("hits inside and not outside", () => {
    const b = board(null);
    const rect = b.add(RECT, fill);
    expect(hits(b, rect, 30, 30)).toBe(true);
    expect(hits(b, rect, 70, 30)).toBe(false);
    expect(hits(b, rect, 30, 5)).toBe(false);
  });

  it("reaches as far as the tolerance from the edge", () => {
    const b = board(null);
    const rect = b.add(RECT, fill);
    expect(hits(b, rect, 62, 30, 3)).toBe(true);
    expect(hits(b, rect, 62, 30, 1)).toBe(false);
    expect(hits(b, rect, 64, 30, 3)).toBe(false);
    expect(hits(b, rect, 30, 7.5, 3)).toBe(true);
  });

  it("leaves the hole of an evenodd fill, and hits it with nonzero", () => {
    const d = "M0 0H100V100H0Z M30 30H70V70H30Z";
    const b = board(null);
    const evenodd = b.add(d, { fillStyle: "#000000", fillRule: "evenodd" });
    expect(hits(b, evenodd, 50, 50)).toBe(false);
    expect(hits(b, evenodd, 10, 10)).toBe(true);
    expect(hits(b, evenodd, 50, 50, 25)).toBe(true);
    expect(hits(b, evenodd, 50, 50, 15)).toBe(false);
    b.drawing.remove([evenodd]);
    const nonzero = b.add(d, { fillStyle: "#000000", fillRule: "nonzero" });
    expect(hits(b, nonzero, 50, 50)).toBe(true);
  });

  it("does not hit the inside of a closed shape that has only a stroke", () => {
    const b = board(null);
    const rect = b.add(RECT, { strokeStyle: "#000000", lineWidth: 4 });
    expect(hits(b, rect, 30, 30)).toBe(false);
    expect(hits(b, rect, 30, 10)).toBe(true);
    expect(hits(b, rect, 30, 13)).toBe(false);
  });

  it("does not hit a path outside its shape, though inside its bounding box", () => {
    const b = board(null);
    const triangle = b.add("M0 0H100L0 100Z", { fillStyle: "#000000" });
    expect(hits(b, triangle, 20, 20, 4)).toBe(true);
    expect(hits(b, triangle, 90, 90, 4)).toBe(false);
  });

  it("does not hit a shape with neither fill nor stroke", () => {
    const b = board(null);
    const nothing = b.add(RECT, {});
    expect(hits(b, nothing, 30, 30)).toBe(false);
  });
});

describe("shapeAt on a shape that was moved or resized", () => {
  it("follows a move", () => {
    const b = board(null);
    const rect = b.add(RECT, fill);
    b.drawing.update([{ id: rect, transform: [1, 0, 0, 1, 100, 0] }]);
    expect(hits(b, rect, 130, 30)).toBe(true);
    expect(hits(b, rect, 30, 30)).toBe(false);
  });

  it("follows a resize, and the line width grows with it", () => {
    const b = board(null);
    const rect = b.add(RECT, fill);
    const line = b.add(LINE, lineStyle);
    b.drawing.update([{ id: rect, transform: [2, 0, 0, 2, 0, 0] }]);
    expect(hits(b, rect, 100, 100)).toBe(true);
    expect(hits(b, rect, 130, 130)).toBe(false);
    b.drawing.update([{ id: line, transform: [2, 0, 0, 2, 0, 0] }]);
    expect(hits(b, line, 100, 108)).toBe(true);
    expect(hits(b, line, 100, 112)).toBe(false);
  });

  it("takes the tolerance in drawing units, also on a resized shape", () => {
    const b = board(null);
    const line = b.add(LINE, lineStyle);
    b.drawing.update([{ id: line, transform: [4, 0, 0, 4, 0, 0] }]);
    const edge = 50 * 4 + (10 * 4) / 2;
    expect(hits(b, line, 200, edge + 3, 4)).toBe(true);
    expect(hits(b, line, 200, edge + 5, 4)).toBe(false);
  });
});

describe("shapeAt among several shapes", () => {
  it("skips a hidden or locked shape, and finds the one under it", () => {
    const b = board(null);
    const low = b.add(RECT, { fillStyle: "#ff0000" });
    const hidden = b.add(RECT, { fillStyle: "#0000ff" });
    const locked = b.add(RECT, { fillStyle: "#0000ff" });
    b.drawing.update([{ id: hidden, hidden: true }]);
    b.drawing.update([{ id: locked, locked: true }]);
    expect(shapeAt(b.drawing.shapes, 30, 30)?.id).toBe(low);
    b.drawing.remove([low]);
    expect(shapeAt(b.drawing.shapes, 30, 30)?.id).toBeUndefined();
  });

  it("of overlapping shapes, finds the one on top, and follows reorder", () => {
    const b = board(null);
    const low = b.add(RECT, { fillStyle: "#ff0000" });
    const high = b.add(RECT, { fillStyle: "#0000ff" });
    expect(shapeAt(b.drawing.shapes, 30, 30)?.id).toBe(high);
    expect(shapeAt(b.drawing.shapes, 300, 300)?.id).toBeUndefined();
    b.drawing.update([{ id: high, z: { below: low } }]);
    expect(shapeAt(b.drawing.shapes, 30, 30)?.id).toBe(low);
  });

  it("when the top shape is missed, finds the one below", () => {
    const b = board(null);
    const low = b.add(RECT, { fillStyle: "#ff0000" });
    b.add("M200 200L220 200", { strokeStyle: "#000000" });
    expect(shapeAt(b.drawing.shapes, 30, 30)?.id).toBe(low);
  });
});

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function walk(rand: () => number, n: number, w: number, h: number): number[] {
  let x = rand() * w;
  let y = rand() * h;
  let a = rand() * Math.PI * 2;
  const points: number[] = [];
  for (let i = 0; i < n; i++) {
    points.push(round2(x), round2(y));
    a += (rand() - 0.5) * 0.6;
    x += Math.cos(a) * 4;
    y += Math.sin(a) * 4;
  }
  return points;
}

const polyline = (points: readonly number[]) =>
  points.map((n, i) => (i === 0 ? "M" : i % 2 === 0 ? "L" : " ") + n).join("");

function distanceToSegment(px: number, py: number, p: readonly number[], i: number): number {
  const [ax, ay, bx, by] = p.slice(i, i + 4) as [number, number, number, number];
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistance(p: readonly number[], x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 3 < p.length; i += 2) best = Math.min(best, distanceToSegment(x, y, p, i));
  return best;
}

describe("shapeAt compared with the distance to the line", () => {
  it("points sufficiently near and sufficiently far from a line (round cap) give the right answer", () => {
    const b = board(null);
    const rand = rng(1);
    let near = 0;
    let far = 0;
    for (let k = 0; k < 40; k++) {
      const width = 2 + Math.floor(rand() * 10);
      const radius = Math.floor(rand() * 8);
      const points = walk(rand, 30, 300, 300);
      const path = b.add(polyline(points), {
        strokeStyle: "#000000",
        lineWidth: width,
        lineCap: "round",
        lineJoin: "round",
      });
      const reach = radius + width / 2;
      for (let i = 0; i < 60; i++) {
        const j = Math.floor(rand() * (points.length / 2)) * 2;
        const x = (points[j] as number) + (rand() - 0.5) * 40;
        const y = (points[j + 1] as number) + (rand() - 0.5) * 40;
        const d = minDistance(points, x, y);
        if (Math.abs(d - reach) <= 1) continue;
        if (d <= reach) near++;
        else far++;
        expect(hits(b, path, x, y, radius), `k=${k} (${x}, ${y}) d=${d} reach=${reach}`).toBe(
          d <= reach,
        );
      }
      b.drawing.remove([path]);
    }
    expect(near).toBeGreaterThan(100);
    expect(far).toBeGreaterThan(100);
  });
});

describe("shapeAt speed", () => {
  it("with 2000 shapes (100 points each), shapeAt at 20 locations stays fast", () => {
    const b = board(null);
    const rand = rng(7);
    const style = { ...lineStyle, lineWidth: 4, lineJoin: "round" } as const;
    const shapes = Array.from({ length: 2000 }, (_, i) => ({
      id: `shape-${i + 1}`,
      d: polyline(walk(rand, 100, 800, 600)),
      style,
    }));
    b.drawing.update(shapes);
    const run = () => {
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) shapeAt(b.drawing.shapes, 700 + i * 10, 600, 4)?.id;
      for (let i = 0; i < 20; i++) shapeAt(b.drawing.shapes, i * 40, 5000, 4)?.id;
      return performance.now() - t0;
    };
    const medianOf = (times: number[]) => times.sort((a, c) => a - c)[times.length >> 1] as number;
    const first = run();
    const median = medianOf(Array.from({ length: 7 }, run));
    const machine = machineNow("shapes");
    console.info(
      `shapeAt: first ${first.toFixed(1)}ms / median of 2nd and later ${median.toFixed(1)}ms on ${describeMachine(machine)}`,
    );
    const limits = PATH_AT_LIMITS_MS[server.browser === "chromium" ? "chromium" : "other"];
    expect(median).toBeLessThan(limits.median * machine.slowness);
    expect(first).toBeLessThan(limits.first * machine.slowness);
  });
});

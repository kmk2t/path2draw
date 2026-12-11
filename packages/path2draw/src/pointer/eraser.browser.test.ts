import { describe, expect, it } from "vitest";
import { fakeStore, type Matrix, type Shape } from "../../testing/fake-store.ts";
import { bestOfRounds, MOVE_LIMITS } from "../../testing/speed.ts";
import { type Drag, type Hit, sample, toolOn } from "../../testing/tool.ts";
import { toolBoard } from "../../testing/tool-board.ts";
import { eraserTool } from "./eraser.ts";

const line = (id: string, points: number[], transform?: Matrix): Shape => ({
  id,
  type: "stroke",
  z: `${id}1`,
  points,
  style: { strokeStyle: "#000", lineWidth: 2, lineCap: "round" },
  ...(transform ? { transform } : {}),
});

function distanceToSegment(px: number, py: number, p: readonly number[], i: number): number {
  const [ax, ay, bx, by] = p.slice(i, i + 4) as [number, number, number, number];
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * A hit tester that knows only lines of points without a transform: a point within the tolerance
 * of the line's width hits it. What the real one does with paths and transforms is in
 * hit.browser.test.ts.
 */
const lineHit: Hit = {
  test(shape, x, y, tolerance = 0) {
    if (shape.type !== "stroke" || shape.transform) throw new Error("lineHit: only plain lines");
    const reach = tolerance + (shape.style.lineWidth ?? 1) / 2;
    for (let i = 0; i + 3 < shape.points.length; i += 2) {
      if (distanceToSegment(x, y, shape.points, i) <= reach) return true;
    }
    return false;
  },
  pick() {
    throw new Error("the eraser picked");
  },
};

function setup(shapes: Shape[], hit: Hit = lineHit) {
  const store = fakeStore(shapes, { width: 200, height: 200 });
  const { drafts, press } = toolOn(eraserTool({ radius: 4 }), store, { hit });
  const start = (first: ReturnType<typeof sample>) => press(first) as Drag;
  const ids = () => Object.keys(store.getScene().shapes).sort();
  const draftIds = () => (drafts.at(-1) ?? []).map((p) => (p.op === "delete" ? p.id : "")).sort();
  return { store, start, ids, draftIds };
}

describe("eraserTool", () => {
  it("only the traced line goes into the draft, and nothing is deleted until release", () => {
    const { start, ids, draftIds } = setup([
      line("a", [0, 20, 100, 20]),
      line("b", [0, 60, 100, 60]),
    ]);
    const drag = start(sample(10, 20));
    drag.move?.([sample(30, 22)]);
    expect(draftIds()).toEqual(["a"]);
    expect(ids()).toEqual(["a", "b"]);
  });

  it("does not miss shapes in between even when moved fast", () => {
    const { start, draftIds } = setup([
      line("a", [30, 0, 30, 100]),
      line("b", [60, 0, 60, 100]),
      line("c", [90, 0, 90, 100]),
    ]);
    const drag = start(sample(0, 50));
    drag.move?.([sample(100, 50)]);
    expect(draftIds()).toEqual(["a", "b", "c"]);
  });

  it("on release, the delete is reverted by a single undo", () => {
    const { store, start, ids, draftIds } = setup([
      line("a", [0, 20, 100, 20]),
      line("b", [0, 60, 100, 60]),
    ]);
    const drag = start(sample(10, 20));
    drag.move?.([sample(10, 60)]);
    drag.end?.(sample(10, 60));
    expect(ids()).toEqual([]);
    expect(draftIds()).toEqual([]);
    expect(store.steps).toEqual([
      [
        { op: "delete", id: "a" },
        { op: "delete", id: "b" },
      ],
    ]);
    store.undo();
    expect(ids()).toEqual(["a", "b"]);
  });

  it("cancel deletes nothing and empties the draft", () => {
    const { store, start, ids, draftIds } = setup([line("a", [0, 20, 100, 20])]);
    const drag = start(sample(10, 20));
    expect(draftIds()).toEqual(["a"]);
    drag.cancel?.();
    expect(ids()).toEqual(["a"]);
    expect(draftIds()).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("does not erase a hidden or locked shape, and writes nothing", () => {
    const { store, start, ids, draftIds } = setup([
      { ...line("hidden", [0, 20, 100, 20]), hidden: true },
      { ...line("locked", [0, 20, 100, 20]), locked: true },
    ]);
    const drag = start(sample(10, 20));
    drag.move?.([sample(90, 20)]);
    expect(draftIds()).toEqual([]);
    drag.end?.(sample(90, 20));
    expect(ids()).toEqual(["hidden", "locked"]);
    expect(store.steps).toEqual([]);
  });

  it("without options, it reaches 8 drawing units past the edge of a line", () => {
    const halfLineWidth = 1;
    const erasedAt = (y: number): string[] => {
      const store = fakeStore([line("a", [0, 20, 100, 20])], { width: 200, height: 200 });
      const { press } = toolOn(eraserTool(), store, { hit: lineHit });
      (press(sample(50, y)) as Drag).end?.(sample(50, y));
      return Object.keys(store.getScene().shapes);
    };
    expect(erasedAt(20 + halfLineWidth + 8 - 1)).toEqual([]);
    expect(erasedAt(20 + halfLineWidth + 8 + 1)).toEqual(["a"]);
  });

  it("a shape the other side deleted midway is not included in delete", () => {
    const { store, start, ids } = setup([line("a", [0, 20, 100, 20]), line("b", [0, 60, 100, 60])]);
    const drag = start(sample(10, 20));
    drag.move?.([sample(10, 60)]);
    store.apply({ op: "delete", id: "a" });
    drag.end?.(sample(10, 60));
    expect(ids()).toEqual([]);
    expect(store.steps).toEqual([[{ op: "delete", id: "a" }], [{ op: "delete", id: "b" }]]);
    store.undo();
    expect(ids()).toEqual(["b"]);
  });

  it("hits a shape that has a transform", () => {
    // the original line is (0,0)-(10,0). It has been moved 20 to the right and 50 down
    const moved = line("t", [0, 0, 10, 0], [1, 0, 0, 1, 20, 50]);
    const asked: [Shape, number, number, number | undefined][] = [];
    // The hit tester is what knows where a shape with a transform is (hit.browser.test.ts)
    const hit: Hit = {
      test: (shape, x, y, tolerance) => {
        asked.push([shape, x, y, tolerance]);
        return x > 15;
      },
      pick: lineHit.pick,
    };
    const { start, draftIds } = setup([moved], hit);
    start(sample(0, 0));
    expect(draftIds()).toEqual([]);
    const { start: start2, draftIds: d2 } = setup([moved], hit);
    start2(sample(25, 50));
    expect(d2()).toEqual(["t"]);
    expect(asked).toEqual([
      [moved, 0, 0, 4],
      [moved, 25, 50, 4],
    ]);
  });

  it("a path is not hit outside its shape (inside the bounding box)", () => {
    const tri: Shape = {
      id: "tri",
      type: "path",
      z: "a",
      d: "M0 0H100L0 100Z",
      style: { fillStyle: "#000" },
    };
    // The hit tester answers for the shape itself, not its box (hit.browser.test.ts); the eraser
    // takes its answer as it is
    const hit: Hit = { test: (_shape, x, y) => x + y <= 100, pick: lineHit.pick };
    const inside = setup([tri], hit);
    inside.start(sample(20, 20));
    expect(inside.draftIds()).toEqual(["tri"]);
    const outside = setup([tri], hit);
    outside.start(sample(90, 90));
    expect(outside.draftIds()).toEqual([]);
  });
});

describe("eraserTool speed", () => {
  it("even when tracing 2000 shapes (a drawing near the limit), a typical move fits in a 16ms frame", () => {
    const shapes = Array.from({ length: 2000 }, (_, i) => {
      const x = (i % 50) * 8;
      const y = Math.floor(i / 50) * 8;
      return line(`s${i}`, [x, y, x + 6, y + 3, x + 2, y + 7]);
    });
    const { start } = setup(shapes);
    const WARM_UP = 10;
    const MOVES = 100;
    const { median, p95, report } = bestOfRounds("shapes", 3, MOVE_LIMITS, () => {
      const drag = start(sample(0, 0));
      const times: number[] = [];
      for (let i = 1; i <= WARM_UP + MOVES; i++) {
        const t = performance.now();
        drag.move?.([sample(i * 4, i * 3)]);
        if (i > WARM_UP) times.push(performance.now() - t);
      }
      drag.cancel?.();
      return times;
    });
    console.log(`eraser move: ${report}`);
    expect(p95).toBeLessThan(MOVE_LIMITS.p95);
    expect(median).toBeLessThan(MOVE_LIMITS.median);
  });
});

describe("eraserTool and its part option", () => {
  it("removes the whole shape without `part`, and only the part of a line it touches with it", () => {
    const across: Shape = {
      id: "across",
      type: "path",
      z: "a1",
      d: "M100 300L700 300",
      style: { strokeStyle: "#111", lineWidth: 4 },
    };
    const whole = toolBoard(eraserTool(), { shapes: [across], unitsPerPixel: 1 });
    whole.drag([400, 250], [400, 350]);
    expect(whole.shapes()).toHaveLength(0);

    const part = toolBoard(eraserTool({ part: true }), { shapes: [across], unitsPerPixel: 1 });
    part.drag([400, 250], [400, 350]);
    expect(part.shapes()).toHaveLength(2);
    const again = toolBoard(eraserTool({ part: false }), {
      shapes: part.shapes(),
      unitsPerPixel: 1,
    });
    again.drag([200, 250], [200, 350]);
    expect(again.shapes()).toHaveLength(1);
  });

  it("eraserTool still removes the whole shape", () => {
    const stroke: Shape = {
      id: "a",
      type: "stroke",
      z: "a",
      points: [100, 300, 700, 300],
      style: { strokeStyle: "#111111", lineWidth: 6, lineCap: "round", lineJoin: "round" },
    };
    const b = toolBoard(eraserTool({ radius: 10 }), { shapes: [stroke], unitsPerPixel: 1 });
    b.drag([400, 270], [400, 330]);
    expect(b.shapes()).toHaveLength(0);
  });
});

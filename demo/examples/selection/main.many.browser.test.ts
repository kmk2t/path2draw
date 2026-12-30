import { moveTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { board } from "../../testing/eraser-board.ts";
import { bestOfRounds } from "../../testing/speed.ts";

const COUNT = 3000;
const LOAD_LIMITS = { median: 300 } as const;
const DRAG_LIMITS = { median: 200 } as const;

const squares = (): string[] =>
  Array.from({ length: COUNT }, (_, i) => {
    const x = 10 + (i % 60) * 12;
    const y = 10 + Math.floor(i / 60) * 11;
    return `M${x} ${y}h8v8h-8Z`;
  });

describe.skipIf(server.browser === "firefox")("speed with 3000 shapes", () => {
  it("loads them", () => {
    const { median, report } = bestOfRounds("shapes", 3, LOAD_LIMITS, () => {
      const b = board(null);
      const t = performance.now();
      b.lines(squares());
      const ms = performance.now() - t;
      expect(b.drawing.shapes).toHaveLength(COUNT);
      return [ms];
    });
    console.log(`load of ${COUNT} shapes: ${report}`);
    expect(median).toBeLessThan(LOAD_LIMITS.median);
  });

  it("drags all of them", () => {
    const b = board(moveTool());
    const ids = b.lines(squares(), { fillStyle: "#234", lineWidth: 1 });
    b.drawing.select(ids);
    const MOVES = 10;
    const from = 14;
    let x = from;
    const { median, report } = bestOfRounds("shapes", 3, DRAG_LIMITS, () => {
      const t = performance.now();
      b.down([x, 14]);
      for (let i = 0; i < MOVES; i++) b.move([++x, 14]);
      b.up([x, 14]);
      return [performance.now() - t];
    });
    console.log(`drag of ${COUNT} shapes: ${report}`);
    for (const shape of b.drawing.shapes) expect(shape.transform?.[4]).toBeCloseTo(x - from);
    expect(median).toBeLessThan(DRAG_LIMITS.median);
  });
});

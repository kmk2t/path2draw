import { eraserTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { board, isBlack, isWhite } from "../../testing/eraser-board.ts";
import {
  $,
  button,
  drag,
  fire,
  frames,
  isDark,
  openPage,
  isWhite as pageIsWhite,
} from "../../testing/page.ts";
import { bestOfRounds, MOVE_LIMITS } from "../../testing/speed.ts";
import html from "./index.html?raw";

describe("the page eraser", () => {
  it("shows a circle at the pointer, takes it away when the pointer leaves, and erases a whole shape", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    const radius = 12;
    const first: [number, number] = [200, 60];
    const second: [number, number] = [500, 60];
    expect(isDark(canvas, 400, 150)).toBe(true);
    expect(pageIsWhite(canvas, first[0] + radius, first[1])).toBe(true);

    fire(canvas, "pointermove", ...first);
    await frames();
    expect(pageIsWhite(canvas, first[0] + radius, first[1])).toBe(false);
    expect(pageIsWhite(canvas, ...first)).toBe(true);

    fire(canvas, "pointermove", ...second);
    await frames();
    expect(pageIsWhite(canvas, first[0] + radius, first[1])).toBe(true);
    expect(pageIsWhite(canvas, second[0] + radius, second[1])).toBe(false);

    fire(canvas, "pointerleave", ...second);
    await frames();
    expect(pageIsWhite(canvas, second[0] + radius, second[1])).toBe(true);

    await drag(canvas, [
      [400, 130],
      [400, 170],
    ]);
    expect(pageIsWhite(canvas, 300, 150)).toBe(true);
    expect(pageIsWhite(canvas, 400, 150)).toBe(true);
  });

  it("with Part it cuts only the piece it touches, and Undo gives the line back", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    await frames();
    expect(button("whole").getAttribute("aria-pressed")).toBe("true");
    button("part").click();
    expect(button("part").getAttribute("aria-pressed")).toBe("true");
    expect(button("whole").getAttribute("aria-pressed")).toBe("false");
    await drag(canvas, [
      [400, 130],
      [400, 170],
    ]);
    expect(pageIsWhite(canvas, 400, 150)).toBe(true);
    expect(isDark(canvas, 300, 150)).toBe(true);
    expect(isDark(canvas, 500, 150)).toBe(true);

    $("#undo").click();
    await frames();
    expect(isDark(canvas, 400, 150)).toBe(true);

    button("whole").click();
    await drag(canvas, [
      [400, 130],
      [400, 170],
    ]);
    expect(pageIsWhite(canvas, 300, 150)).toBe(true);
  });
});

const thin = { lineWidth: 4 };

describe("eraserTool", () => {
  it("shows only the traced line erased, and deletes nothing until the pointer is released", () => {
    const b = board(eraserTool({ radius: 4 }));
    b.line("M0 20L100 20", thin);
    b.line("M0 60L100 60", thin);
    b.down([10, 20]);
    b.move([30, 22]);
    expect(isWhite(b.pixel(50, 20))).toBe(true);
    expect(isBlack(b.pixel(50, 60))).toBe(true);
    expect(b.ds()).toHaveLength(2);
    b.up([30, 22]);
    expect(b.ds()).toEqual(["M0 60L100 60"]);
  });

  it("does not miss shapes in between when the pointer moves fast", () => {
    const b = board(eraserTool({ radius: 4 }));
    for (const x of [30, 60, 90]) b.line(`M${x} 0L${x} 100`, thin);
    b.drag([0, 50], [100, 50]);
    expect(b.ds()).toEqual([]);
  });

  it("is one undo step for every shape it removed", () => {
    const b = board(eraserTool({ radius: 4 }));
    b.line("M0 20L100 20", thin);
    b.line("M0 60L100 60", thin);
    const changes = b.changes();
    b.drag([10, 20], [10, 60]);
    expect(b.ds()).toEqual([]);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(b.ds()).toEqual(["M0 20L100 20", "M0 60L100 60"]);
  });

  it("is cancelled by drawing.cancel(): nothing is deleted and the lines are shown again", () => {
    const b = board(eraserTool({ radius: 4 }));
    b.line("M0 20L100 20", thin);
    const changes = b.changes();
    b.down([10, 20]);
    expect(isWhite(b.pixel(50, 20))).toBe(true);
    b.drawing.cancel();
    expect(isBlack(b.pixel(50, 20))).toBe(true);
    expect(b.ds()).toEqual(["M0 20L100 20"]);
    expect(b.changes()).toBe(changes);
  });

  it("does not erase a hidden or a locked shape, and writes nothing", () => {
    const b = board(eraserTool({ radius: 4 }));
    const hidden = b.line("M0 20L100 20", thin);
    const locked = b.line("M0 20L100 20", thin);
    b.drawing.update([{ id: hidden, hidden: true }]);
    b.drawing.update([{ id: locked, locked: true }]);
    const changes = b.changes();
    b.down([10, 20]);
    b.move([90, 20]);
    expect(isBlack(b.pixel(50, 20))).toBe(true);
    b.up([90, 20]);
    expect(b.drawing.shapes).toHaveLength(2);
    expect(b.changes()).toBe(changes);
  });

  it("without options it reaches 8 drawing units past the edge of a line", () => {
    const halfLineWidth = 2;
    const erasedAt = (y: number) => {
      const b = board(eraserTool());
      b.line("M0 20L100 20", thin);
      b.tap([50, y]);
      return b.ds();
    };
    expect(erasedAt(20 + halfLineWidth + 8 - 1)).toEqual([]);
    expect(erasedAt(20 + halfLineWidth + 8 + 1)).toEqual(["M0 20L100 20"]);
  });

  it("a shape removed in the middle of the drag is not in the delete, and the rest is one undo step", () => {
    const b = board(eraserTool({ radius: 4 }));
    const a = b.line("M0 20L100 20", thin);
    b.line("M0 60L100 60", thin);
    b.down([10, 20]);
    b.move([10, 60]);
    b.drawing.remove([a]);
    b.up([10, 60]);
    expect(b.ds()).toEqual([]);
    b.drawing.undo();
    expect(b.ds()).toEqual(["M0 60L100 60"]);
  });

  it("hits a shape that has been moved, where it is shown", () => {
    const b = board(eraserTool({ radius: 4 }));
    const moved = b.line("M0 0L10 0", thin);
    b.drawing.update([{ id: moved, transform: [1, 0, 0, 1, 20, 50] }]);
    b.tap([0, 0]);
    expect(b.drawing.shapes).toHaveLength(1);
    b.tap([25, 50]);
    expect(b.drawing.shapes).toHaveLength(0);
  });

  it("does not erase a filled path where it is not, though inside its bounding box", () => {
    const b = board(eraserTool({ radius: 4 }));
    b.add("M0 0H100L0 100Z", { fillStyle: "#000000" });
    b.tap([90, 90]);
    expect(b.drawing.shapes).toHaveLength(1);
    b.tap([20, 20]);
    expect(b.drawing.shapes).toHaveLength(0);
  });

  it("removes the whole shape without part, and only the piece it touches with part: true", () => {
    const across = "M100 300L700 300";
    const whole = board(eraserTool());
    whole.line(across, { lineWidth: 4 });
    whole.drag([400, 250], [400, 350]);
    expect(whole.ds()).toEqual([]);

    const part = board(eraserTool({ part: true }));
    part.line(across, { lineWidth: 4 });
    part.drag([400, 250], [400, 350]);
    expect(part.ds()).toHaveLength(2);
    part.drawing.tool = eraserTool({ part: false });
    part.drag([200, 250], [200, 350]);
    expect(part.ds()).toHaveLength(1);
  });
});

describe("eraserTool speed", () => {
  it("even when tracing 2000 shapes (a drawing near the limit), a typical move fits in a 16ms frame", () => {
    const b = board(eraserTool({ radius: 4 }));
    for (let i = 0; i < 2000; i++) {
      const x = (i % 50) * 8;
      const y = Math.floor(i / 50) * 8;
      b.line(`M${x} ${y}L${x + 6} ${y + 3}L${x + 2} ${y + 7}`, { lineWidth: 2 });
    }
    const WARM_UP = 10;
    const MOVES = 100;
    const { median, p95, report } = bestOfRounds("shapes", 3, MOVE_LIMITS, () => {
      b.down([0, 0]);
      const times: number[] = [];
      for (let i = 1; i <= WARM_UP + MOVES; i++) {
        const t = performance.now();
        b.move([i * 4, i * 3]);
        if (i > WARM_UP) times.push(performance.now() - t);
      }
      b.drawing.cancel();
      return times;
    });
    console.log(`eraser move: ${report}`);
    expect(p95).toBeLessThan(MOVE_LIMITS.p95);
    expect(median).toBeLessThan(MOVE_LIMITS.median);
    expect(b.drawing.shapes).toHaveLength(2000);
  });
});

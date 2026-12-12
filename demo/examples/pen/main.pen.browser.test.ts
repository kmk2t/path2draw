import { draw, penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { frames } from "../../testing/page.ts";
import { inkAt } from "../../testing/pen-pixels.ts";
import { BAD_RATIO_LIMIT, compare, readRaster, svgRaster } from "../../testing/pixels.ts";
import { setupDrawing } from "../../testing/ui.ts";

const INK = "#e00000";
const LINE_WIDTH = 24;

const setup = () =>
  setupDrawing((canvas, options) =>
    draw(canvas, { ...options, tool: penTool({ strokeStyle: INK, lineWidth: LINE_WIDTH }) }),
  );

// setupDrawing shows the 800 by 600 drawing at 400 by 300, from (20, 30)
function tap(canvas: HTMLCanvasElement, x: number, y: number): void {
  for (const type of ["pointerdown", "pointerup"]) {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
      }),
    );
  }
}

describe("penTool: a tap", () => {
  it("shows a dot on the canvas, at the point that was tapped", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    await frames();
    expect(drawing.paths.length).toBe(1);
    const k = canvas.width / 800;
    const inside = inkAt(canvas, 300, 200, 20);
    const area = Math.PI * (LINE_WIDTH / 2) ** 2 * k * k;
    expect(inside).toBeGreaterThan(area * 0.7);
    expect(inside).toBeLessThan(area * 1.3);
    expect(inkAt(canvas, 100, 100, 20)).toBe(0);
  });

  it("is the same picture as toSVG()", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    tap(canvas, 520.5, 410.25);
    await frames();
    expect(drawing.paths.length).toBe(2);
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const shown = readRaster(ctx, canvas.width, canvas.height);
    const { ratio, message } = await compare(
      "tap.canvas-vs-svg",
      await svgRaster(drawing.toSVG(), canvas.width, canvas.height),
      shown,
    );
    expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
    expect(inkAt(canvas, 520.5, 410.25, 20)).toBeGreaterThan(0);
  });

  it("goes away with undo, and comes back with redo", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    await frames();
    expect(inkAt(canvas, 300, 200, 20)).toBeGreaterThan(0);
    drawing.undo();
    await frames();
    expect(inkAt(canvas, 300, 200, 20)).toBe(0);
    drawing.redo();
    await frames();
    expect(inkAt(canvas, 300, 200, 20)).toBeGreaterThan(0);
  });
});

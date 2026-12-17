import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { paperBox } from "../../testing/paper.ts";

const overlap = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

const SKETCH: DrawingAppOptions = {
  width: 1280,
  height: 960,
  scrollBeyond: { width: 1280, height: 960 },
  layers: false,
  export: false,
};

async function open(options: DrawingAppOptions, width: number, height: number) {
  const mounted = setup(options, width, height);
  await frames();
  const bar = mounted.part(".p2d-zoom")!;
  const stage = mounted.part(".p2d-app-stage")!;
  return { ...mounted, bar, stage };
}

describe("the zoom bar and the paper at 100%", () => {
  for (const [name, options] of [
    ["a paper of 1280 × 960", SKETCH],
    ["a paper of 1280 × 960 with the layers open", { ...SKETCH, layers: true }],
    ["a paper of 1200 × 800", { width: 1200, height: 800 }],
    ["a paper of 1200 × 800 with the layers closed", { width: 1200, height: 800, layers: false }],
  ] as const) {
    it(`does not cover ${name} in a room of 1280 × 800`, async () => {
      const { canvas, bar } = await open(options, 1280, 800);
      expect(overlap(bar.getBoundingClientRect(), paperBox(canvas))).toBe(false);
    });
  }

  it("stays 8px from the bottom and right of the room, not of the paper", async () => {
    const { bar, stage } = await open(SKETCH, 1280, 800);
    const b = bar.getBoundingClientRect();
    const r = stage.getBoundingClientRect();
    expect(Math.abs(r.bottom - b.bottom - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.right - b.right - 8)).toBeLessThanOrEqual(1);
  });

  it("is under the paper, which is shown whole in the room above it", async () => {
    const { canvas, bar, stage } = await open(SKETCH, 1280, 800);
    const paper = paperBox(canvas);
    const room = stage.getBoundingClientRect();
    expect(bar.getBoundingClientRect().top).toBeGreaterThanOrEqual(paper.bottom);
    expect(paper.top).toBeGreaterThanOrEqual(room.top - 0.5);
    expect(paper.left).toBeGreaterThanOrEqual(room.left - 0.5);
    expect(paper.right).toBeLessThanOrEqual(room.right + 0.5);
  });

  for (const [name, options, width, height] of [
    ["where the margin holds the bar already", { width: 1200, height: 800 }, 1280, 800],
    ["of a paper that fills the room", {}, 1280, 800],
    ["of a narrow room, where the bar is at the top", SKETCH, 390, 844],
  ] as const) {
    it(`takes no room from the paper ${name}`, async () => {
      const { canvas, stage } = await open(options, width, height);
      expect(canvas.getBoundingClientRect().height).toBeCloseTo(
        stage.getBoundingClientRect().height,
        1,
      );
    });
  }

  it("is clear of the paper again when the view is put back after zooming", async () => {
    const { app, canvas, bar } = await open(SKETCH, 1280, 800);
    app.drawing.changeCanvas({ zoom: 2 });
    await frames();
    app.drawing.changeCanvas({ reset: true });
    await frames();
    expect(overlap(bar.getBoundingClientRect(), paperBox(canvas))).toBe(false);
  });
});

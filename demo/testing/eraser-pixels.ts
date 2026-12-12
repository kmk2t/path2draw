// Pixel comparisons for the tests of the part eraser.
import { expect } from "vitest";
import { type Board, HEIGHT, WIDTH } from "./eraser-board.ts";
import { BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "./pixels.ts";
import { CHANNEL_THRESHOLD } from "./render/diff.ts";

// The pixels where a test looks, worked out once for each `where` (a test compares the same pixels several times)
const masks = new WeakMap<(x: number, y: number) => boolean, Uint8Array>();
function maskOf(where: (x: number, y: number) => boolean, width: number, height: number) {
  let mask = masks.get(where);
  if (mask?.length !== width * height) {
    mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) mask[y * width + x] = where(x, y) ? 1 : 0;
    }
    masks.set(where, mask);
  }
  return mask;
}

/** How many pixels of `where` differ by more than `threshold` in a channel. */
export function changed(
  a: ImageData,
  b: ImageData,
  where: (x: number, y: number) => boolean,
  threshold = CHANNEL_THRESHOLD,
): number {
  const mask = maskOf(where, a.width, a.height);
  let n = 0;
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    const r = Math.abs((a.data[i] as number) - (b.data[i] as number));
    const g = Math.abs((a.data[i + 1] as number) - (b.data[i + 1] as number));
    const bl = Math.abs((a.data[i + 2] as number) - (b.data[i + 2] as number));
    if (Math.max(r, g, bl) > threshold) n++;
  }
  return n;
}

// Math.hypot only near the edge of the distance: the squares decide the rest the same way
export const awayFrom =
  (distance: number, ...points: [number, number][]) =>
  (x: number, y: number): boolean =>
    points.every(([px, py]) => {
      const squared = (x - px) ** 2 + (y - py) ** 2;
      if (squared > (distance + 1) ** 2) return true;
      if (squared < (distance - 1) ** 2) return false;
      return Math.hypot(x - px, y - py) > distance;
    });

/** The canvas shows what `toSVG` says. */
export async function expectSameAsSvg(name: string, b: Board) {
  b.drawing.redraw();
  const onCanvas = readRaster(b.canvas.getContext("2d") as CanvasRenderingContext2D, WIDTH, HEIGHT);
  const url = URL.createObjectURL(new Blob([b.drawing.toSVG()], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ctx } = newCanvas(WIDTH, HEIGHT);
    ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
    const { ratio, message } = await compare(name, readRaster(ctx, WIDTH, HEIGHT), onCanvas);
    expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
  } finally {
    URL.revokeObjectURL(url);
  }
}

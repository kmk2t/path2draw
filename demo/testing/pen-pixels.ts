// Pixels and saved shapes of a drawing, for the tests of the pen and tools pages (public entries only).
import type { Drawing } from "path2draw";

const WIDTH = 800;

/** The number of strongly red pixels (the ink `#e00000`) within `radius` drawing units of (x, y). */
export function inkAt(canvas: HTMLCanvasElement, x: number, y: number, radius: number): number {
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const k = canvas.width / WIDTH;
  const r = Math.ceil(radius * k);
  const { data } = ctx.getImageData(Math.round(x * k) - r, Math.round(y * k) - r, 2 * r, 2 * r);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i] as number) > 180 && (data[i + 1] as number) < 80) n++;
  }
  return n;
}

/** The color of the pixel at (x, y) of an 800 wide drawing, after a redraw. */
export function pixelAt(
  drawing: Drawing,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
): [number, number, number, number] {
  drawing.redraw();
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const k = canvas.width / WIDTH;
  const { data } = ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1);
  return [data[0] as number, data[1] as number, data[2] as number, data[3] as number];
}

export const isWhiteRgb = (rgb: readonly number[]): boolean =>
  rgb.slice(0, 3).every((v) => v > 235);
export const isBlueRgb = ([r, , b]: readonly number[]): boolean =>
  (b as number) - (r as number) > 100;

/** The shapes of a saved drawing (`JSON.stringify(drawing)`), in the order they were added. */
export const shapesOf = (drawing: Drawing) =>
  Object.values(
    (
      JSON.parse(JSON.stringify(drawing)) as {
        shapes: Record<string, { type: string; d?: string; style?: Record<string, unknown> }>;
      }
    ).shapes,
  );

import type { Bounds } from "../core/bounds.ts";
import { createSurface, type Surface } from "../pointer/internals.ts";
import type { Stage } from "./stages.ts";

type Context = Surface["ctx"] | CanvasRenderingContext2D;
type Paint = (to: Context) => void;

/** The canvases in use, kept for the next frame. */
const surfaces: Surface[] = [];
let used = 0;

function surface(width: number, height: number): Surface {
  surfaces[used] ??= createSurface(1, 1);
  const kept = surfaces[used++] as Surface;
  // A new size clears it
  kept.canvas.width = width;
  kept.canvas.height = height;
  return kept;
}

/** From where to where of the box a canvas of `size` pixels shows, in whole pixels, and `beside` more. */
function shownSpan(from: number, to: number, size: number, beside: number): [number, number] {
  const start = Math.floor(Math.max(from, -beside));
  return [start, Math.ceil(Math.min(to, size + beside)) - start];
}

type Copies = Extract<Stage, { readonly copies: unknown }>["copies"];

function drawCopies(to: Context, paint: Paint, { x, y, width, height }: Bounds, copies: Copies) {
  const { a, d, e, f } = to.getTransform();
  const reach = Math.ceil(Math.max(...copies.map(({ dx }) => Math.abs(dx))) * a);
  const [left, across] = shownSpan(x * a + e, (x + width) * a + e, to.canvas.width, reach);
  const [top, down] = shownSpan(y * d + f, (y + height) * d + f, to.canvas.height, 0);
  if (across <= 0 || down <= 0) return;
  const picture = surface(across, down);
  picture.ctx.setTransform(a, 0, 0, d, e - left, f - top);
  paint(picture.ctx);
  for (const { dx, color, opacity = 1, band } of copies) {
    let { canvas } = picture;
    if (color) {
      const tinted = surface(across, down);
      tinted.ctx.drawImage(canvas, 0, 0);
      tinted.ctx.globalCompositeOperation = "source-in";
      tinted.ctx.fillStyle = color;
      tinted.ctx.fillRect(0, 0, across, down);
      ({ canvas } = tinted);
    }
    to.save();
    to.resetTransform();
    if (band) {
      // Whole pixels: an edge within one would show as a line
      const [from, end] = [band[0], band[0] + band[1]].map((at) => Math.round((y + at) * d + f));
      to.beginPath();
      to.rect(0, from as number, to.canvas.width, (end as number) - (from as number));
      to.clip();
    }
    to.globalAlpha = opacity;
    to.drawImage(canvas, left + Math.round(dx * a), top);
    to.restore();
  }
}

/** How much the picture is blurred before a square takes the color in its middle, in sizes of the square. */
export const BLUR_OF_A_SQUARE = 0.35;

function drawBlocks(to: Context, paint: Paint, { x, y, width, height }: Bounds, size: number) {
  /** The pixels of a square while its color is worked out: an odd number, so that one is in the middle */
  const PIXELS = 5;
  const { a, d, e, f } = to.getTransform();
  const shown = (from: number, length: number, scale: number, offset: number, pixels: number) => {
    const first = Math.max(0, Math.floor((-offset / scale - from) / size));
    const end = Math.min(
      Math.ceil(length / size),
      Math.ceil(((pixels - offset) / scale - from) / size),
    );
    return [first, end - first] as const;
  };
  const [column, columns] = shown(x, width, a, e, to.canvas.width);
  const [row, rows] = shown(y, height, d, f, to.canvas.height);
  if (columns <= 0 || rows <= 0) return;
  const [left, top] = [x + column * size, y + row * size];
  // One square more on each side, for the blur
  const sizeWithEdge = [(columns + 2) * PIXELS, (rows + 2) * PIXELS] as const;
  let small = surface(...sizeWithEdge);
  const scale = PIXELS / size;
  small.ctx.setTransform(scale, 0, 0, scale, PIXELS - left * scale, PIXELS - top * scale);
  paint(small.ctx);
  for (const axis of [1, 0]) {
    const sharp = small.canvas;
    small = surface(...sizeWithEdge);
    small.ctx.globalCompositeOperation = "lighter";
    for (let k = -6; k <= 6; k++) {
      const by = (k * BLUR_OF_A_SQUARE * PIXELS) / 2;
      small.ctx.globalAlpha = Math.exp((k * k) / -8) / 5;
      small.ctx.drawImage(sharp, axis * by, (1 - axis) * by);
    }
  }
  const squares = surface(columns, rows);
  squares.ctx.imageSmoothingEnabled = false;
  const inside = [PIXELS, PIXELS, columns * PIXELS, rows * PIXELS] as const;
  squares.ctx.drawImage(small.canvas, ...inside, 0, 0, columns, rows);
  to.save();
  to.imageSmoothingEnabled = false;
  to.drawImage(squares.canvas, left, top, columns * size, rows * size);
  to.restore();
}

/** A stage, and the box in which the picture is after it */
export interface PlacedStage {
  readonly stage: Stage;
  readonly box: Bounds;
}

/** Draws on `to` what `paint` draws, after all stages. The transform of `to` may move and scale, and not turn. */
export function drawThrough(to: Context, stages: readonly PlacedStage[], paint: Paint): void {
  const last = stages.at(-1);
  if (!last) {
    paint(to);
    return;
  }
  const before: Paint = (layer) => drawThrough(layer, stages.slice(0, -1), paint);
  const inUse = used;
  if ("copies" in last.stage) drawCopies(to, before, last.box, last.stage.copies);
  else drawBlocks(to, before, last.box, last.stage.blocks);
  used = inUse;
}

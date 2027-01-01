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

function drawBlocks(
  to: Context,
  paint: Paint,
  { x, y, width, height }: Bounds,
  size: number,
  isFiltered: boolean,
) {
  /** The pixels of a square while its color is worked out: an odd number, so that one is in the middle */
  const PIXELS = 5;
  /**
   * The blur: each time the mean of the picture a little to both sides, together as wide as
   * `BLUR_OF_A_SQUARE`. With more copies, each fainter, the colors get pale, as a canvas rounds them.
   */
  const HALVES = [1, 1, 0.5, 0.5];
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
  if (!isFiltered) paint(small.ctx);
  else {
    // The pixels of `small` are too coarse for the bands and squares in the picture
    const zoom = Math.max(a, scale);
    const inFull = surface(
      Math.ceil((sizeWithEdge[0] / scale) * zoom),
      Math.ceil((sizeWithEdge[1] / scale) * zoom),
    );
    const edge = PIXELS / scale;
    inFull.ctx.setTransform(zoom, 0, 0, zoom, (edge - left) * zoom, (edge - top) * zoom);
    paint(inFull.ctx);
    small.ctx.setTransform(scale / zoom, 0, 0, scale / zoom, 0, 0);
    small.ctx.imageSmoothingQuality = "high";
    small.ctx.drawImage(inFull.canvas, 0, 0);
  }
  for (const axis of [1, 0]) {
    for (const by of HALVES) {
      const sharp = small.canvas;
      small = surface(...sizeWithEdge);
      small.ctx.globalCompositeOperation = "lighter";
      small.ctx.globalAlpha = 0.5;
      for (const shift of [-by, by]) small.ctx.drawImage(sharp, axis * shift, (1 - axis) * shift);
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

/**
 * Draws on `to` what `paint` draws, after all stages. The transform of `to` may move and scale, and not
 * turn. `isFiltered` says that there are stages in what `paint` draws too.
 */
export function drawThrough(
  to: Context,
  stages: readonly PlacedStage[],
  paint: Paint,
  isFiltered = false,
): void {
  const last = stages.at(-1);
  if (!last) {
    paint(to);
    return;
  }
  const before: Paint = (layer) => drawThrough(layer, stages.slice(0, -1), paint, isFiltered);
  const inUse = used;
  if ("copies" in last.stage) drawCopies(to, before, last.box, last.stage.copies);
  else drawBlocks(to, before, last.box, last.stage.blocks, isFiltered || stages.length > 1);
  used = inUse;
}

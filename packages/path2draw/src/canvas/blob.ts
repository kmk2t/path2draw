import { exportBox } from "../core/drawn-bounds.ts";
import type { Scene } from "../core/types.ts";
import { clearScene, drawShapes } from "./draw.ts";
import { createImageStore } from "./images.ts";

/** What `toBlob` takes. The names follow `canvas.toBlob`. */
export interface RenderToBlobOptions {
  /** Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG */
  type?: string;
  /** 0 to 1. Affects only lossy formats such as JPEG and WebP */
  quality?: number;
  /** Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1. An image of over 16,777,216 pixels, or over 16,384 pixels on a side, is made smaller by lowering the scale until it fits */
  scale?: number;
  /** Called after the background and before the shapes, with the context in drawing units. Its state is restored afterwards */
  beforeDraw?(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void;
}

type Surface =
  | { kind: "offscreen"; canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D }
  | { kind: "dom"; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

function createSurface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas === "function") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) return { kind: "offscreen", canvas, ctx };
  }
  if (typeof document === "object" && typeof document.createElement === "function") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) return { kind: "dom", canvas, ctx };
  }
  throw new Error("renderToBlob needs OffscreenCanvas or a DOM canvas");
}

const MAX_PIXELS = 16_777_216;
const MAX_SIDE = 16_384;

/**
 * The size in pixels of the image of a drawing of `width` × `height` at `scale`: the size times the scale, rounded.
 * What browsers can draw is limited to 16,777,216 pixels and 16,384 pixels on a side, so the scale is lowered until it fits.
 */
export function fitPixels(
  width: number,
  height: number,
  scale: number,
): { width: number; height: number } {
  const fits = (w: number, h: number) => w <= MAX_SIDE && h <= MAX_SIDE && w * h <= MAX_PIXELS;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (fits(w, h)) return { width: w, height: h };
  const lowered = Math.min(
    scale,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  // Rounded down, so that rounding cannot take it over a limit
  return {
    width: Math.max(1, Math.floor(width * lowered)),
    height: Math.max(1, Math.floor(height * lowered)),
  };
}

/**
 * Draws `scene` onto its own canvas as `drawScene` does, with `beforeDraw` between the background and the shapes, and turns it into a `Blob`.
 * Uses `OffscreenCanvas` if available, otherwise `document.createElement("canvas")`.
 * Rejects with `RangeError` if `scale` is not a positive finite number.
 */
export async function renderToBlob(scene: Scene, options: RenderToBlobOptions = {}): Promise<Blob> {
  const { type = "image/png", quality, scale = 1, beforeDraw } = options;
  if (typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0) {
    throw new RangeError("scale must be a positive finite number");
  }
  const box = exportBox(scene);
  const { width, height } = fitPixels(box.width, box.height, scale);
  const images = createImageStore();
  await images.ready(scene);
  const surface = createSurface(width, height);
  surface.ctx.scale(width / box.width, height / box.height);
  if (box.x || box.y) surface.ctx.translate(-box.x, -box.y);
  clearScene(surface.ctx, scene, box);
  if (beforeDraw) {
    surface.ctx.save();
    beforeDraw(surface.ctx);
    surface.ctx.restore();
  }
  drawShapes(surface.ctx, scene, { images });
  if (surface.kind === "offscreen") {
    return surface.canvas.convertToBlob({ type, quality });
  }
  const { canvas } = surface;
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("the canvas could not be encoded"))),
      type,
      quality,
    );
  });
}

import type { Scene } from "../core/types.ts";
import { clearScene, drawShapes } from "./draw.ts";

/** What `toBlob` takes. The names follow `canvas.toBlob`. */
export interface RenderToBlobOptions {
  /** Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG */
  type?: string;
  /** 0 to 1. Affects only lossy formats such as JPEG and WebP */
  quality?: number;
  /** Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1 */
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
  const width = Math.max(1, Math.round(scene.width * scale));
  const height = Math.max(1, Math.round(scene.height * scale));
  const surface = createSurface(width, height);
  surface.ctx.scale(width / scene.width, height / scene.height);
  clearScene(surface.ctx, scene);
  if (beforeDraw) {
    surface.ctx.save();
    beforeDraw(surface.ctx);
    surface.ctx.restore();
  }
  drawShapes(surface.ctx, scene);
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

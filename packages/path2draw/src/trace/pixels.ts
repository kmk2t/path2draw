import type { Pixels } from "../wasm/trace-module.ts";

const MOST_PIXELS_ALONG = 2048;
export const MOST_PIXELS_ALONG_DRAWINGS = 1280;

function sizeOf(image: object): [width: number, height: number] {
  const sizes = image as Record<string, unknown>;
  for (const [across, down] of [
    ["naturalWidth", "naturalHeight"],
    ["videoWidth", "videoHeight"],
    ["displayWidth", "displayHeight"],
    ["width", "height"],
  ] as const) {
    const [width, height] = [sizes[across], sizes[down]];
    if (typeof width === "number" && typeof height === "number" && width > 0 && height > 0) {
      return [width, height];
    }
  }
  throw new Error("traceImage: the image has no size. Wait until it has loaded (img.decode())");
}

function context(width: number, height: number) {
  const canvas =
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement("canvas"), { width, height });
  const settings = { willReadFrequently: true };
  const ctx = canvas.getContext("2d", settings) as OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("traceImage: the browser has no 2d canvas to read the image from");
  return ctx;
}

export function canvasOf(width: number, height: number) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("traceImage: the browser has no 2d canvas to make the image on");
  return { canvas, ctx };
}

export function readPixels(
  image: unknown,
  mostPixelsAlong = MOST_PIXELS_ALONG,
): { pixels: Pixels; scale: number } {
  if (typeof image !== "object" || image === null) {
    throw new TypeError("traceImage: pass an image that has loaded, or a canvas");
  }
  const [fullWidth, fullHeight] = sizeOf(image);
  const scale = Math.max(1, Math.max(fullWidth, fullHeight) / mostPixelsAlong);
  const width = Math.max(1, Math.round(fullWidth / scale));
  const height = Math.max(1, Math.round(fullHeight / scale));
  const ctx = context(width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image as CanvasImageSource, 0, 0, width, height);
  return { pixels: ctx.getImageData(0, 0, width, height), scale };
}

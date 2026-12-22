import { onTestFinished, vi } from "vitest";
import { encoded, paintedCanvas } from "./pictures.ts";
import { type Raster, toRaster } from "./render/diff.ts";

export interface Encoded {
  kind: "offscreen" | "dom";
  type: string | undefined;
  quality: number | undefined;
  raster: Raster;
  pixel(x: number, y: number): number[];
  blob: Blob;
}

/**
 * A test must not wait for the real encoder: Chromium encodes a PNG or a JPEG in the idle time of the
 * page, and gives up waiting for idle time only after 1 s (to start) and 5.7 s more (to finish). A
 * headless page that draws no frame may get no idle time at all, so the same PNG takes 10 ms, 1 s or 6.7 s.
 */
export function encodeAtOnce(): void {
  HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
    const blob = encoded(this, type, quality);
    queueMicrotask(() => callback(blob));
  };
  OffscreenCanvas.prototype.convertToBlob = async function (options) {
    const copy = paintedCanvas(this.width, this.height, (ctx) => ctx.drawImage(this, 0, 0));
    const blob = encoded(copy, options?.type, options?.quality);
    if (!blob) throw new DOMException("the canvas could not be encoded", "EncodingError");
    return blob;
  };
}

export function stubEncoder(): Encoded[] {
  const calls: Encoded[] = [];
  const record = (
    kind: Encoded["kind"],
    canvas: OffscreenCanvas | HTMLCanvasElement,
    type: string | undefined,
    quality: number | undefined,
  ): Blob => {
    const ctx = canvas.getContext("2d") as
      | OffscreenCanvasRenderingContext2D
      | CanvasRenderingContext2D
      | null;
    if (!ctx) throw new Error("the canvas has no 2d context");
    const { width, height } = canvas;
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const blob = new Blob([], { type: type ?? "image/png" });
    calls.push({
      kind,
      type,
      quality,
      raster: toRaster(width, height, rgba),
      pixel: (x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)],
      blob,
    });
    return blob;
  };
  const offscreen = vi
    .spyOn(OffscreenCanvas.prototype, "convertToBlob")
    .mockImplementation(async function (this: OffscreenCanvas, options) {
      return record("offscreen", this, options?.type, options?.quality);
    });
  const dom = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
    type,
    quality,
  ) {
    const blob = record("dom", this, type, quality);
    queueMicrotask(() => callback(blob));
  });
  onTestFinished(() => {
    offscreen.mockRestore();
    dom.mockRestore();
  });
  return calls;
}

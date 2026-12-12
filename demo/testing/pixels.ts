import { commands } from "vitest/browser";
import { BAD_RATIO_LIMIT, diffRaw, type Raster, toRaster } from "./render/diff.ts";

export { absoluteD, nodesOf } from "./path-d.ts";
export { BAD_RATIO_LIMIT };

/**
 * Upper limit on the ratio of differing pixels used to compare arc, ellipse, arcTo, and roundRect (the per-pixel threshold of 32 is the same as for the golden images).
 * Thin curves have many edge pixels, and the difference in how Skia approximates elliptical arcs (about 0.5px) alone
 * yields 0.55% even between the browser's own ctx.ellipse and the same ellipse drawn as a 2000-point polyline.
 * Mistakes such as a shape off by 1px, a wrong radius, or a reversed direction come to 10% or more, so 1.5% tells them apart.
 */
export const ARC_BAD_RATIO_LIMIT = 0.015;

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("could not create a 2d context");
  return { canvas, ctx };
}

export function readRaster(ctx: CanvasRenderingContext2D, width: number, height: number): Raster {
  return toRaster(width, height, ctx.getImageData(0, 0, width, height).data);
}

/** Decodes a PNG (URL) in the browser and turns it into a Raster. */
export async function loadRaster(url: string): Promise<Raster> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none" });
  const { ctx } = newCanvas(bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  return readRaster(ctx, bmp.width, bmp.height);
}

export async function svgRaster(svg: string, width: number, height: number): Promise<Raster> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const { ctx } = newCanvas(width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return readRaster(ctx, width, height);
}

declare module "vitest" {
  export interface ProvidedContext {
    updateGolden: boolean;
  }
}

/** Writes a canvas as a PNG to `file` (a path from the folder of the package). */
export async function writePng(file: string, canvas: HTMLCanvasElement): Promise<void> {
  await commands.writeFile(file, canvas.toDataURL("image/png").split(",")[1] as string, "base64");
}

/** Checks the difference. If it exceeds the threshold, writes a diff image to `__diff__/` and returns a string for the message. */
export async function compare(
  name: string,
  a: Raster,
  b: Raster,
  limit = BAD_RATIO_LIMIT,
): Promise<{ ratio: number; message: string }> {
  const d = diffRaw(a, b);
  let note = "";
  if (d.ratio >= limit) {
    const { canvas, ctx } = newCanvas(a.width, a.height);
    const img = ctx.createImageData(a.width, a.height);
    img.data.set(d.mask);
    ctx.putImageData(img, 0, 0);
    const file = `__diff__/browser.${name}.png`;
    try {
      await writePng(file, canvas);
      note = `. Diff image: ${file}`;
    } catch {
      note = " (could not write the diff image)";
    }
  }
  return {
    ratio: d.ratio,
    message: `${name}: pixels with diff>32: ${d.bad}/${d.total} (max diff ${d.maxDelta})${note}`,
  };
}

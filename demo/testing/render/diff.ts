// Pixel comparison that depends on neither Node nor the browser.

export const CHANNEL_THRESHOLD = 32;
/** Counts as a match if the fraction of pixels with a difference > 32 is below this (0.5%) */
export const BAD_RATIO_LIMIT = 0.005;

export interface Raster {
  width: number;
  height: number;
  /** RGBA. Composited over white (so that color differences of transparent pixels are not compared) */
  data: Uint8ClampedArray;
}

function overWhite(rgba: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = (rgba[i + 3] as number) / 255;
    for (let k = 0; k < 3; k++)
      out[i + k] = Math.round((rgba[i + k] as number) * a + 255 * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

export function toRaster(width: number, height: number, rgba: ArrayLike<number>): Raster {
  return { width, height, data: overWhite(rgba) };
}

export interface RawDiff {
  bad: number;
  total: number;
  ratio: number;
  maxDelta: number;
  /** RGBA with differing pixels in red and everything else faded */
  mask: Uint8ClampedArray;
}

export function diffRaw(a: Raster, b: Raster): RawDiff {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`size mismatch: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  }
  const total = a.width * a.height;
  const mask = new Uint8ClampedArray(total * 4);
  let bad = 0;
  let maxDelta = 0;
  for (let p = 0; p < total; p++) {
    const i = p * 4;
    let d = 0;
    for (let k = 0; k < 3; k++)
      d = Math.max(d, Math.abs((a.data[i + k] as number) - (b.data[i + k] as number)));
    maxDelta = Math.max(maxDelta, d);
    const isBad = d > CHANNEL_THRESHOLD;
    if (isBad) bad++;
    const gray = Math.round(
      ((a.data[i] as number) + (a.data[i + 1] as number) + (a.data[i + 2] as number)) / 3,
    );
    const faded = 255 - Math.round((255 - gray) * 0.3);
    mask[i] = isBad ? 255 : faded;
    mask[i + 1] = isBad ? 0 : faded;
    mask[i + 2] = isBad ? 0 : faded;
    mask[i + 3] = 255;
  }
  return { bad, total, ratio: bad / total, maxDelta, mask };
}

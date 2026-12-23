import type { Color, Pause, Pixels } from "./ink.ts";
import { convexHull, type Dot, isInsideHull, partsOf } from "./morph.ts";

export interface Field {
  readonly width: number;
  readonly height: number;
  /** RGB of each pixel, with the paper under it made white */
  readonly even: Uint8ClampedArray;
  /** OKLab of `even`: paper is near L = 1, a = b = 0 */
  readonly L: Float32Array;
  readonly a: Float32Array;
  readonly b: Float32Array;
  /** 1 where the pixel is off the sheet of paper (the desk) */
  readonly outside: Uint8Array;
}

interface Surface {
  readonly size: number;
  readonly columns: number;
  readonly rows: number;
  readonly colors: Float32Array;
  readonly isOutside: Uint8Array;
}

const TILES_ALONG = 128;
const SMALLEST_TILE = 8;
const PAPER_SHARE = 0.75;
/** A tile whose median is darker than this share of its lighter quarter is a gap in a filling */
const MOSTLY_PAPER = 0.8;
/** How far the weakest channel of a tile may fall behind the strongest, as against the paper */
const SAME_TINT = 0.2;
/** A tile darker than this share of the lightest paper is a deep shadow or a black filling */
const DARKEST_PAPER = 0.4;
/** A run of paper tiles larger than this share of all tiles is a part of the sheet */
const PART_OF_SHEET = 0.02;

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

const lumaOf = (r: number, g: number, b: number) => (r + 2 * g + b) / 4;

function quantile(histogram: Uint16Array, count: number, share: number): number {
  let left = count * share;
  return histogram.findIndex((n) => {
    left -= n;
    return left <= 0;
  });
}

async function measureTiles({ data, width, height }: Pixels, size: number, pause: Pause) {
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const colors = new Float32Array(columns * rows * 3);
  const isMostlyPaper = new Uint8Array(columns * rows);
  const histogram = new Uint16Array(256);
  const lumaAt = (i: number) =>
    lumaOf(data[i] as number, data[i + 1] as number, data[i + 2] as number) | 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [top, bottom] = [row * size, Math.min(height, (row + 1) * size)];
      const [left, right] = [column * size, Math.min(width, (column + 1) * size)];
      const count = (bottom - top) * (right - left);
      histogram.fill(0);
      for (let y = top; y < bottom; y++) {
        for (let i = (y * width + left) * 4; i < (y * width + right) * 4; i += 4) {
          (histogram[lumaAt(i)] as number)++;
        }
      }
      const light = quantile(histogram, count, PAPER_SHARE);
      const tile = row * columns + column;
      isMostlyPaper[tile] = quantile(histogram, count, 0.5) >= light * MOSTLY_PAPER ? 1 : 0;
      let [r, g, b, n] = [0, 0, 0, 0];
      for (let y = top; y < bottom; y++) {
        for (let i = (y * width + left) * 4; i < (y * width + right) * 4; i += 4) {
          if (lumaAt(i) < light) continue;
          r += data[i] as number;
          g += data[i + 1] as number;
          b += data[i + 2] as number;
          n++;
        }
      }
      colors.set([r / n, g / n, b / n], tile * 3);
    }
    await pause();
  }
  return { columns, rows, colors, isMostlyPaper };
}

function* around3x3(tile: number, columns: number, rows: number): Generator<number> {
  const x = tile % columns;
  const y = (tile - x) / columns;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      yield nx < 0 || ny < 0 || nx >= columns || ny >= rows ? -1 : ny * columns + nx;
    }
  }
}

function paperTiles(
  colors: Float32Array,
  isMostlyPaper: Uint8Array,
  columns: number,
  rows: number,
): { paper: Color; isPaper: Uint8Array } {
  const tiles = columns * rows;
  const luma = Float32Array.from({ length: tiles }, (_, t) =>
    lumaOf(colors[t * 3] as number, colors[t * 3 + 1] as number, colors[t * 3 + 2] as number),
  );
  const brightest = Array.from(luma.keys())
    .sort((p, q) => (luma[q] as number) - (luma[p] as number))
    .slice(0, Math.max(1, Math.round(tiles / 10)));
  const paper = [0, 1, 2].map(
    (c) => brightest.reduce((sum, t) => sum + (colors[t * 3 + c] as number), 0) / brightest.length,
  ) as unknown as Color;

  const isLikePaper = new Uint8Array(tiles);
  for (let t = 0; t < tiles; t++) {
    if (!isMostlyPaper[t]) continue;
    const shares = paper.map((own, c) => (colors[t * 3 + c] as number) / Math.max(1, own));
    const strongest = Math.max(...shares);
    const tint = 1 - Math.min(...shares) / (strongest || 1);
    if (tint < SAME_TINT && strongest >= DARKEST_PAPER) isLikePaper[t] = 1;
  }
  const LEAST_PAPER_AROUND = 5;
  const isPaper = new Uint8Array(tiles);
  for (let t = 0; t < tiles; t++) {
    if (!isLikePaper[t]) continue;
    let alike = 0;
    for (const near of around3x3(t, columns, rows)) if (near < 0 || isLikePaper[near]) alike++;
    if (alike >= LEAST_PAPER_AROUND) isPaper[t] = 1;
  }
  return { paper, isPaper };
}

async function offTheSheet(
  isPaper: Uint8Array,
  columns: number,
  rows: number,
  pause: Pause,
): Promise<Uint8Array> {
  const tiles = columns * rows;
  const sheet = await partsOf(isPaper, columns, rows, pause);
  const largest = Math.max(...sheet.sizes.slice(1));
  const corners: Dot[] = [];
  for (let t = 0; t < tiles; t++) {
    const size = sheet.sizes[sheet.label[t] as number] as number;
    if (!sheet.label[t] || (size !== largest && size < tiles * PART_OF_SHEET)) continue;
    const [x, y] = [t % columns, Math.floor(t / columns)];
    corners.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
  }
  const hull = convexHull(corners);
  const isOff = Uint8Array.from({ length: tiles }, (_, t) =>
    isInsideHull(hull, (t % columns) + 0.5, Math.floor(t / columns) + 0.5) ? 0 : 1,
  );
  return isOff.map((off, t) => {
    if (off) return 1;
    for (const near of around3x3(t, columns, rows)) if (near >= 0 && isOff[near]) return 1;
    return 0;
  });
}

function spreadFromPaper(
  colors: Float32Array,
  isPaper: Uint8Array,
  paper: Color,
  columns: number,
  rows: number,
): Float32Array {
  const known = isPaper.slice();
  const surface = colors.slice();
  let waiting: number[] = [];
  for (let t = 0; t < known.length; t++) if (!known[t]) waiting.push(t);
  while (waiting.length) {
    const filled: [tile: number, r: number, g: number, b: number][] = [];
    const left: number[] = [];
    for (const t of waiting) {
      let [r, g, b, n] = [0, 0, 0, 0];
      for (const near of around3x3(t, columns, rows)) {
        if (near < 0 || !known[near]) continue;
        r += surface[near * 3] as number;
        g += surface[near * 3 + 1] as number;
        b += surface[near * 3 + 2] as number;
        n++;
      }
      if (n) filled.push([t, r / n, g / n, b / n]);
      else left.push(t);
    }
    if (!filled.length) {
      for (const t of left) surface.set(paper, t * 3);
      break;
    }
    for (const [t, r, g, b] of filled) {
      surface.set([r, g, b], t * 3);
      known[t] = 1;
    }
    waiting = left;
  }
  const smooth = new Float32Array(surface.length);
  for (let t = 0; t < known.length; t++) {
    const [x, y] = [t % columns, Math.floor(t / columns)];
    const nears: number[] = [];
    if (x) nears.push(t - 1);
    if (x < columns - 1) nears.push(t + 1);
    if (y) nears.push(t - columns);
    if (y < rows - 1) nears.push(t + columns);
    for (let c = 0; c < 3; c++) {
      const sum = nears.reduce((all, near) => all + (surface[near * 3 + c] as number), 0);
      smooth[t * 3 + c] = (2 * (surface[t * 3 + c] as number) + sum) / (nears.length + 2);
    }
  }
  return smooth;
}

async function surfaceOfPaper(pixels: Pixels, pause: Pause): Promise<Surface> {
  const size = Math.max(
    SMALLEST_TILE,
    Math.round(Math.max(pixels.width, pixels.height) / TILES_ALONG),
  );
  const { columns, rows, colors, isMostlyPaper } = await measureTiles(pixels, size, pause);
  const { paper, isPaper } = paperTiles(colors, isMostlyPaper, columns, rows);
  await pause();
  const isOutside = await offTheSheet(isPaper, columns, rows, pause);
  return {
    size,
    columns,
    rows,
    colors: spreadFromPaper(colors, isPaper, paper, columns, rows),
    isOutside,
  };
}

const flatSurface = ({ width, height }: Pixels, color: Color): Surface => ({
  size: Math.max(width, height),
  columns: 1,
  rows: 1,
  colors: Float32Array.from(color),
  isOutside: new Uint8Array(1),
});

/**
 * Makes the paper white under every pixel, so that shadows, folds and the gray of the paper are
 * gone, and finds what is off the sheet. `flat` is the one color of the ground of a picture that
 * is not a photo.
 */
export async function fieldOf(pixels: Pixels, flat: Color | null, pause: Pause): Promise<Field> {
  const { data, width, height } = pixels;
  const { size, columns, rows, colors, isOutside } = flat
    ? flatSurface(pixels, flat)
    : await surfaceOfPaper(pixels, pause);
  const even = new Uint8ClampedArray(width * height * 3);
  const L = new Float32Array(width * height);
  const a = new Float32Array(width * height);
  const b = new Float32Array(width * height);
  const outside = new Uint8Array(width * height);
  const line = new Float32Array((columns + 1) * 3);
  const linear = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const down = Math.max(0, Math.min(rows - 1, (y + 0.5) / size - 0.5));
    const above = Math.floor(down);
    const under = Math.min(rows - 1, above + 1);
    for (let c = 0; c <= columns; c++) {
      const column = Math.min(c, columns - 1);
      for (let k = 0; k < 3; k++) {
        const p = colors[(above * columns + column) * 3 + k] as number;
        const q = colors[(under * columns + column) * 3 + k] as number;
        line[c * 3 + k] = p + (q - p) * (down - above);
      }
    }
    const tileRow = Math.min(rows - 1, Math.floor(y / size)) * columns;
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const across = Math.max(0, (x + 0.5) / size - 0.5);
      const first = across | 0;
      const part = across - first;
      for (let k = 0; k < 3; k++) {
        const p = line[first * 3 + k] as number;
        const paper = p + ((line[(first + 1) * 3 + k] as number) - p) * part;
        even[at * 3 + k] = ((data[at * 4 + k] as number) * 255) / Math.max(1, paper);
        linear[k] = LINEAR[even[at * 3 + k] as number] as number;
      }
      const [r, g, bl] = linear as [number, number, number];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
      L[at] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
      a[at] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
      b[at] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
      outside[at] = isOutside[tileRow + Math.min(columns - 1, Math.floor(x / size))] as number;
    }
    await pause();
  }
  return { width, height, even, L, a, b, outside };
}

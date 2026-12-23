export interface Pixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** How much each pixel differs from the background (0 to 255). It is ink from `threshold` on. */
export interface Ink {
  readonly level: Uint8Array;
  readonly threshold: number;
}

/** Called between rows: gives control back to the page when it is time to. */
export type Pause = () => Promise<void> | undefined;

type Color = readonly [r: number, g: number, b: number];

const LEAST_CONTRAST = 24;

/** Lays the pixels that are not opaque over white, or over black when what is drawn is all light. */
function layOnBackdrop({ data }: Pixels): void {
  const SHARE_OF_DARK = 0.05;
  const LIGHT = 170;
  let seen = 0;
  let dark = 0;
  let opaque = true;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] as number;
    if (alpha < 255) opaque = false;
    if (alpha < 128) continue;
    seen++;
    if (Math.min(data[i] as number, data[i + 1] as number, data[i + 2] as number) < LIGHT) dark++;
  }
  if (opaque) return;
  const backdrop = dark < seen * SHARE_OF_DARK ? 0 : 255;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (data[i + 3] as number) / 255;
    if (alpha === 1) continue;
    for (let c = i; c < i + 3; c++) {
      data[c] = (data[c] as number) * alpha + backdrop * (1 - alpha);
    }
  }
}

const apartFrom = (data: Uint8ClampedArray, i: number, [r, g, b]: Color): number =>
  Math.max(
    Math.abs((data[i] as number) - r),
    Math.abs((data[i + 1] as number) - g),
    Math.abs((data[i + 2] as number) - b),
  );

/** The color of most of the border, when that is one flat color (a logo, not a photo). */
function flatBorder({ data, width, height }: Pixels): Color | null {
  const FLAT_SHARE = 0.6;
  const SAME_COLOR = 4;
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  const counts = new Map<number, number>();
  let most = 0;
  let color: Color = [255, 255, 255];
  for (const at of border) {
    const i = at * 4;
    const [r, g, b] = [data[i] as number, data[i + 1] as number, data[i + 2] as number];
    const key = (r << 16) | (g << 8) | b;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count > most) {
      most = count;
      color = [r, g, b];
    }
  }
  const same = border.filter((at) => apartFrom(data, at * 4, color) <= SAME_COLOR).length;
  return same >= border.length * FLAT_SHARE ? color : null;
}

/** Otsu's method: the level that splits the histogram into the two halves that are most apart. */
function splitLevel(histogram: Uint32Array): number {
  let total = 0;
  let sum = 0;
  histogram.forEach((count, v) => {
    total += count;
    sum += v * count;
  });
  let below = 0;
  let sumBelow = 0;
  let best = 0;
  let from = 0;
  let to = 0;
  histogram.forEach((count, v) => {
    below += count;
    sumBelow += v * count;
    if (!below || below === total) return;
    const apart = sumBelow / below - (sum - sumBelow) / (total - below);
    const between = below * (total - below) * apart * apart;
    if (between > best) {
      best = between;
      from = v;
    }
    if (between === best) to = v;
  });
  return (from + to + 1) / 2;
}

async function inkOnFlat(pixels: Pixels, color: Color, pause: Pause): Promise<Ink | null> {
  const { data, width, height } = pixels;
  const level = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    for (let at = y * width; at < (y + 1) * width; at++) {
      const apart = apartFrom(data, at * 4, color);
      level[at] = apart;
      (histogram[apart] as number)++;
    }
    await pause();
  }
  if (histogram.findLastIndex((count) => count > 0) < LEAST_CONTRAST) return null;
  return { level, threshold: Math.max(splitLevel(histogram), LEAST_CONTRAST / 2) };
}

/** Brightness, smoothed over 3 × 3 pixels. Mostly the darkest channel: ink of any color is dark there. */
async function brightness({ data, width, height }: Pixels, pause: Pause): Promise<Uint8Array> {
  const raw = new Uint8Array(width * height);
  for (let at = 0, i = 0; at < raw.length; at++, i += 4) {
    const r = data[i] as number;
    const g = data[i + 1] as number;
    const b = data[i + 2] as number;
    const darkest = Math.min(r, g, b);
    raw[at] = (2 * darkest + r + 2 * g + b + 3) / 6;
  }
  await pause();
  const across = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const left = raw[row + (x ? x - 1 : 0)] as number;
      const right = raw[row + (x < width - 1 ? x + 1 : x)] as number;
      across[row + x] = left + 2 * (raw[row + x] as number) + right;
    }
    await pause();
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const above = y ? row - width : row;
    const under = y < height - 1 ? row + width : row;
    for (let x = 0; x < width; x++) {
      const middle = 2 * (across[row + x] as number);
      raw[row + x] = ((across[above + x] as number) + middle + (across[under + x] as number)) >> 4;
    }
    await pause();
  }
  return raw;
}

/** The image cut into square tiles, with the brightness of the paper in each. */
export interface Tiles {
  readonly columns: number;
  readonly rows: number;
  readonly paper: Float32Array;
}

const TILES_ALONG = 128;
const SMALLEST_TILE = 8;

function quantile(histogram: Uint16Array, count: number, share: number): number {
  let left = count * share;
  return histogram.findIndex((n) => {
    left -= n;
    return left <= 0;
  });
}

/** Turns `value` over when the ink is lighter than what it is on, so that ink is always dark. */
async function measureTiles(
  value: Uint8Array,
  width: number,
  height: number,
  size: number,
  pause: Pause,
): Promise<Tiles> {
  const PAPER_SHARE = 0.9;
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const lightest = new Float32Array(columns * rows);
  const darkest = new Float32Array(columns * rows);
  let lean = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const histogram = new Uint16Array(256);
      let count = 0;
      for (let y = row * size; y < Math.min(height, (row + 1) * size); y++) {
        for (let x = column * size; x < Math.min(width, (column + 1) * size); x++) {
          (histogram[value[y * width + x] as number] as number)++;
          count++;
        }
      }
      const light = quantile(histogram, count, PAPER_SHARE);
      const dark = quantile(histogram, count, 1 - PAPER_SHARE);
      lightest[row * columns + column] = light;
      darkest[row * columns + column] = dark;
      // Where a tile has both, more of it is paper than ink
      const middle = quantile(histogram, count, 0.5) + quantile(histogram, count, 0.5 + 1 / count);
      lean += light + dark - middle;
    }
    await pause();
  }
  if (lean <= 0) return { columns, rows, paper: lightest };
  for (let at = 0; at < value.length; at++) value[at] = 255 - (value[at] as number);
  return { columns, rows, paper: darkest.map((v) => 255 - v) };
}

function tilesAround({ columns, rows }: Tiles, at: number): number[] {
  const x = at % columns;
  const y = (at - x) / columns;
  const out: number[] = [];
  if (x) out.push(at - 1);
  if (x < columns - 1) out.push(at + 1);
  if (y) out.push(at - columns);
  if (y < rows - 1) out.push(at + columns);
  return out;
}

/**
 * Paper gets darker little by little, a filled area all at once. From the brightest tile outward,
 * brightest first: a tile that is not much darker than the paper before it is paper too, and any
 * other tile gets the brightness of the paper it was reached from.
 */
export function spreadPaper(tiles: Tiles): Float32Array {
  const STILL_PAPER = 0.8;
  const { paper } = tiles;
  const surface = new Float32Array(paper.length);
  const before = new Float32Array(paper.length);
  const waiting: number[][] = Array.from({ length: 256 }, () => []);
  const darker = new Set<number>();
  let brightest = 0;
  const visit = (at: number, from: number, beforeFrom: number) => {
    const own = paper[at] as number;
    const isDarker = own < Math.max(from, beforeFrom) * STILL_PAPER;
    if (isDarker) darker.add(at);
    const value = Math.max(1, isDarker ? from : own);
    surface[at] = value;
    before[at] = from;
    waiting[Math.floor(value)]?.push(at);
    brightest = Math.max(brightest, Math.floor(value));
  };
  const first = paper.indexOf(paper.reduce((a, b) => Math.max(a, b)));
  visit(first, paper[first] as number, 0);
  while (brightest > 0) {
    const at = waiting[brightest]?.pop();
    if (at === undefined) {
      brightest--;
      continue;
    }
    for (const next of tilesAround(tiles, at)) {
      if (!surface[next]) visit(next, surface[at] as number, before[at] as number);
    }
  }
  keepShadows(tiles, surface, darker);
  return surface;
}

/**
 * A shadow with a clear edge gets dark all at once too. But it comes in from outside the image, and
 * paper in it is still far from black: such tiles are paper after all.
 */
function keepShadows(tiles: Tiles, surface: Float32Array, darker: ReadonlySet<number>): void {
  const DARKEST_SHADOW = 0.4;
  const { paper } = tiles;
  const inShadow = (at: number) =>
    darker.has(at) && (paper[at] as number) >= (surface[at] as number) * DARKEST_SHADOW;
  const isAtBorder = (at: number) => tilesAround(tiles, at).length < 4;
  const reached = new Set([...darker].filter((at) => isAtBorder(at) && inShadow(at)));
  for (const at of reached) {
    for (const next of tilesAround(tiles, at)) if (inShadow(next)) reached.add(next);
  }
  for (const at of reached) surface[at] = paper[at] as number;
}

/** The mean level where the level changes most: halfway between the paper and the ink. */
async function levelOfEdges(
  level: Uint8Array,
  width: number,
  height: number,
  pause: Pause,
): Promise<number> {
  const GRAINS = 7;
  const counts = new Uint32Array(511);
  const levels = new Float64Array(511);
  for (let y = 1; y < height - 1; y++) {
    for (let at = y * width + 1; at < (y + 1) * width - 1; at++) {
      const dx = (level[at + 1] as number) - (level[at - 1] as number);
      const dy = (level[at + width] as number) - (level[at - width] as number);
      const step = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
      (counts[step] as number)++;
      (levels[step] as number) += level[at] as number;
    }
    await pause();
  }
  let half = (width * height) / 2;
  const grain = counts.findIndex((count) => {
    half -= count;
    return half <= 0;
  });
  let weight = 0;
  let sum = 0;
  for (let step = Math.max(LEAST_CONTRAST, grain * GRAINS); step < counts.length; step++) {
    weight += step * step * (counts[step] as number);
    sum += step * step * (levels[step] as number);
  }
  return weight ? sum / weight : 0;
}

/** A photo of paper: how dark each pixel is beside the paper around it, whatever light falls there. */
async function inkOnPaper(pixels: Pixels, pause: Pause): Promise<Ink | null> {
  const { width, height } = pixels;
  const value = await brightness(pixels, pause);
  const size = Math.max(SMALLEST_TILE, Math.round(Math.max(width, height) / TILES_ALONG));
  const tiles = await measureTiles(value, width, height, size, pause);
  const { columns, rows } = tiles;
  const spread = spreadPaper(tiles);
  const surface = spread.map((own, at) => {
    const around = tilesAround(tiles, at);
    return around.reduce((sum, n) => sum + (spread[n] as number), own * 2) / (around.length + 2);
  });
  const line = new Float32Array(columns + 1);
  for (let y = 0; y < height; y++) {
    const down = Math.max(0, Math.min(rows - 1, (y + 0.5) / size - 0.5));
    const above = Math.floor(down);
    const under = Math.min(rows - 1, above + 1);
    for (let c = 0; c <= columns; c++) {
      const column = Math.min(c, columns - 1);
      const a = surface[above * columns + column] as number;
      const b = surface[under * columns + column] as number;
      line[c] = a + (b - a) * (down - above);
    }
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const across = Math.max(0, (x + 0.5) / size - 0.5);
      const first = across | 0;
      const a = line[first] as number;
      const paper = a + ((line[first + 1] as number) - a) * (across - first);
      const own = value[at] as number;
      value[at] = own >= paper ? 0 : 255 - (255 * own) / paper;
    }
    await pause();
  }
  const threshold = await levelOfEdges(value, width, height, pause);
  return threshold < LEAST_CONTRAST / 2 ? null : { level: value, threshold };
}

/** What is drawn on the background, or null when there is nothing but background. */
export async function findInk(pixels: Pixels, pause: Pause): Promise<Ink | null> {
  layOnBackdrop(pixels);
  await pause();
  const color = flatBorder(pixels);
  return color ? inkOnFlat(pixels, color, pause) : inkOnPaper(pixels, pause);
}

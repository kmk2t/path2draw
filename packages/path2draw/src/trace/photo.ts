import { type Color, layOnBackdrop, type Pause, type Pixels } from "./ink.ts";
import { COVERED, type Colored, HALF_COVERED } from "./palette.ts";

interface Bin {
  readonly color: Color;
  readonly count: number;
}

const squaredDistance = (a: Color, b: Color): number =>
  2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

const colorAt = (data: Uint8ClampedArray, at: number): Color => [
  data[at * 4] as number,
  data[at * 4 + 1] as number,
  data[at * 4 + 2] as number,
];

function nearestOf(palette: readonly Color[], color: Color): number {
  let best = 0;
  for (let n = 1; n < palette.length; n++) {
    if (
      squaredDistance(palette[n] as Color, color) < squaredDistance(palette[best] as Color, color)
    )
      best = n;
  }
  return best;
}

async function evened({ data, width, height }: Pixels, pause: Pause): Promise<Uint8ClampedArray> {
  const ALIKE = 40;
  let from = data;
  for (const reach of [1, 2]) {
    const to = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const own = (y * width + x) * 4;
        const r = from[own] as number;
        const g = from[own + 1] as number;
        const b = from[own + 2] as number;
        let red = 0;
        let green = 0;
        let blue = 0;
        let count = 0;
        for (let down = y - reach; down <= y + reach; down += reach) {
          if (down < 0 || down >= height) continue;
          for (let across = x - reach; across <= x + reach; across += reach) {
            if (across < 0 || across >= width) continue;
            const near = (down * width + across) * 4;
            const nearR = from[near] as number;
            const nearG = from[near + 1] as number;
            const nearB = from[near + 2] as number;
            if (Math.abs(nearR - r) + Math.abs(nearG - g) + Math.abs(nearB - b) > ALIKE) continue;
            red += nearR;
            green += nearG;
            blue += nearB;
            count++;
          }
        }
        to[own] = red / count;
        to[own + 1] = green / count;
        to[own + 2] = blue / count;
      }
      await pause();
    }
    from = to;
  }
  return from;
}

const meanOf = (bins: readonly Bin[]): Bin => {
  const sum = [0, 0, 0];
  let count = 0;
  for (const bin of bins) {
    count += bin.count;
    for (let c = 0; c < 3; c++) (sum[c] as number) += (bin.color[c] as number) * bin.count;
  }
  return { color: sum.map((v) => v / count) as unknown as Color, count };
};

function binsOf(data: Uint8ClampedArray): Bin[] {
  const COLORS_ALONG = 32;
  const sums = new Float64Array(COLORS_ALONG ** 3 * 4);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] as number, data[i + 1] as number, data[i + 2] as number];
    const bin = (((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)) * 4;
    (sums[bin] as number) += r;
    (sums[bin + 1] as number) += g;
    (sums[bin + 2] as number) += b;
    (sums[bin + 3] as number)++;
  }
  const bins: Bin[] = [];
  for (let bin = 0; bin < sums.length; bin += 4) {
    const count = sums[bin + 3] as number;
    if (!count) continue;
    const [r = 0, g = 0, b = 0] = sums.subarray(bin, bin + 3);
    bins.push({ color: [r / count, g / count, b / count], count });
  }
  return bins;
}

async function paletteOf(data: Uint8ClampedArray, most: number, pause: Pause): Promise<Color[]> {
  const ROUNDS = 10;
  const bins = binsOf(data);
  await pause();
  let palette = [bins.reduce((a, b) => (b.count > a.count ? b : a)).color];
  const toNearest = bins.map(() => Infinity);
  while (palette.length < most) {
    const last = palette.at(-1) as Color;
    let best = 0;
    let mostWorth = 0;
    bins.forEach(({ color, count }, i) => {
      toNearest[i] = Math.min(toNearest[i] as number, squaredDistance(color, last));
      const worth = Math.sqrt(count) * (toNearest[i] as number);
      if (worth > mostWorth) [best, mostWorth] = [i, worth];
    });
    if (!mostWorth) break;
    palette.push((bins[best] as Bin).color);
    await pause();
  }
  for (let round = 0; round < ROUNDS; round++) {
    const groups: Bin[][] = palette.map(() => []);
    for (const bin of bins) groups[nearestOf(palette, bin.color)]?.push(bin);
    palette = groups.filter((group) => group.length).map((group) => meanOf(group).color);
    await pause();
  }
  return palette;
}

async function settled(
  first: Uint8Array,
  labels: number,
  width: number,
  height: number,
  pause: Pause,
): Promise<Uint8Array> {
  const out = first.slice();
  const count = new Uint8Array(labels + 1);
  for (let y = 1; y < height - 1; y++) {
    for (let at = y * width + 1; at < (y + 1) * width - 1; at++) {
      count.fill(0);
      let best = first[at] as number;
      count[best] = 1;
      for (let i = 0; i < 9; i++) {
        const label = first[at + (((i / 3) | 0) - 1) * width + (i % 3) - 1] as number;
        (count[label] as number)++;
        if ((count[label] as number) > (count[best] as number)) best = label;
      }
      out[at] = best;
    }
    await pause();
  }
  return out;
}

export async function findPhotoColors(
  pixels: Pixels,
  colors: number,
  pause: Pause,
): Promise<Colored> {
  const { width, height } = pixels;
  layOnBackdrop(pixels);
  const data = await evened(pixels, pause);
  const palette = await paletteOf(data, colors, pause);
  const known = new Uint8Array(64 ** 3);
  const nearest = new Uint8Array(width * height);
  for (let at = 0; at < nearest.length; at++) {
    const i = at * 4;
    const key =
      (((data[i] as number) >> 2) << 12) |
      (((data[i + 1] as number) >> 2) << 6) |
      ((data[i + 2] as number) >> 2);
    if (!known[key]) known[key] = nearestOf(palette, colorAt(data, at)) + 1;
    nearest[at] = known[key] as number;
    if (at % width === 0) await pause();
  }

  const first = await settled(nearest, palette.length, width, height, pause);
  const second = first.slice();
  const shareOfFirst = new Uint8Array(first.length).fill(COVERED);
  for (let y = 1; y < height - 1; y++) {
    for (let at = y * width + 1; at < (y + 1) * width - 1; at++) {
      const own = first[at] as number;
      let other: number;
      if (first[at - 1] !== own) other = at - 1;
      else if (first[at + 1] !== own) other = at + 1;
      else if (first[at - width] !== own) other = at - width;
      else if (first[at + width] !== own) other = at + width;
      else continue;
      second[at] = first[other] as number;
      const color = colorAt(data, at);
      const toOwn = Math.sqrt(squaredDistance(palette[own - 1] as Color, color));
      const toOther = Math.sqrt(
        squaredDistance(palette[(second[at] as number) - 1] as Color, color),
      );
      const share = toOther / (toOwn + toOther || 1);
      shareOfFirst[at] = Math.min(COVERED - 1, Math.max(HALF_COVERED, COVERED * share));
    }
    await pause();
  }
  return { first, second, shareOfFirst, inks: palette.length };
}

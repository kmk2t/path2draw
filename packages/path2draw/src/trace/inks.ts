import type { Field } from "./field.ts";
import type { Pause } from "./ink.ts";
import { partsOf } from "./morph.ts";

export interface Inked {
  /** 0 on paper, else the number of the ink of the pixel */
  readonly label: Uint8Array;
  /** How much of an ink the pixel is, 0 to 255: {@link INK_LEVEL} and more is ink */
  readonly level: Uint8Array;
  /** `#rrggbb` of each ink; [0] is not used */
  readonly colors: readonly string[];
  /** The number of the ink without a hue (black, gray), or 0 when there is none */
  readonly black: number;
}

export const INK_LEVEL = 80;
const CHROMA_OF_INK = 0.045;
const DARKNESS_OF_INK = 0.2;
const ACHROMATIC = 0.03;
/** The darker a pixel is, the more chroma it may have and still be black */
const ACHROMATIC_PER_DARK = 0.12;
const HUE_BINS = 120;
/** A peak of hue with less than this share of the colored ink is no ink of its own */
const LEAST_SHARE = 0.01;
const APART_DEGREES = 28;
const VALLEY = 0.6;
/** A run of gray whose mean darkness is below this is the shadow of a fold, not a line */
const FAINT_GREY = 0.35;
const SPECK_OF_COLOR = 0.00015;
const TINTED = 0.035;

/** Ink is what is vivid or dark: light yellow counts as much as black. */
export async function scoreInk({ L, a, b, outside, width }: Field, pause: Pause) {
  const level = new Uint8Array(L.length);
  for (let at = 0; at < level.length; at++) {
    if (at % width === 0) await pause();
    if (outside[at]) continue;
    const chroma = Math.hypot(a[at] as number, b[at] as number);
    const dark = 1 - (L[at] as number);
    level[at] = Math.min(255, Math.max(chroma / CHROMA_OF_INK, dark / DARKNESS_OF_INK) * INK_LEVEL);
  }
  return level;
}

const isAchromatic = (chroma: number, dark: number) =>
  chroma < ACHROMATIC + ACHROMATIC_PER_DARK * dark;

function huePeaks(histogram: Float64Array, most: number): number[] {
  const n = histogram.length;
  let smooth = histogram;
  for (let round = 0; round < 3; round++) {
    const from = smooth;
    smooth = from.map(
      (own, i) => ((from[(i + n - 1) % n] as number) + 2 * own + (from[(i + 1) % n] as number)) / 4,
    );
  }
  const at = (i: number) => smooth[(i + n) % n] as number;
  const total = smooth.reduce((sum, v) => sum + v, 0);
  if (!total) return [];
  const near = Math.round((APART_DEGREES / 2 / 360) * n);
  const massNear = (i: number) => {
    let sum = 0;
    for (let k = -near; k <= near; k++) sum += at(i + k);
    return sum;
  };
  const lowestBetween = (from: number, to: number) => {
    let [oneWay, otherWay] = [Infinity, Infinity];
    for (let i = from; i !== to; i = (i + 1) % n) oneWay = Math.min(oneWay, at(i));
    for (let i = to; i !== from; i = (i + 1) % n) otherWay = Math.min(otherWay, at(i));
    return Math.max(oneWay, otherWay);
  };
  const candidates = Array.from(smooth.keys())
    .filter((i) => at(i) > 0 && at(i) >= at(i - 1) && at(i) > at(i + 1))
    .sort((p, q) => at(q) - at(p));
  const peaks: number[] = [];
  for (const i of candidates) {
    if (peaks.length >= most) break;
    if (massNear(i) < total * LEAST_SHARE) continue;
    const isOwn = peaks.every((other) => {
      const apart = Math.min((i - other + n) % n, (other - i + n) % n) * (360 / n);
      return apart >= APART_DEGREES && lowestBetween(other, i) < at(i) * VALLEY;
    });
    if (isOwn) peaks.push(i);
  }
  return peaks;
}

const hex = (...rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

async function colorsOf(
  { even, width }: Field,
  label: Uint8Array,
  level: Uint8Array,
  inks: number,
  pause: Pause,
): Promise<string[]> {
  const levels = Array.from({ length: inks + 1 }, () => new Uint32Array(256));
  for (let at = 0; at < label.length; at++) {
    if (at % width === 0) await pause();
    if (label[at]) ((levels[label[at] as number] as Uint32Array)[level[at] as number] as number)++;
  }
  const medians = levels.map((histogram) => {
    let half = histogram.reduce((sum, n) => sum + n, 0) / 2;
    return histogram.findIndex((n) => {
      half -= n;
      return half <= 0;
    });
  });
  const sums = Array.from({ length: inks + 1 }, () => [0, 0, 0, 0]);
  for (let at = 0; at < label.length; at++) {
    if (at % width === 0) await pause();
    const own = label[at] as number;
    if (!own || (level[at] as number) < (medians[own] as number)) continue;
    const sum = sums[own] as number[];
    for (let c = 0; c < 3; c++) (sum[c] as number) += even[at * 3 + c] as number;
    (sum[3] as number)++;
  }
  return sums.map(([r = 0, g = 0, b = 0, n = 0]) => (n ? hex(r / n, g / n, b / n) : "#000000"));
}

/**
 * Gives every pixel of `keep` the number of its ink: one for all that has no hue, and one for each
 * peak among the hues. Shades of one hue are one ink.
 *
 * @param mostColors The most inks there can be, black included
 */
export async function labelInks(
  field: Field,
  level: Uint8Array,
  keep: ArrayLike<number>,
  mostColors: number,
  pause: Pause,
): Promise<Inked> {
  const { L, a, b, width, height } = field;
  const hues = new Float64Array(HUE_BINS);
  const chromaAt = (at: number) => Math.hypot(a[at] as number, b[at] as number);
  const isBlackAt = (at: number) => isAchromatic(chromaAt(at), 1 - (L[at] as number));
  const hueBin = (at: number) => {
    const turn = Math.atan2(b[at] as number, a[at] as number) / (2 * Math.PI);
    return Math.floor((turn - Math.floor(turn)) * HUE_BINS) % HUE_BINS;
  };
  let blackPixels = 0;
  let coloredPixels = 0;
  for (let at = 0; at < level.length; at++) {
    if (at % width === 0) await pause();
    if (!keep[at]) continue;
    if (isBlackAt(at)) blackPixels++;
    else {
      coloredPixels++;
      (hues[hueBin(at)] as number) += chromaAt(at);
    }
  }
  const hasBlack = blackPixels >= Math.max(16, (blackPixels + coloredPixels) * 0.002);
  const peaks = huePeaks(hues, mostColors - (hasBlack ? 1 : 0));
  const black = hasBlack || !peaks.length ? peaks.length + 1 : 0;
  const inks = peaks.length + (black ? 1 : 0);

  const nearestPeak = Uint8Array.from({ length: HUE_BINS }, (_, i) => {
    const apart = peaks.map((peak) =>
      Math.min((i - peak + HUE_BINS) % HUE_BINS, (peak - i + HUE_BINS) % HUE_BINS),
    );
    return apart.indexOf(Math.min(...apart)) + 1;
  });
  const raw = new Uint8Array(level.length);
  for (let at = 0; at < level.length; at++) {
    if (at % width === 0) await pause();
    if (!keep[at]) continue;
    raw[at] = (isBlackAt(at) || !peaks.length ? black : nearestPeak[hueBin(at)]) || black || 1;
  }

  const label = raw.slice();
  const count = new Uint32Array(inks + 1);
  for (let y = 1; y < height - 1; y++) {
    for (let at = y * width + 1; at < (y + 1) * width - 1; at++) {
      const own = raw[at] as number;
      if (!own) continue;
      count.fill(0);
      let most = own;
      count[own] = 1;
      for (let i = 0; i < 9; i++) {
        const near = raw[at + (((i / 3) | 0) - 1) * width + (i % 3) - 1] as number;
        if (!near) continue;
        (count[near] as number)++;
        if ((count[near] as number) > (count[most] as number)) most = near;
      }
      label[at] = most;
    }
    await pause();
  }
  return { label, level, colors: await colorsOf(field, label, level, inks, pause), black };
}

/**
 * Looks again at each run of black pixels: one that is only faint gray (what is left of the shadow
 * of a fold, and a faint pencil line too) is taken out, and a small tinted one inside a filling of
 * a color (where the crayon was pressed harder) gets that color.
 */
export async function dropFaintGrey(inked: Inked, field: Field, pause: Pause): Promise<void> {
  const { label, black } = inked;
  if (!black) return;
  const { width, height, L, a, b } = field;
  const parts = await partsOf(
    label.map((own) => (own === black ? 1 : 0)),
    width,
    height,
    pause,
  );
  const count = parts.sizes.length;
  const inks = inked.colors.length;
  const dark = new Float64Array(count);
  const chroma = new Float64Array(count);
  const touching = new Uint32Array(count * inks);
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const part = parts.label[at] as number;
      if (!part) continue;
      (dark[part] as number) += 1 - (L[at] as number);
      (chroma[part] as number) += Math.hypot(a[at] as number, b[at] as number);
      if (x > 0) (touching[part * inks + (label[at - 1] as number)] as number)++;
      if (x < width - 1) (touching[part * inks + (label[at + 1] as number)] as number)++;
      if (y > 0) (touching[part * inks + (label[at - width] as number)] as number)++;
      if (y < height - 1) (touching[part * inks + (label[at + width] as number)] as number)++;
    }
    await pause();
  }
  const SHARE_OF_ONE_COLOR = 0.6;
  const speck = width * height * SPECK_OF_COLOR;
  const becomes = new Int16Array(count).fill(-1);
  for (let part = 1; part < count; part++) {
    const size = parts.sizes[part] as number;
    if ((dark[part] as number) < size * FAINT_GREY) becomes[part] = 0;
    if (size >= speck || (chroma[part] as number) < size * TINTED) continue;
    let [most, others] = [0, 0];
    for (let ink = 0; ink < inks; ink++) {
      if (ink === black) continue;
      const own = touching[part * inks + ink] as number;
      others += own;
      if (ink && own > (touching[part * inks + most] as number)) most = ink;
    }
    if (most && (touching[part * inks + most] as number) > others * SHARE_OF_ONE_COLOR) {
      becomes[part] = most;
    }
  }
  for (let at = 0; at < label.length; at++) {
    const to = becomes[parts.label[at] as number] as number;
    if (to >= 0 && label[at] === black) label[at] = to;
  }
}

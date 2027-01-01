import type { ShapeFilter } from "../../core/types.ts";
import type { Copy, Frame, Round } from "../stages.ts";

type Glitch = Extract<ShapeFilter, { readonly type: "glitch" }>;

const FRAMES = 24;
const FRAMES_IN_A_SECOND = 12;
/**
 * The frames in which the picture breaks up; it is whole in the others. Every 12 frames: with the
 * highest `speed` (3) that is 3 times in any second, the most that WCAG 2.3.1 allows.
 */
const BURSTS = [
  [2, 5],
  [14, 19],
] as const;
const COLORS = ["#ff00ff", "#00ffff"] as const;
const BANDS_IN_THE_HEIGHT = 9;
const MOST_BANDS = 30;
const MOST_COLOR_SHIFT = 0.5;
const MOST_BAND_SHIFT = 0.75;

/** How far to a side the picture goes, in `amount`s. */
export const GLITCH_REACH = MOST_COLOR_SHIFT + MOST_BAND_SHIFT;

/** A number from 0 to 1 that is always the same for the same two integers. */
function scattered(a: number, b: number): number {
  let bits = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  bits = Math.imul(bits ^ (bits >>> 15), 0x2c1b3c6d);
  bits ^= bits >>> 12;
  return (bits >>> 0) / 2 ** 32;
}

const round = (value: number): number => Math.round(value * 10) / 10;

function bandsOf(height: number, heightAtRest: number): (readonly [top: number, height: number])[] {
  const usual = Math.max(heightAtRest / BANDS_IN_THE_HEIGHT, height / MOST_BANDS);
  const edge = (value: number) => (usual < 4 ? value : Math.round(value));
  const bands: (readonly [number, number])[] = [];
  for (let top = 0; top < height; ) {
    const next = edge(top + usual * (0.5 + scattered(99, bands.length)));
    const bottom = height - next < usual / 4 ? height : next;
    bands.push([top, bottom - top]);
    top = bottom;
  }
  return bands;
}

/** The picture slips sideways in bands, with its shadows in two colors. */
export function glitch(
  { amount = 12, speed = 1 }: Glitch,
  { height, heightAtRest }: { readonly height: number; readonly heightAtRest: number },
): Round {
  const bands = bandsOf(height, heightAtRest);
  const frames = Array.from({ length: FRAMES }, (_, i): Frame => {
    const from = i / FRAMES_IN_A_SECOND / speed;
    if (!BURSTS.some(([first, end]) => i >= first && i < end)) return { from };
    const shift = round((0.25 + 0.25 * scattered(i, 1)) * amount);
    const colors = COLORS.map(
      (color, k): Copy => ({ dx: k ? -shift : shift, color, opacity: 0.8 }),
    );
    const slipped = bands.map((band, k): Copy => {
      const slips = scattered(i, 10 + k) < 0.5;
      const dx = slips ? (2 * scattered(i, 90 + k) - 1) * MOST_BAND_SHIFT * amount : 0;
      return { dx: round(dx), band };
    });
    return { from, stages: [{ copies: [...colors, { dx: 0 }] }, { copies: slipped }] };
  });
  return { frames, seconds: FRAMES / FRAMES_IN_A_SECOND / speed, repeats: true };
}

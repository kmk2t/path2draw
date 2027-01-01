import type { Copy, Kind } from "../stages.ts";

/** The frames after which the pattern of a glitch is the same again. */
export const FRAMES_OF_THE_PATTERN = 24;
/**
 * The frames in which the picture breaks up; it is whole in the others. Every 12 frames, which is once in
 * a second.
 */
const BURSTS = [
  [2, 5],
  [14, 19],
] as const;
/**
 * A burst begins only this long before the clock starts again. With the first one 2 frames after that,
 * there are always 4 frames (a third of a second) from one to the next, however short the rounds are:
 * WCAG 2.3.1 allows 3 flashes in a second.
 */
const FRAMES_AFTER_A_START = 2;
const FRAME_THAT_STAYS = 16;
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

function bandsOf(height: number, heightAtRest: number): (readonly [top: number, height: number])[] {
  const usual = Math.max(heightAtRest / BANDS_IN_THE_HEIGHT, height / MOST_BANDS);
  // Between two units, the browsers do not agree on the edge
  const edge = (top: number, value: number) =>
    usual < 2 ? value : Math.max(top + 1, Math.round(value));
  const bands: (readonly [number, number])[] = [];
  for (let top = 0; top < height; ) {
    const next = edge(top, top + usual * (0.5 + scattered(99, bands.length)));
    const bottom = height - next < usual / 4 ? height : next;
    bands.push([top, bottom - top]);
    top = bottom;
  }
  return bands;
}

function isInABurst(frame: number, frames: number): boolean {
  const inPattern = frame % FRAMES_OF_THE_PATTERN;
  return BURSTS.some(([first, end]) => {
    const start = frame - inPattern + first;
    return inPattern >= first && inPattern < end && start + FRAMES_AFTER_A_START <= frames;
  });
}

/** The picture slips sideways in bands, with its shadows in two colors. */
export function glitch(amount: number, height: number, heightAtRest: number): Kind {
  const bands = bandsOf(height, heightAtRest);
  // The browsers do not draw a part of a unit in the same way, but a small drawing needs it
  const PARTS = amount < 8 ? 10 : 1;
  const round = (value: number): number => Math.round(value * PARTS) / PARTS;
  return ({ strength, clock }) => {
    if (clock && !isInABurst(clock.frame, clock.frames)) return undefined;
    const i = clock ? clock.frame % FRAMES_OF_THE_PATTERN : FRAME_THAT_STAYS;
    const most = amount * strength;
    const shift = round((0.25 + 0.25 * scattered(i, 1)) * most);
    const colors = COLORS.map(
      (color, k): Copy => ({ dx: k ? -shift : shift, color, opacity: 0.8 }),
    );
    const slipped = bands.map((band, k): Copy => {
      const slips = scattered(i, 10 + k) < 0.5;
      const dx = slips ? (2 * scattered(i, 90 + k) - 1) * MOST_BAND_SHIFT * most : 0;
      return { dx: round(dx), band };
    });
    return [{ copies: [...colors, { dx: 0 }] }, { copies: slipped }];
  };
}

import { findAreas } from "./areas.ts";
import { colorsOfInks, meanColors, traceLayers } from "./colors.ts";
import { findInk, type Pause, type Pixels } from "./ink.ts";
import { type Traced, withinLimit } from "./limits.ts";
import { findOutlines } from "./outline.ts";
import { findColors } from "./palette.ts";
import { pauses } from "./pauses.ts";
import { findPhotoColors } from "./photo.ts";
import { type Fineness, pathsOfArea } from "./pieces.ts";

export const MOST_COLORS = 16;
export const MOST_SHAPES_DRAGGED_AT_30_FPS = 500;

export interface AreaOptions {
  readonly isPhoto: boolean;
  readonly colors: number;
  readonly detail: number;
  /** How much larger the shapes are than the pixels */
  readonly scale: number;
}

export const finenessOf = (detail: number): Fineness => ({
  smallest: 2 ** (4 * (1 - detail)),
  tolerance: 1.5 * 0.1 ** detail,
});

function finenessOfPhoto({ smallest, tolerance }: Fineness, { width, height }: Pixels): Fineness {
  const FULL_SIZE = 1000;
  const size = Math.min(1, Math.max(width, height) / FULL_SIZE);
  const leastOfLargestColor = (width * height) / MOST_COLORS;
  return {
    smallest: Math.min(smallest * Math.max(1, 24 * size ** 2), leastOfLargestColor),
    tolerance: tolerance * Math.max(1, 3 * size),
  };
}

async function traceOneInk(
  pixels: Pixels,
  { smallest, tolerance }: Fineness,
  scale: number,
  pause: Pause,
): Promise<Traced[]> {
  const WELL_INSIDE = 1.5;
  const { width, height } = pixels;
  const ink = await findInk(pixels, pause);
  if (!ink) return [];
  const areas = await findAreas(ink, width, height, smallest, pause);
  if (areas.pixels.length < 2) return [];
  const { level, threshold } = ink;
  const [, color = ""] = meanColors(
    pixels,
    1,
    (at) => (areas.label[at] ? 1 : 0),
    (at) => (level[at] as number) >= threshold * WELL_INSIDE,
  );
  const traced: Traced[] = [];
  const outlines = await findOutlines(ink, areas, width, height, smallest, pause);
  const tracing = { ink, areas, width, smallest, tolerance, scale, pause };
  for (let area = 1; area < outlines.length; area++) {
    const size = areas.pixels[area] as number;
    for (const d of await pathsOfArea(tracing, area, outlines[area] ?? [])) {
      traced.push({ layer: 0, size, d, style: { fillStyle: color } });
    }
  }
  return traced;
}

async function traceInks(
  pixels: Pixels,
  isPhoto: boolean,
  colors: number,
  fineness: Fineness,
  scale: number,
  pause: Pause,
): Promise<Traced[]> {
  const colored = isPhoto
    ? await findPhotoColors(pixels, colors, pause)
    : await findColors(pixels, colors, fineness.smallest, pause);
  if (!colored) return [];
  const colorOf = colorsOfInks(pixels, colored);
  const ofLayers = isPhoto ? finenessOfPhoto(fineness, pixels) : fineness;
  return traceLayers(colored, colorOf, pixels, ofLayers, scale, pause);
}

/** The filled areas of one color, or of more, each color on those below it */
export async function traceAreas(
  pixels: Pixels,
  { isPhoto, colors, detail, scale }: AreaOptions,
  signal: AbortSignal | undefined,
): Promise<readonly Pick<Traced, "d" | "style">[]> {
  const pause = pauses(signal);
  const fineness = finenessOf(detail);
  const traced =
    colors === 2 && !isPhoto
      ? await traceOneInk(pixels, fineness, scale, pause)
      : await traceInks(pixels, isPhoto, colors, fineness, scale, pause);
  return withinLimit(traced, MOST_SHAPES_DRAGGED_AT_30_FPS);
}

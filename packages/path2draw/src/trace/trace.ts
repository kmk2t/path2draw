import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { findAreas } from "./areas.ts";
import { colorsOfInks, meanColors, traceLayers } from "./colors.ts";
import { traceCutouts } from "./cutout.ts";
import { findInk, type Pause, type Pixels } from "./ink.ts";
import { type Traced, withinLimit } from "./limits.ts";
import { traceLineart } from "./lineart.ts";
import { findOutlines } from "./outline.ts";
import { findColors } from "./palette.ts";
import { findPhotoColors } from "./photo.ts";
import { type Fineness, pathsOfArea } from "./pieces.ts";
import { readPixels } from "./pixels.ts";

export const MOST_SHAPES_DRAGGED_AT_30_FPS = 500;

const DEFAULT_DETAIL = 0.5;
const DEFAULT_COLORS = { areas: 2, lineart: 6, photo: 8, cutout: 2 };
const MOST_COLORS = 16;

type Method = NonNullable<TraceImageOptions["method"]>;

function pauses(signal: AbortSignal | undefined): Pause {
  const WORK_MS = 12;
  let since = performance.now();
  return () => {
    signal?.throwIfAborted();
    if (performance.now() - since < WORK_MS) return undefined;
    return new Promise<void>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        resolve();
      };
      port2.postMessage(null);
    }).then(() => {
      signal?.throwIfAborted();
      since = performance.now();
    });
  };
}

const finenessOf = (detail: number): Fineness => ({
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
  method: Method,
  colors: number,
  fineness: Fineness,
  scale: number,
  pause: Pause,
): Promise<Traced[]> {
  const isPhoto = method === "photo";
  const colored = isPhoto
    ? await findPhotoColors(pixels, colors, pause)
    : await findColors(pixels, colors, fineness.smallest, pause);
  if (!colored) return [];
  const colorOf = colorsOfInks(pixels, colored);
  const ofLayers = isPhoto ? finenessOfPhoto(fineness, pixels) : fineness;
  return traceLayers(colored, colorOf, pixels, ofLayers, scale, pause);
}

function inOneGroup(shapes: ShapeDraft[]): ShapeDraft[] {
  if (shapes.length < 2) return shapes;
  const groups = [newShapeId()];
  return shapes.map((shape) => ({ ...shape, groups }));
}

function checked(options: TraceImageOptions) {
  const { method = "areas", detail = DEFAULT_DETAIL, signal } = options;
  if (!Object.hasOwn(DEFAULT_COLORS, method)) {
    throw new RangeError(
      `traceImage: method must be "areas", "lineart", "photo" or "cutout", not ${method}`,
    );
  }
  const { colors = DEFAULT_COLORS[method] } = options;
  if (!(Number.isInteger(colors) && colors >= 2 && colors <= MOST_COLORS)) {
    throw new RangeError(
      `traceImage: colors must be a whole number from 2 to ${MOST_COLORS}, not ${colors}`,
    );
  }
  if (!(detail >= 0 && detail <= 1)) {
    throw new RangeError(`traceImage: detail must be from 0 to 1, not ${detail}`);
  }
  return { method, colors, detail, signal };
}

export async function traceImage(
  image: CanvasImageSource,
  options: TraceImageOptions = {},
): Promise<ShapeDraft[]> {
  const { method, colors, detail, signal } = checked(options);
  signal?.throwIfAborted();
  const pause = pauses(signal);
  if (method === "cutout") return traceCutouts(image, pause);
  const fineness = finenessOf(detail);
  if (method === "lineart") {
    return traceLineart(image, colors, fineness, MOST_SHAPES_DRAGGED_AT_30_FPS, pause);
  }
  const { pixels, scale } = readPixels(image);
  const traced =
    colors === 2 && method !== "photo"
      ? await traceOneInk(pixels, fineness, scale, pause)
      : await traceInks(pixels, method, colors, fineness, scale, pause);
  return inOneGroup(
    withinLimit(traced, MOST_SHAPES_DRAGGED_AT_30_FPS).map(({ d, style }) => ({ d, style })),
  );
}

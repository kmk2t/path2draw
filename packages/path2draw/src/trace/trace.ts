import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { findAreas } from "./areas.ts";
import { colorsOfInks, meanColors, traceLayers } from "./colors.ts";
import { traceCutouts } from "./cutout.ts";
import { findInk, type Ink, type Pause, type Pixels } from "./ink.ts";
import { type Traced, withinLimit } from "./limits.ts";
import { findLines, type Stroke } from "./lines.ts";
import { findOutlines } from "./outline.ts";
import { COVERED, type Colored, findColors, HALF_COVERED } from "./palette.ts";
import { findPhotoColors } from "./photo.ts";
import { pathsOfArea } from "./pieces.ts";
import { readPixels } from "./pixels.ts";

export const MOST_SHAPES_DRAGGED_AT_30_FPS = 500;

const DEFAULT_DETAIL = 0.5;
const DEFAULT_COLORS = { areas: 2, lines: 2, photo: 8, cutout: 2 };
const MOST_COLORS = 16;
const LAYERS_OF_STROKES = MOST_COLORS;

type Method = NonNullable<TraceImageOptions["method"]>;

interface Fineness {
  readonly smallest: number;
  readonly tolerance: number;
}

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

const finenessOfLines = ({ smallest, tolerance }: Fineness): Fineness => ({
  smallest: Math.max(8, smallest),
  tolerance: Math.max(0.8, 2 * tolerance),
});

const tracedLine = ({ d, length, lineWidth }: Stroke, ink: number, color: string): Traced => ({
  layer: LAYERS_OF_STROKES + ink,
  size: length,
  d,
  style: { strokeStyle: color, lineWidth, lineCap: "round", lineJoin: "round" },
});

async function traceOneInk(
  pixels: Pixels,
  method: Method,
  fineness: Fineness,
  scale: number,
  pause: Pause,
): Promise<Traced[]> {
  const WELL_INSIDE = 1.5;
  const { width, height } = pixels;
  const { tolerance } = fineness;
  const ofLines = finenessOfLines(fineness);
  const { smallest } = method === "lines" ? ofLines : fineness;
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
  const lines =
    method === "lines"
      ? await findLines(areas, width, height, ofLines.tolerance, scale, pause)
      : undefined;
  const traced: Traced[] = [];
  if (!lines || lines.thick.size) {
    const outlines = await findOutlines(ink, areas, width, height, smallest, pause);
    const tracing = { ink, areas, width, smallest, tolerance, scale, pause };
    for (let area = 1; area < outlines.length; area++) {
      if (lines && !lines.thick.has(area)) continue;
      const size = areas.pixels[area] as number;
      for (const d of await pathsOfArea(tracing, area, outlines[area] ?? [])) {
        traced.push({ layer: 0, size, d, style: { fillStyle: color } });
      }
    }
  }
  return [...traced, ...(lines?.strokes ?? []).map((stroke) => tracedLine(stroke, 0, color))];
}

function levelOf(
  { first, second, shareOfFirst }: Colored,
  own: number,
  width: number,
  height: number,
): Ink {
  const level = new Uint8Array(width * height);
  for (let at = 0; at < level.length; at++) {
    const share = shareOfFirst[at] as number;
    if (first[at] === own) level[at] = share;
    else if (second[at] === own) level[at] = 255 - share;
  }
  return { level, threshold: HALF_COVERED };
}

async function fillFromAround(
  { first, second, shareOfFirst }: Colored,
  left: Uint8Array,
  width: number,
  pause: Pause,
): Promise<void> {
  const STEPS_AT_ONCE = 8192;
  const around = (at: number) =>
    [at - width, at % width ? at - 1 : -1, (at + 1) % width ? at + 1 : -1, at + width].filter(
      (near) => near >= 0 && near < left.length,
    );
  const isTaken = first.map((own, at) => (own && !left[at] ? 1 : 0));
  const taken: number[] = [];
  for (let at = 0; at < isTaken.length; at++) if (isTaken[at]) taken.push(at);
  await pause();
  let next = taken.filter((at) => around(at).some((near) => !isTaken[near]));
  while (next.length) {
    const colors: number[] = [];
    for (const [i, at] of next.entries()) {
      if (i % STEPS_AT_ONCE === 0) await pause();
      const nears = around(at).filter((near) => !isTaken[near]);
      colors.push(left[nears.find((near) => left[near]) ?? (nears[0] as number)] as number);
    }
    next.forEach((at, i) => {
      isTaken[at] = 0;
      left[at] = colors[i] as number;
    });
    next = [...new Set(next.flatMap(around))].filter((at) => isTaken[at]);
  }
  first.set(left);
  for (let at = 0; at < first.length; at++) {
    if (at % STEPS_AT_ONCE === 0) await pause();
    const own = first[at] as number;
    if (!own || shareOfFirst[at] === COVERED) continue;
    if (around(at).some((near) => first[near] !== own)) continue;
    second[at] = own;
    shareOfFirst[at] = COVERED;
  }
}

async function takeLinesOut(
  colored: Colored,
  colors: readonly string[],
  { width, height }: Pixels,
  { smallest, tolerance }: Fineness,
  scale: number,
  pause: Pause,
): Promise<Traced[]> {
  const traced: Traced[] = [];
  const left = new Uint8Array(colored.first.length);
  for (let own = 1; own <= colored.inks; own++) {
    const ink = levelOf(colored, own, width, height);
    const areas = await findAreas(ink, width, height, smallest, pause);
    const { strokes, thick } = await findLines(areas, width, height, tolerance, scale, pause);
    for (const stroke of strokes) traced.push(tracedLine(stroke, own, colors[own] as string));
    if (!thick.size) continue;
    areas.label.forEach((area, at) => {
      if (thick.has(area)) left[at] = own;
    });
    await pause();
  }
  await fillFromAround(colored, left, width, pause);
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
  const lines =
    method === "lines"
      ? await takeLinesOut(colored, colorOf, pixels, finenessOfLines(fineness), scale, pause)
      : [];
  const ofLayers = isPhoto ? finenessOfPhoto(fineness, pixels) : fineness;
  return [...(await traceLayers(colored, colorOf, pixels, ofLayers, scale, pause)), ...lines];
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
      `traceImage: method must be "areas", "lines", "photo" or "cutout", not ${method}`,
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
  const { pixels, scale } = readPixels(image);
  const fineness = finenessOf(detail);
  const traced =
    colors === 2 && method !== "photo"
      ? await traceOneInk(pixels, method, fineness, scale, pause)
      : await traceInks(pixels, method, colors, fineness, scale, pause);
  return inOneGroup(
    withinLimit(traced, MOST_SHAPES_DRAGGED_AT_30_FPS).map(({ d, style }) => ({ d, style })),
  );
}

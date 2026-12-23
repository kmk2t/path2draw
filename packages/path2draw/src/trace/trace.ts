import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { type Areas, findAreas } from "./areas.ts";
import { traceColors } from "./colors.ts";
import { pathOfOutlines } from "./curves.ts";
import { findInk, type Ink, type Pause, type Pixels } from "./ink.ts";
import { findOutlines } from "./outline.ts";
import { readPixels } from "./pixels.ts";

export const MOST_SHAPES_DRAGGED_AT_30_FPS = 500;

const DEFAULT_DETAIL = 0.5;
const MOST_COLORS = 16;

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

function inkColor({ data }: Pixels, { level, threshold }: Ink, { label }: Areas): string {
  const WELL_INSIDE = 1.5;
  const sums = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let at = 0; at < label.length; at++) {
    if (!label[at]) continue;
    const from = (level[at] as number) >= threshold * WELL_INSIDE ? 0 : 4;
    for (let c = 0; c < 3; c++) (sums[from + c] as number) += data[at * 4 + c] as number;
    (sums[from + 3] as number)++;
  }
  const [r, g, b, count] = (sums[3] ? sums.slice(0, 4) : sums.slice(4)) as [
    number,
    number,
    number,
    number,
  ];
  const hex = [r, g, b].map((v) =>
    Math.round(v / count)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${hex.join("")}`;
}

function smallestOf(pixels: readonly number[]): ReadonlySet<number> {
  const numbers = pixels.map((_, n) => n).slice(1);
  if (numbers.length <= MOST_SHAPES_DRAGGED_AT_30_FPS) return new Set();
  numbers.sort((a, b) => (pixels[a] as number) - (pixels[b] as number));
  return new Set(numbers.slice(0, numbers.length - MOST_SHAPES_DRAGGED_AT_30_FPS + 1));
}

async function tracePixels(
  pixels: Pixels,
  scale: number,
  detail: number,
  pause: Pause,
): Promise<ShapeDraft[]> {
  const { width, height } = pixels;
  const { smallest, tolerance } = finenessOf(detail);
  const ink = await findInk(pixels, pause);
  if (!ink) return [];
  const areas = await findAreas(ink, width, height, smallest, pause);
  if (areas.pixels.length < 2) return [];
  const outlines = await findOutlines(ink, areas, width, height, smallest, pause);
  const fillStyle = inkColor(pixels, ink, areas);
  const sharing = smallestOf(areas.pixels);
  const paths: string[] = [];
  let shared = "";
  for (const [n, ofArea] of outlines.entries()) {
    if (!n) continue;
    const d = await pathOfOutlines(ofArea, tolerance, scale, pause);
    if (sharing.has(n)) shared += d;
    else paths.push(d);
  }
  if (shared) paths.push(shared);
  return inOneGroup(paths.map((d) => ({ d, style: { fillStyle } })));
}

const finenessOf = (detail: number) => ({
  smallest: 2 ** (4 * (1 - detail)),
  tolerance: 1.5 * 0.1 ** detail,
});

function inOneGroup(shapes: ShapeDraft[]): ShapeDraft[] {
  if (shapes.length < 2) return shapes;
  const groups = [newShapeId()];
  return shapes.map((shape) => ({ ...shape, groups }));
}

function checked(options: TraceImageOptions) {
  const { colors = 2, detail = DEFAULT_DETAIL, signal } = options;
  if (!(Number.isInteger(colors) && colors >= 2 && colors <= MOST_COLORS)) {
    throw new RangeError(
      `traceImage: colors must be a whole number from 2 to ${MOST_COLORS}, not ${colors}`,
    );
  }
  if (!(detail >= 0 && detail <= 1)) {
    throw new RangeError(`traceImage: detail must be from 0 to 1, not ${detail}`);
  }
  return { colors, detail, signal };
}

export async function traceImage(
  image: CanvasImageSource,
  options: TraceImageOptions = {},
): Promise<ShapeDraft[]> {
  const { colors, detail, signal } = checked(options);
  signal?.throwIfAborted();
  const { pixels, scale } = readPixels(image);
  const pause = pauses(signal);
  if (colors === 2) return tracePixels(pixels, scale, detail, pause);
  const { smallest, tolerance } = finenessOf(detail);
  return inOneGroup(
    await traceColors(pixels, {
      scale,
      colors,
      smallest,
      tolerance,
      mostShapes: MOST_SHAPES_DRAGGED_AT_30_FPS,
      pause,
    }),
  );
}

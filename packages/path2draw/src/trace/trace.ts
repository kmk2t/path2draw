import { relativePathData, type Writable } from "../core/bezier.ts";
import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { type Areas, findAreas } from "./areas.ts";
import { outlineCommands } from "./curves.ts";
import { findInk, type Ink, type Pause, type Pixels } from "./ink.ts";
import { findOutlines } from "./outline.ts";
import { readPixels } from "./pixels.ts";

/** More than this in one group does not follow the pointer at 30 frames a second. */
export const MOST_SHAPES = 500;

const DEFAULT_DETAIL = 0.5;

/** Lets the page paint and take input every few milliseconds, and stops when `signal` is aborted. */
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

/** The mean color of the ink, without the pixels at its edges that are half background. */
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

/** The numbers of the smallest areas, as many as have to share one shape. */
function smallestOf(pixels: readonly number[]): ReadonlySet<number> {
  const numbers = pixels.map((_, n) => n).slice(1);
  if (numbers.length <= MOST_SHAPES) return new Set();
  numbers.sort((a, b) => (pixels[a] as number) - (pixels[b] as number));
  return new Set(numbers.slice(0, numbers.length - MOST_SHAPES + 1));
}

/** Traces the pixels (written over on the way) into shapes that are `scale` times as large. */
async function tracePixels(
  pixels: Pixels,
  scale: number,
  detail: number,
  pause: Pause,
): Promise<ShapeDraft[]> {
  const { width, height } = pixels;
  const smallest = 2 ** (4 * (1 - detail));
  const tolerance = 1.5 * 0.1 ** detail;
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
    const commands: Writable[] = [];
    for (const outline of ofArea) {
      for (const [type, ...at] of outlineCommands(outline, tolerance)) {
        commands.push([type, ...at.map((v) => v * scale)] as unknown as Writable);
      }
      await pause();
    }
    const d = relativePathData(commands);
    if (sharing.has(n)) shared += d;
    else paths.push(d);
  }
  if (shared) paths.push(shared);
  const groups = paths.length > 1 ? { groups: [newShapeId()] } : {};
  return paths.map((d) => ({ d, style: { fillStyle }, ...groups }));
}

function checked(options: TraceImageOptions): { detail: number; signal: AbortSignal | undefined } {
  const { colors = 2, detail = DEFAULT_DETAIL, signal } = options;
  if (colors !== 2) {
    throw new RangeError(`traceImage: colors must be 2 (black and white), not ${colors}`);
  }
  if (!(detail >= 0 && detail <= 1)) {
    throw new RangeError(`traceImage: detail must be from 0 to 1, not ${detail}`);
  }
  return { detail, signal };
}

export async function traceImage(
  image: CanvasImageSource,
  options: TraceImageOptions = {},
): Promise<ShapeDraft[]> {
  const { detail, signal } = checked(options);
  signal?.throwIfAborted();
  const { pixels, scale } = readPixels(image);
  return tracePixels(pixels, scale, detail, pauses(signal));
}

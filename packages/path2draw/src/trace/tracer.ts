import type { TraceImageOptions } from "../publicInterface.ts";
import * as cutout from "./cutout.ts";
import type { Pixels } from "./ink.ts";
import type { TracedShape } from "./limits.ts";
import { traceLineart } from "./lineart.ts";
import { pauses } from "./pauses.ts";
import type { Fineness } from "./pieces.ts";
import { MOST_SHAPES_DRAGGED_AT_30_FPS, traceAreas } from "./trace-areas.ts";

export interface TracerOptions {
  readonly method: Exclude<NonNullable<TraceImageOptions["method"]>, "cutout">;
  readonly colors: number;
  readonly detail: number;
  /** How much larger the shapes are than the pixels */
  readonly scale: number;
}

const finenessOf = (detail: number): Fineness => ({
  smallest: 2 ** (4 * (1 - detail)),
  tolerance: 1.5 * 0.1 ** detail,
});

/** Writes into the pixels */
export async function traceShapes(
  pixels: Pixels,
  { method, colors, detail, scale }: TracerOptions,
  signal?: AbortSignal,
): Promise<TracedShape[]> {
  const pause = pauses(signal);
  const fineness = finenessOf(detail);
  if (method === "lineart") {
    const most = MOST_SHAPES_DRAGGED_AT_30_FPS;
    return traceLineart(pixels, colors, fineness, scale, most, pause);
  }
  return traceAreas(pixels, method === "photo", colors, fineness, scale, pause);
}

/** The drawings on a sheet without the paper, from the main one. Writes into the pixels */
export const cutOut = (pixels: Pixels, signal?: AbortSignal): Promise<cutout.Cutout[]> =>
  cutout.cutOut(pixels, pauses(signal));

import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { traceCutouts } from "./cutout.ts";
import { traceLineart } from "./lineart.ts";
import { traceAreas } from "./new-tracer.ts";
import { pauses } from "./pauses.ts";
import { readPixels } from "./pixels.ts";
import { finenessOf, MOST_COLORS, MOST_SHAPES_DRAGGED_AT_30_FPS } from "./trace-areas.ts";

const DEFAULT_DETAIL = 0.5;
const DEFAULT_COLORS = { areas: 2, lineart: 6, photo: 8, cutout: 2 };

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
  if (method === "cutout") return traceCutouts(image, pauses(signal));
  if (method === "lineart") {
    const most = MOST_SHAPES_DRAGGED_AT_30_FPS;
    return traceLineart(image, colors, finenessOf(detail), most, pauses(signal));
  }
  const { pixels, scale } = readPixels(image);
  const isPhoto = method === "photo";
  const traced = await traceAreas(pixels, { isPhoto, colors, detail, scale }, signal);
  return inOneGroup(traced.map(({ d, style }) => ({ d, style })));
}

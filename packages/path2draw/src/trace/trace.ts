import { newShapeId } from "../core/id.ts";
import type { ShapeDraft, TraceImageOptions } from "../publicInterface.ts";
import { cutOut, traceShapes } from "../wasm/new-tracer.ts";
import { imageOf } from "./cutout-images.ts";
import { MOST_PIXELS_ALONG_DRAWINGS, readPixels } from "./pixels.ts";
import { MOST_COLORS } from "./trace-areas.ts";

const DEFAULT_DETAIL = 0.5;
const DEFAULT_COLORS = { areas: 2, lineart: 6, photo: 8, cutout: 2 };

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
  if (method === "cutout") {
    const { pixels, scale } = readPixels(image, MOST_PIXELS_ALONG_DRAWINGS);
    return (await cutOut(pixels, signal)).map((cutout) => imageOf(cutout, scale));
  }
  const { pixels, scale } = readPixels(
    image,
    method === "lineart" ? MOST_PIXELS_ALONG_DRAWINGS : undefined,
  );
  const shapes = await traceShapes(pixels, { method, colors, detail, scale }, signal);
  const ids = new Map<number, string>();
  return shapes.map(({ group, ...shape }) => {
    if (group === undefined) return shape;
    const id = ids.get(group) ?? newShapeId();
    ids.set(group, id);
    return { ...shape, groups: [id] };
  });
}

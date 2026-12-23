import type { Field } from "./field.ts";
import type { Pause } from "./ink.ts";
import { convexHull, type Dot, dilated, isInsideHull, partsOf } from "./morph.ts";

export interface Objects {
  /** The number of the object each pixel is in (its silhouette, not only its ink), or 0 */
  readonly objectAt: Int32Array;
  /** The numbers of the objects to keep, the largest first */
  readonly kept: readonly number[];
}

/** A gap narrower than this share of the longer side does not part an object */
const BRIDGE = 0.006;
/** What is not in the main object is one object with what is this near */
const NEAR = 0.015;
/** An object with less ink than this share of the picture is a speck */
const SPECK = 0.0002;
const INSIDE_SHARE = 0.5;
const AT_EDGE = 2;
const MAIN = 1;

/**
 * Parts the ink into objects (a character, a word): what touches or nearly touches is one, what the
 * hull of the largest holds belongs to it (its eyes), and what reaches the edge of the picture or of
 * the sheet (a piece of another drawing) and the specks are left out.
 */
export async function objectsOf(label: Uint8Array, field: Field, pause: Pause): Promise<Objects> {
  const { width, height, outside } = field;
  const long = Math.max(width, height);
  const bridged = await dilated(label, width, height, Math.max(2, long * BRIDGE), pause);
  const around = await partsOf(
    bridged.map((own) => (own ? 0 : 1)),
    width,
    height,
    pause,
    false,
  );
  const silhouette = bridged.map((own, at) =>
    own || !around.touchesBorder[around.label[at] as number] ? 1 : 0,
  );
  const parts = await partsOf(silhouette, width, height, pause);
  const objectAt = new Int32Array(width * height);
  if (parts.sizes.length < 2) return { objectAt, kept: [] };
  const main = parts.sizes.indexOf(Math.max(...parts.sizes));

  const rims: Dot[] = [];
  for (let y = 0; y < height; y++) {
    const row = parts.label.subarray(y * width, (y + 1) * width);
    const left = row.indexOf(main);
    if (left >= 0) rims.push([left, y], [row.lastIndexOf(main), y]);
  }
  const hull = convexHull(rims);
  await pause();

  const others = label.map((ink, at) =>
    ink && parts.label[at] && parts.label[at] !== main ? 1 : 0,
  );
  const clusters = await partsOf(
    await dilated(others, width, height, long * NEAR, pause),
    width,
    height,
    pause,
  );
  const inked = new Uint32Array(clusters.sizes.length);
  const inHull = new Uint32Array(clusters.sizes.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      if (!others[at]) continue;
      const cluster = clusters.label[at] as number;
      (inked[cluster] as number)++;
      if (isInsideHull(hull, x, y)) (inHull[cluster] as number)++;
    }
    await pause();
  }
  const speck = width * height * SPECK;
  const objectOf = new Int32Array(parts.sizes.length);
  objectOf[main] = MAIN;
  for (let at = 0; at < others.length; at++) {
    if (!others[at]) continue;
    const cluster = clusters.label[at] as number;
    const ink = inked[cluster] as number;
    if (ink < speck) continue;
    objectOf[parts.label[at] as number] =
      (inHull[cluster] as number) > ink * INSIDE_SHARE ? MAIN : MAIN + cluster;
  }

  const objects = MAIN + clusters.sizes.length;
  const ink = new Uint32Array(objects);
  const isAtEdge = new Uint8Array(objects);
  const isOutside = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height || outside[y * width + x] === 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const object = objectOf[parts.label[at] as number] as number;
      objectAt[at] = object;
      if (!object || !label[at]) continue;
      (ink[object] as number)++;
      if (
        isOutside(x - AT_EDGE, y) ||
        isOutside(x + AT_EDGE, y) ||
        isOutside(x, y - AT_EDGE) ||
        isOutside(x, y + AT_EDGE)
      ) {
        isAtEdge[object] = 1;
      }
    }
    await pause();
  }
  const kept = Array.from(ink.keys())
    .filter((object) => ink[object] && (object === MAIN || !isAtEdge[object]))
    .sort(
      (p, q) => Number(q === MAIN) - Number(p === MAIN) || (ink[q] as number) - (ink[p] as number),
    );
  return { objectAt, kept };
}

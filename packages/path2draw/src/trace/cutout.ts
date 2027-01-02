import { findDrawings } from "./drawings.ts";
import type { Pause, Pixels } from "./ink.ts";
import { INK_LEVEL } from "./inks.ts";
import { dilated } from "./morph.ts";

/** A part of the picture that one can see through, and where its top left corner was */
export interface Cutout extends Pixels {
  readonly left: number;
  readonly top: number;
}

const MOST_IMAGES = 8;
const SOUGHT = { colors: 6, smallest: 4 };
const CLEAR_BELOW = 0.55 * INK_LEVEL;
const SOLID_ABOVE = 1.5 * INK_LEVEL;
const SOFT_EDGE = 2;
const MARGIN = 2;

export async function cutOut(pixels: Pixels, pause: Pause): Promise<Cutout[]> {
  const LEAST_SHARE_OF_INK = 0.3;
  const { width, height } = pixels;
  const { field, inked, objects } = await findDrawings(pixels, SOUGHT, pause);
  const { whitened } = field;
  const { level, label } = inked;
  const { objectAt } = objects;
  const kept = objects.kept.slice(0, MOST_IMAGES);
  if (!kept.length) return [];
  const near = await dilated(label, width, height, SOFT_EDGE, pause);
  const boxes = new Map(
    kept.map((object) => [object, { left: width, top: height, right: -1, bottom: -1 }]),
  );
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const box = label[at] ? boxes.get(objectAt[at] as number) : undefined;
      if (!box) continue;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x);
      box.bottom = Math.max(box.bottom, y);
    }
    await pause();
  }
  const cutouts: Cutout[] = [];
  for (const [object, box] of boxes) {
    const left = Math.max(0, box.left - MARGIN);
    const top = Math.max(0, box.top - MARGIN);
    const across = Math.min(width, box.right + 1 + MARGIN) - left;
    const down = Math.min(height, box.bottom + 1 + MARGIN) - top;
    const data = new Uint8ClampedArray(across * down * 4);
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const at = (top + y) * width + left + x;
        if (!near[at] || objectAt[at] !== object) continue;
        const alpha = ((level[at] as number) - CLEAR_BELOW) / (SOLID_ABOVE - CLEAR_BELOW);
        if (alpha <= 0) continue;
        const to = (y * across + x) * 4;
        const ink = Math.max(Math.min(1, alpha), LEAST_SHARE_OF_INK);
        for (let c = 0; c < 3; c++)
          data[to + c] = 255 - (255 - (whitened[at * 3 + c] as number)) / ink;
        data[to + 3] = alpha * 255;
      }
      await pause();
    }
    cutouts.push({ left, top, width: across, height: down, data });
  }
  return cutouts;
}

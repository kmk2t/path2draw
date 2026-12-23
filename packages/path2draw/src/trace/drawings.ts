import { findAreas } from "./areas.ts";
import { type Field, fieldOf } from "./field.ts";
import { flatBorder, layOnBackdrop, type Pause, type Pixels } from "./ink.ts";
import { dropFaintGrey, INK_LEVEL, type Inked, labelInks, scoreInk } from "./inks.ts";
import { type Objects, objectsOf } from "./objects.ts";

export const MOST_PIXELS_ALONG = 1280;

interface Sought {
  readonly colors: number;
  readonly smallest: number;
}

export interface Drawings {
  readonly field: Field;
  readonly inked: Inked;
  readonly objects: Objects;
}

export async function findDrawings(
  pixels: Pixels,
  { colors, smallest }: Sought,
  pause: Pause,
): Promise<Drawings> {
  const { width, height } = pixels;
  layOnBackdrop(pixels);
  await pause();
  const field = await fieldOf(pixels, flatBorder(pixels), pause);
  const level = await scoreInk(field, pause);
  const ink = { level, threshold: INK_LEVEL };
  const areas = await findAreas(ink, width, height, smallest, pause);
  const inked = await labelInks(field, level, areas.label, colors, pause);
  await dropFaintGrey(inked, field, pause);
  const objects = await objectsOf(inked.label, field, pause);
  const { label } = inked;
  const isKept = new Set(objects.kept);
  for (let at = 0; at < label.length; at++) {
    if (label[at] && !isKept.has(objects.objectAt[at] as number)) label[at] = 0;
  }
  return { field, inked, objects };
}

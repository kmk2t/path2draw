import type { ShapeDraft } from "../publicInterface.ts";
import { findAreas } from "./areas.ts";
import { type Field, fieldOf } from "./field.ts";
import { flatBorder, layOnBackdrop, type Pause, type Pixels } from "./ink.ts";
import { dropFaintGrey, INK_LEVEL, type Inked, labelInks, scoreInk } from "./inks.ts";
import { dilated } from "./morph.ts";
import { type Objects, objectsOf } from "./objects.ts";
import { canvasOf, readPixels } from "./pixels.ts";

const MOST_PIXELS_ALONG = 1280;
const MOST_IMAGES = 8;
const MOST_INKS = 6;
const SMALLEST_INK = 4;
const CLEAR_BELOW = 0.55 * INK_LEVEL;
const SOLID_ABOVE = 1.5 * INK_LEVEL;
const SOFT_EDGE = 2;
const MARGIN = 2;
const WEBP = "image/webp";
const WEBP_QUALITY = 0.9;
const MOST_PIXELS_ALONG_PNG = 1024;

export interface Drawings {
  readonly field: Field;
  readonly inked: Inked;
  readonly objects: Objects;
}

/** The ink of a drawing on paper, with the paper, its shadows and the desk left out, in objects. */
export async function findDrawings(pixels: Pixels, pause: Pause): Promise<Drawings> {
  const { width, height } = pixels;
  layOnBackdrop(pixels);
  await pause();
  const field = await fieldOf(pixels, flatBorder(pixels), pause);
  const level = await scoreInk(field, pause);
  const ink = { level, threshold: INK_LEVEL };
  const areas = await findAreas(ink, width, height, SMALLEST_INK, pause);
  const inked = await labelInks(field, level, areas.label, MOST_INKS, pause);
  await dropFaintGrey(inked, field, pause);
  const objects = await objectsOf(inked.label, field, pause);
  const { label } = inked;
  const isKept = new Set(objects.kept);
  for (let at = 0; at < label.length; at++) {
    if (label[at] && !isKept.has(objects.objectAt[at] as number)) label[at] = 0;
  }
  return { field, inked, objects };
}

function dataUrlOf(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL(WEBP, WEBP_QUALITY);
  const scale = MOST_PIXELS_ALONG_PNG / Math.max(canvas.width, canvas.height);
  if (url.startsWith(`data:${WEBP}`) || scale >= 1) return url;
  const small = canvasOf(
    Math.max(1, Math.round(canvas.width * scale)),
    Math.max(1, Math.round(canvas.height * scale)),
  );
  small.ctx.imageSmoothingQuality = "high";
  small.ctx.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height);
  return small.canvas.toDataURL();
}

/**
 * One image for each object: the pixels of the photo with the paper clear. The opacity is how much
 * of an ink a pixel is, and the color has the shadow and, at soft edges, the white of the paper
 * taken out.
 */
export async function traceCutouts(image: CanvasImageSource, pause: Pause): Promise<ShapeDraft[]> {
  const LEAST_SHARE_OF_INK = 0.3;
  const { pixels, scale } = readPixels(image, MOST_PIXELS_ALONG);
  const { width, height } = pixels;
  const { field, inked, objects } = await findDrawings(pixels, pause);
  const { even } = field;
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
  const inImage = (pixels: number) => Math.round(pixels * scale * 100) / 100;
  const shapes: ShapeDraft[] = [];
  for (const [object, box] of boxes) {
    const left = Math.max(0, box.left - MARGIN);
    const top = Math.max(0, box.top - MARGIN);
    const across = Math.min(width, box.right + 1 + MARGIN) - left;
    const down = Math.min(height, box.bottom + 1 + MARGIN) - top;
    const { canvas, ctx } = canvasOf(across, down);
    const cut = ctx.createImageData(across, down);
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const at = (top + y) * width + left + x;
        if (!near[at] || objectAt[at] !== object) continue;
        const alpha = ((level[at] as number) - CLEAR_BELOW) / (SOLID_ABOVE - CLEAR_BELOW);
        if (alpha <= 0) continue;
        const to = (y * across + x) * 4;
        const ink = Math.max(Math.min(1, alpha), LEAST_SHARE_OF_INK);
        for (let c = 0; c < 3; c++)
          cut.data[to + c] = 255 - (255 - (even[at * 3 + c] as number)) / ink;
        cut.data[to + 3] = alpha * 255;
      }
      await pause();
    }
    ctx.putImageData(cut, 0, 0);
    const [boxWidth, boxHeight] = [inImage(across), inImage(down)];
    shapes.push({
      d: `M0 0H${boxWidth}V${boxHeight}H0Z`,
      image: { src: dataUrlOf(canvas), width: boxWidth, height: boxHeight },
      transform: [1, 0, 0, 1, inImage(left), inImage(top)],
    });
    await pause();
  }
  return shapes;
}

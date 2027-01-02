import type { Bounds } from "../core/bounds.ts";
import { boundsWithEffects, overlaps } from "../core/drawn-bounds.ts";
import { compareZ } from "../core/fractional.ts";
import { IDENTITY, scaleOf } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Scene, Shape } from "../core/types.ts";
import { type DrawSceneOptions, drawOrdered } from "./draw.ts";
import { createSurface, type Surface } from "./surface.ts";

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Where the drawing is on the bitmap: a drawing point (x, y) is at the pixel (x * sx + tx, y * sy + ty) */
interface Placement {
  readonly sx: number;
  readonly sy: number;
  readonly tx: number;
  readonly ty: number;
}

/** Whole pixels of the bitmap */
interface PixelRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Layer {
  surface: Surface;
  shapes: readonly Shape[];
}

/** From about the characters of path data in 120 lines of the pen: below it, a redraw paints every shape */
const HEAVY = 40_000;
const WEIGHT_OF_A_SHAPE = 100;
const WEIGHT_OF_AN_EFFECT = 5_000;

function weightOf(shape: Shape): number {
  const { blur, shadowColor } = shape.style;
  const length = shape.type === "path" ? shape.d.length : shape.points.length * 5;
  return WEIGHT_OF_A_SHAPE + length + (blur || shadowColor !== undefined ? WEIGHT_OF_AN_EFFECT : 0);
}

function isHeavy(shapes: Iterable<Shape>): boolean {
  let weight = 0;
  for (const shape of shapes) {
    weight += weightOf(shape);
    if (weight >= HEAVY) return true;
  }
  return false;
}

/** Whether the shapes between the lowest and the topmost `live` one are few enough to paint on each redraw */
function canStayBetween(ordered: readonly Shape[], live: (shape: Shape) => boolean): boolean {
  const first = ordered.findIndex(live);
  if (first < 0) return true;
  const range = ordered.slice(first, ordered.findLastIndex(live) + 1);
  return !isHeavy(range.filter((shape) => !live(shape)));
}

/** Repainting more than this share of the bitmap in parts is no cheaper than painting all of it */
const MOST_IN_PARTS = 0.5;
const MOST_PARTS = 64;
/** How much smaller and larger the pictures are shown while the zoom changes, before they are painted again */
const SMALLEST_SCALE = 0.75;
const LARGEST_SCALE = 1.75;

/** The box of a text is of its font as measured: some letters reach over it, more so with another font */
function reachOf(shape: Shape): Bounds | null {
  const box = boundsWithEffects(shape);
  if (!box || shape.type !== "path" || !shape.text) return box;
  const over = (shape.text.size / 2) * scaleOf(shape.transform ?? IDENTITY);
  return {
    x: box.x - over,
    y: box.y - over,
    width: box.width + 2 * over,
    height: box.height + 2 * over,
  };
}

const areaOf = ({ left, top, right, bottom }: PixelRect): number => (right - left) * (bottom - top);

/** Whether both are drawn alike. What a draft leaves as it was is another object all the same */
function isAlike(a: Shape | undefined, b: Shape): boolean {
  if (a === b) return true;
  if (!a) return false;
  const names = Object.keys(a) as (keyof Shape)[];
  return (
    names.length === Object.keys(b).length &&
    names.every(
      (name) => a[name] === b[name] || JSON.stringify(a[name]) === JSON.stringify(b[name]),
    )
  );
}

const sameShapes = (a: readonly Shape[], b: readonly Shape[]): boolean =>
  a.length === b.length && b.every((shape, i) => isAlike(a[i], shape));

function trace(ctx: Context, rects: readonly PixelRect[]): void {
  ctx.beginPath();
  for (const { left, top, right, bottom } of rects) {
    ctx.rect(left, top, right - left, bottom - top);
  }
}

/** What is left of the bitmap around `inner` */
function around({ left, top, right, bottom }: PixelRect, width: number, height: number) {
  return [
    { left: 0, top: 0, right: width, bottom: top },
    { left: 0, top: bottom, right: width, bottom: height },
    { left: 0, top, right: left, bottom },
    { left: right, top, right: width, bottom },
  ].filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
}

/**
 * Draws the shapes of a scene as `drawShapes` does, but keeps the shapes that stay as they are in
 * pictures of the size of the canvas, so that a redraw of a drawing with many shapes paints only
 * what changed. A shape that is being drawn or moved (`live`) is painted on each redraw, between
 * the picture of the shapes under it and the picture of those over it.
 *
 * A pan moves the pictures by whole pixels, so the shapes can be up to half a pixel of the bitmap
 * from their place until the pictures are painted anew. A zoom scales them: `draw` returns `true`,
 * and the caller draws again with `sharp` once the zoom rests.
 */
export class StillLayers {
  #under: Layer | null = null;
  #over: Layer | null = null;
  #spare: Surface | null = null;
  #at: Placement = { sx: 0, sy: 0, tx: 0, ty: 0 };
  #width = 0;
  #height = 0;

  /** Forgets the pictures, for when something they show has changed (an image has loaded) */
  clear(): void {
    for (const surface of [this.#under?.surface, this.#over?.surface, this.#spare]) {
      // Safari frees the memory of a canvas late, unless it has no size
      if (surface) surface.canvas.width = surface.canvas.height = 0;
    }
    this.#under = this.#over = this.#spare = null;
  }

  /**
   * @param ctx Its transform is the view: a scale and a translation
   * @param paint Draws the shapes that are painted on each redraw. Without it, `drawOrdered`
   * @returns Whether the shapes are shown scaled, and so not sharp
   */
  draw(
    ctx: Context,
    scene: Pick<Scene, "shapes">,
    options: DrawSceneOptions & { view: Bounds },
    live: (shape: Shape) => boolean,
    sharp = false,
    paint: typeof drawOrdered = drawOrdered,
  ): boolean {
    const ordered = sortedShapes(scene);
    if (!isHeavy(ordered)) {
      this.clear();
      paint(ctx, ordered, options);
      return false;
    }
    if (paint !== drawOrdered && !canStayBetween(ordered, live)) {
      paint(ctx, ordered, options);
      return false;
    }
    const { a, d, e, f } = ctx.getTransform();
    const to: Placement = { sx: a, sy: d, tx: e, ty: f };
    const { width, height } = ctx.canvas;
    if (width !== this.#width || height !== this.#height) this.clear();
    this.#width = width;
    this.#height = height;

    const { under, moving, over } = this.#split(ordered, live);
    if (this.#under && (to.sx !== this.#at.sx || to.sy !== this.#at.sy)) {
      const asPainted =
        moving.length === 0 &&
        sameShapes(this.#under.shapes, under) &&
        sameShapes(this.#over?.shapes ?? [], over);
      if (!sharp && asPainted && this.#drawScaled(ctx, ordered, options, to)) return true;
      this.#under = this.#reused(this.#under);
      this.#over = this.#reused(this.#over);
    }
    if (this.#under) this.#pan(to, options);
    if (!this.#under?.shapes.length && !this.#over?.shapes.length) this.#at = to;

    this.#under ??= this.#newLayer();
    const below = this.#under;
    const merged = over.length === 0 ? (this.#over?.shapes ?? []) : [];
    const alone = under.length - merged.length;
    if (this.#over && merged.length > 0 && sameShapes(under.slice(alone), merged)) {
      this.#update(below, under.slice(0, alone), options);
      this.#blit(below.surface.ctx, this.#over);
      below.shapes = under;
    } else this.#update(below, under, options);
    if (over.length > 0) {
      this.#over ??= this.#newLayer();
      this.#update(this.#over, over, options);
    } else this.#over = this.#reused(this.#over);

    this.#blit(ctx, below);
    if (moving.length > 0) {
      const { sx, sy, tx, ty } = this.#at;
      ctx.save();
      ctx.setTransform(sx, 0, 0, sy, tx, ty);
      paint(ctx, moving, options);
      ctx.restore();
    }
    if (this.#over) this.#blit(ctx, this.#over);
    return false;
  }

  #split(ordered: readonly Shape[], live: (shape: Shape) => boolean) {
    const first = ordered.findIndex(live);
    if (first >= 0) {
      const end = ordered.findLastIndex(live) + 1;
      const moving = ordered.slice(first, end);
      // With many shapes between those that move, only the places they move over are painted again
      if (!isHeavy(moving.filter((shape) => !live(shape)))) {
        return { under: ordered.slice(0, first), moving, over: ordered.slice(end) };
      }
    }
    // The pictures stay split where they are, so that the next move of the same shape is quick too
    const lowestOver = this.#over?.shapes[0];
    const at = lowestOver ? ordered.findIndex((shape) => compareZ(shape, lowestOver) >= 0) : -1;
    const split = at < 0 ? ordered.length : at;
    return { under: ordered.slice(0, split), moving: [], over: ordered.slice(split) };
  }

  #newSurface(): Surface {
    const surface = createSurface(this.#width, this.#height);
    // The browser can drop what a canvas in the background holds
    surface.canvas.addEventListener("contextrestored", () => this.clear());
    return surface;
  }

  #newLayer(): Layer {
    return { surface: this.#newSurface(), shapes: [] };
  }

  /** The layer with nothing on it */
  #reused(layer: Layer | null): Layer | null {
    if (!layer || layer.shapes.length === 0) return layer;
    this.#erase(layer.surface.ctx);
    return { surface: layer.surface, shapes: [] };
  }

  #erase(ctx: Context): void {
    ctx.resetTransform();
    ctx.clearRect(0, 0, this.#width, this.#height);
  }

  #blit(ctx: Context, { surface, shapes }: Layer): void {
    if (shapes.length === 0) return;
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(surface.canvas, 0, 0);
    ctx.restore();
  }

  #boxInPixels(shape: Shape): PixelRect | null {
    const box = reachOf(shape);
    if (!box) return null;
    const { sx, sy, tx, ty } = this.#at;
    const edge = 1;
    return {
      left: Math.max(0, Math.floor(box.x * sx + tx) - edge),
      top: Math.max(0, Math.floor(box.y * sy + ty) - edge),
      right: Math.min(this.#width, Math.ceil((box.x + box.width) * sx + tx) + edge),
      bottom: Math.min(this.#height, Math.ceil((box.y + box.height) * sy + ty) + edge),
    };
  }

  /** The shapes that show in one of `rects`, at the placement `at` */
  #shapesIn(shapes: readonly Shape[], rects: readonly PixelRect[], at: Placement): Shape[] {
    const parts = rects.map(({ left, top, right, bottom }) => ({
      x: (left - at.tx) / at.sx,
      y: (top - at.ty) / at.sy,
      width: (right - left) / at.sx,
      height: (bottom - top) / at.sy,
    }));
    return shapes.filter((shape) => {
      const box = reachOf(shape);
      return !box || parts.some((part) => overlaps(box, part));
    });
  }

  /** Paints `shapes` in `rects` only, over what is there */
  #paintIn(
    ctx: Context,
    shapes: readonly Shape[],
    rects: readonly PixelRect[],
    at: Placement,
    { cache, images }: DrawSceneOptions,
  ): void {
    ctx.save();
    ctx.resetTransform();
    trace(ctx, rects);
    ctx.clip();
    ctx.setTransform(at.sx, 0, 0, at.sy, at.tx, at.ty);
    drawOrdered(ctx, this.#shapesIn(shapes, rects, at), {
      ...(cache && { cache }),
      ...(images && { images }),
    });
    ctx.restore();
  }

  #repaint(layer: Layer, rects: readonly PixelRect[], options: DrawSceneOptions): void {
    if (rects.length === 0) return;
    const { ctx } = layer.surface;
    ctx.resetTransform();
    for (const { left, top, right, bottom } of rects) {
      ctx.clearRect(left, top, right - left, bottom - top);
    }
    this.#paintIn(ctx, layer.shapes, rects, this.#at, options);
  }

  #repaintAll(layer: Layer, options: DrawSceneOptions): void {
    this.#repaint(layer, [{ left: 0, top: 0, right: this.#width, bottom: this.#height }], options);
  }

  /** Makes the picture show `next`, painting only where it differs from what it shows */
  #update(layer: Layer, next: readonly Shape[], options: DrawSceneOptions): void {
    const before = layer.shapes;
    if (sameShapes(before, next)) return;
    layer.shapes = next;
    const kept = new Map(before.map((shape) => [shape.id, shape]));
    const added = next.filter(
      (shape) => !isAlike(kept.get(shape.id), shape) || !kept.delete(shape.id),
    );
    const removed = [...kept.values()];
    const allOnTop = removed.length === 0 && next[before.length] === added[0];
    if (allOnTop && next.length === before.length + added.length) {
      const whole = { left: 0, top: 0, right: this.#width, bottom: this.#height };
      this.#paintIn(layer.surface.ctx, added, [whole], this.#at, options);
      return;
    }
    const changed = [...removed, ...added].filter((shape) => !shape.hidden);
    const rects: PixelRect[] = [];
    let area = 0;
    for (const shape of changed) {
      const rect = this.#boxInPixels(shape);
      if (!rect || changed.length > MOST_PARTS) {
        this.#repaintAll(layer, options);
        return;
      }
      if (rect.right <= rect.left || rect.bottom <= rect.top) continue;
      rects.push(rect);
      area += areaOf(rect);
    }
    if (area > MOST_IN_PARTS * this.#width * this.#height) this.#repaintAll(layer, options);
    else this.#repaint(layer, rects, options);
  }

  /** Moves the pictures to `to`, which has the scale they have, by whole pixels */
  #pan(to: Placement, options: DrawSceneOptions): void {
    const x = Math.round(to.tx - this.#at.tx);
    const y = Math.round(to.ty - this.#at.ty);
    if (x === 0 && y === 0) return;
    const [width, height] = [this.#width, this.#height];
    const stays: PixelRect = {
      left: Math.min(width, Math.max(0, x)),
      top: Math.min(height, Math.max(0, y)),
      right: Math.max(0, Math.min(width, width + x)),
      bottom: Math.max(0, Math.min(height, height + y)),
    };
    const seenBefore = areaOf(stays) >= (1 - MOST_IN_PARTS) * width * height;
    this.#at = seenBefore ? { ...to, tx: this.#at.tx + x, ty: this.#at.ty + y } : to;
    for (const layer of [this.#under, this.#over]) {
      if (!layer || layer.shapes.length === 0) continue;
      if (!seenBefore) {
        this.#repaintAll(layer, options);
        continue;
      }
      this.#spare ??= this.#newSurface();
      const moved = this.#spare;
      this.#erase(moved.ctx);
      moved.ctx.drawImage(layer.surface.canvas, x, y);
      this.#spare = layer.surface;
      layer.surface = moved;
      this.#repaint(layer, around(stays, width, height), options);
    }
  }

  /** Shows the pictures at another scale, and paints the shapes only around them. `false` when that is not worth it */
  #drawScaled(
    ctx: Context,
    shapes: readonly Shape[],
    options: DrawSceneOptions,
    to: Placement,
  ): boolean {
    const at = this.#at;
    const [byX, byY] = [to.sx / at.sx, to.sy / at.sy];
    if (Math.min(byX, byY) < SMALLEST_SCALE || Math.max(byX, byY) > LARGEST_SCALE) return false;
    const [width, height] = [this.#width, this.#height];
    const x = to.tx - at.tx * byX;
    const y = to.ty - at.ty * byY;
    const inner: PixelRect = {
      left: Math.min(width, Math.max(0, Math.ceil(x))),
      top: Math.min(height, Math.max(0, Math.ceil(y))),
      right: Math.max(0, Math.min(width, Math.floor(x + width * byX))),
      bottom: Math.max(0, Math.min(height, Math.floor(y + height * byY))),
    };
    if (inner.right <= inner.left || inner.bottom <= inner.top) return false;
    if (areaOf(inner) < (1 - MOST_IN_PARTS) * width * height) return false;
    ctx.save();
    ctx.resetTransform();
    trace(ctx, [inner]);
    ctx.clip();
    for (const layer of [this.#under, this.#over]) {
      if (layer?.shapes.length) {
        ctx.drawImage(layer.surface.canvas, x, y, width * byX, height * byY);
      }
    }
    ctx.restore();
    const rest = around(inner, width, height);
    if (rest.length > 0) this.#paintIn(ctx, shapes, rest, to, options);
    return true;
  }
}

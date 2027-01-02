import type { Bounds } from "../core/bounds.ts";
import { BLUR_REACH_IN_SIGMAS, boundsWithEffects, overlaps } from "../core/drawn-bounds.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY } from "../core/matrix.ts";
import { asSeen } from "../core/morph-pairs.ts";
import { sortedShapes } from "../core/patch.ts";
import { traceStroke } from "../core/stroke.ts";
import { resolveStyle } from "../core/style.ts";
import { baselineOf, textLines } from "../core/text.ts";
import { tracePath } from "../core/trace-path.ts";
import type { Scene, Shape, ShapeText } from "../core/types.ts";
import type { ImageStore } from "./images.ts";
import { createSurface, type Surface } from "./surface.ts";

export interface DrawSceneOptions {
  /** Storage for each shape's Path2D. The Path2D of the same shape (the same object) is not rebuilt (used only when `Path2D` is available) */
  cache?: { get(shape: Shape): Path2D | undefined; set(shape: Shape, path: Path2D): unknown };
  images?: Pick<ImageStore, "get">;
}

/** Turns one shape into a standard `Path2D`. */
export function shapePath(shape: Shape): Path2D {
  if (shape.type === "path") return new Path2D(shape.d);
  const path = new Path2D();
  traceStroke(path, shape);
  return path;
}

function traceShape(ctx: CanvasPath & { beginPath(): void }, shape: Shape): void {
  ctx.beginPath();
  if (shape.type === "path") tracePath(ctx, shape.d);
  else traceStroke(ctx, shape);
}

/**
 * Draws `scene` onto ctx. First clears everything, fills the background, then stacks the shapes in ascending order of `z`.
 * If `globalThis.Path2D` is missing, does not build a path and draws each shape directly into ctx.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  scene: Scene,
  options: DrawSceneOptions = {},
): void {
  clearScene(ctx, scene);
  drawShapes(ctx, asSeen(scene), options);
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Clears `area` (in drawing units; default the sheet) and fills it with the background. */
export function clearScene(
  ctx: Context,
  scene: Pick<Scene, "width" | "height" | "background">,
  { x, y, width, height }: Bounds = { x: 0, y: 0, width: scene.width, height: scene.height },
): void {
  ctx.clearRect(x, y, width, height);
  if (scene.background === undefined) return;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = scene.background;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
}

/** The line along `d`, and of the fill, the text or the image what is in `clip` (both in the units of the shape before its `transform`) */
export interface PartOfShape {
  readonly d: string;
  readonly clip: readonly Bounds[];
}

interface DrawShapesOptions extends DrawSceneOptions {
  /** In drawing units. The shapes whose drawn box (`boundsWithEffects`) is outside of it are not drawn */
  view?: Bounds;
  /** Draws only a part of a shape */
  partOf?(shape: Shape): PartOfShape | undefined;
}

export function fillTextLines(ctx: Context, { value, size, family }: Readonly<ShapeText>): void {
  ctx.font = `${size}px ${family}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.direction = "ltr";
  textLines(value).forEach((line, i) => {
    ctx.fillText(line, 0, baselineOf(i, size));
  });
}

const layers: Surface[] = [];

const MAX_LAYER_SIGMA_PX = 2;

/**
 * Paints on a layer, blurs it by `blur` drawing units, and draws it on `ctx` in one go, so that all
 * that `paint` draws in `box` has one shadow. The blur is copies of the layer laid over each other,
 * first along x and then along y: Safari has no `filter` of the context.
 */
function paintOnLayer(ctx: Context, box: Bounds, blur: number, paint: (to: Context) => void): void {
  const { a, d, e, f } = ctx.getTransform();
  const sigma = blur * a;
  const scale = Math.min(1, MAX_LAYER_SIGMA_PX / sigma);
  const visibleSpan = (start: number, size: number, canvasSize: number, offset: number) => {
    const reach = Math.abs(offset) + BLUR_REACH_IN_SIGMAS * (ctx.shadowBlur / 2 + sigma);
    const from = Math.floor(Math.max(start, -reach));
    return [from, Math.ceil(Math.min(start + size, canvasSize + reach)) - from] as const;
  };
  const [x, width] = visibleSpan(box.x * a + e, box.width * a, ctx.canvas.width, ctx.shadowOffsetX);
  const [y, height] = visibleSpan(
    box.y * d + f,
    box.height * d,
    ctx.canvas.height,
    ctx.shadowOffsetY,
  );
  if (width <= 0 || height <= 0) return;
  // Two canvases kept for all drawings; a new size clears them
  const layer = (index: number): Surface => {
    layers[index] ??= createSurface(1, 1);
    const kept = layers[index] as Surface;
    kept.canvas.width = Math.ceil(width * scale);
    kept.canvas.height = Math.ceil(height * scale);
    return kept;
  };
  let { canvas, ctx: to } = layer(0);
  to.setTransform(a * scale, 0, 0, d * scale, (e - x) * scale, (f - y) * scale);
  paint(to);
  for (const axis of sigma ? [1, 0] : []) {
    const sharp = canvas;
    ({ canvas, ctx: to } = layer(axis));
    to.globalCompositeOperation = "lighter";
    for (let k = -6; k <= 6; k++) {
      const by = (k * sigma * scale) / 2;
      to.globalAlpha = Math.exp((k * k) / -8) / 5;
      to.drawImage(sharp, axis * by, (1 - axis) * by);
    }
  }
  ctx.setTransform(1 / scale, 0, 0, 1 / scale, x, y);
  ctx.drawImage(canvas, 0, 0);
}

export function drawShapes(
  ctx: Context,
  scene: Pick<Scene, "shapes">,
  options: DrawShapesOptions = {},
): void {
  drawOrdered(ctx, sortedShapes(scene), options);
}

/** As `drawShapes`, for shapes ordered from bottom to top. */
export function drawOrdered(
  ctx: Context,
  shapes: readonly Shape[],
  options: DrawShapesOptions = {},
): void {
  const { cache, view, images, partOf } = options;
  const hasPath2D = typeof globalThis.Path2D === "function";
  for (const shape of shapes) {
    const { fill, stroke, alpha, shadow, blur } = resolveStyle(shape.style);
    const text = shape.type === "path" && shape.text;
    const image = imageOf(shape);
    if (shape.hidden || (!image && !fill && (text || !stroke))) continue;
    const box = view || blur || shadow ? boundsWithEffects(shape) : null;
    if (view && box && !overlaps(box, view)) continue;
    const picture = image && images?.get(image);
    if (image && !picture) continue;
    let path: Path2D | undefined;
    if (hasPath2D && !text && !image) {
      path = cache?.get(shape);
      if (!path) {
        path = shapePath(shape);
        cache?.set(shape, path);
      }
    }
    const part = shape.type === "path" ? partOf?.(shape) : undefined;
    const paint = (to: Context): void => {
      to.transform(...(shape.transform ?? IDENTITY));
      to.globalAlpha = alpha;
      if (part) {
        to.save();
        to.beginPath();
        for (const { x, y, width, height } of part.clip) to.rect(x, y, width, height);
        to.clip();
      }
      paintInside(to);
      if (part) to.restore();
      if (stroke && !text && !image) paintLine(to);
    };
    const paintInside = (to: Context): void => {
      if (image && picture) {
        to.drawImage(picture, 0, 0, image.width, image.height);
      } else if (fill) {
        to.fillStyle = fill.color;
        if (text) fillTextLines(to, text);
        else if (path) to.fill(path, fill.rule);
        else {
          traceShape(to, shape);
          to.fill(fill.rule);
        }
      }
    };
    const paintLine = (to: Context): void => {
      if (!stroke) return;
      to.strokeStyle = stroke.color;
      to.lineWidth = stroke.width;
      to.lineCap = stroke.cap;
      to.lineJoin = stroke.join;
      to.miterLimit = stroke.miterLimit;
      to.setLineDash([...stroke.dash]);
      to.lineDashOffset = stroke.dashOffset;
      if (path && !part) to.stroke(path);
      else {
        to.beginPath();
        if (part) tracePath(to, part.d);
        else traceShape(to, shape);
        to.stroke();
      }
    };
    ctx.save();
    if (shadow) {
      // In pixels: the canvas does not transform a shadow
      const { a, d } = ctx.getTransform();
      ctx.shadowColor = shadow.color;
      ctx.shadowBlur = shadow.blur * a;
      ctx.shadowOffsetX = shadow.x * a;
      ctx.shadowOffsetY = shadow.y * d;
    }
    const twoShadows = shadow && fill && stroke && !text && !image;
    if (box && (blur || twoShadows || (part && shadow))) paintOnLayer(ctx, box, blur, paint);
    else paint(ctx);
    ctx.restore();
  }
}

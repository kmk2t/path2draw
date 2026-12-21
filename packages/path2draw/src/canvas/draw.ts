import type { Bounds } from "../core/bounds.ts";
import { drawnBounds, overlaps } from "../core/drawn-bounds.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { traceStroke } from "../core/stroke.ts";
import { resolveStyle } from "../core/style.ts";
import { baselineOf, textLines } from "../core/text.ts";
import { tracePath } from "../core/trace-path.ts";
import type { Scene, Shape, ShapeText } from "../core/types.ts";
import type { ImageStore } from "./images.ts";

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
  drawShapes(ctx, scene, options);
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Clears `area` (in drawing units; default the sheet) and fills it with the background. */
export function clearScene(
  ctx: Context,
  scene: Scene,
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

interface DrawShapesOptions extends DrawSceneOptions {
  /** In drawing units. The shapes whose drawn box (`drawnBounds`) is outside of it are not drawn */
  view?: Bounds;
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

// paintShapes (room/paint.ts) draws the shapes others are editing the same way: change both together
export function drawShapes(ctx: Context, scene: Scene, options: DrawShapesOptions = {}): void {
  const { cache, view, images } = options;
  const hasPath2D = typeof globalThis.Path2D === "function";
  for (const shape of sortedShapes(scene)) {
    const { fill, stroke, alpha } = resolveStyle(shape.style);
    const text = shape.type === "path" && shape.text;
    const image = imageOf(shape);
    if (shape.hidden || (!image && !fill && (text || !stroke))) continue;
    const drawn = view && drawnBounds(shape);
    if (view && drawn && !overlaps(drawn, view)) continue;
    if (image) {
      const element = images?.get(image);
      if (!element) continue;
      ctx.save();
      ctx.transform(...(shape.transform ?? IDENTITY));
      ctx.globalAlpha = alpha;
      ctx.drawImage(element, 0, 0, image.width, image.height);
      ctx.restore();
      continue;
    }
    let path: Path2D | undefined;
    if (hasPath2D && !text) {
      path = cache?.get(shape);
      if (!path) {
        path = shapePath(shape);
        cache?.set(shape, path);
      }
    }
    ctx.save();
    ctx.transform(...(shape.transform ?? IDENTITY));
    ctx.globalAlpha = alpha;
    if (text && fill) {
      ctx.fillStyle = fill.color;
      fillTextLines(ctx, text);
    } else if (fill) {
      ctx.fillStyle = fill.color;
      if (path) ctx.fill(path, fill.rule);
      else {
        traceShape(ctx, shape);
        ctx.fill(fill.rule);
      }
    }
    if (stroke && !text) {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = stroke.cap;
      ctx.lineJoin = stroke.join;
      ctx.miterLimit = stroke.miterLimit;
      ctx.setLineDash([...stroke.dash]);
      ctx.lineDashOffset = stroke.dashOffset;
      if (path) ctx.stroke(path);
      else {
        traceShape(ctx, shape);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

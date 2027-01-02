import type { Bounds } from "../core/bounds.ts";
import { sortedShapes } from "../core/data.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY } from "../core/matrix.ts";
import { type ResolvedStyle, resolveStyle } from "../core/style.ts";
import { baselineOf, textLines } from "../core/text.ts";
import type { Scene, Shape, ShapeText } from "../core/types.ts";
import { boxWithEffects, penLinePath } from "../wasm/shapes.ts";
import type { ImageStore } from "./images.ts";
import { createSurface, type Surface } from "./surface.ts";

export interface DrawSceneOptions {
  /** Storage for each shape's Path2D. The Path2D of the same shape (the same object) is not rebuilt */
  cache?: { get(shape: Shape): Path2D | undefined; set(shape: Shape, path: Path2D): unknown };
  images?: Pick<ImageStore, "get">;
}

/** Turns one shape into a standard `Path2D`. */
export const shapePath = (shape: Shape): Path2D =>
  shape.type === "path" ? new Path2D(shape.d) : penLinePath(shape);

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
  /** In drawing units. The shapes whose drawn box (with its effects) is outside of it are not drawn */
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
const BLUR_REACH_IN_SIGMAS = 3;

/** Whether the boxes share an area or touch. A number that is not one (NaN) counts as overlapping, so that the shape is drawn. */
const overlaps = (a: Bounds, b: Bounds): boolean =>
  !(a.x > b.x + b.width || b.x > a.x + a.width || a.y > b.y + b.height || b.y > a.y + a.height);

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

function setLine(ctx: Context, stroke: NonNullable<ResolvedStyle["stroke"]>): void {
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = stroke.cap;
  ctx.lineJoin = stroke.join;
  ctx.miterLimit = stroke.miterLimit;
  ctx.setLineDash([...stroke.dash]);
  ctx.lineDashOffset = stroke.dashOffset;
}

/** Whether a fill and a line of the two are painted alike. Neither has effects */
function isSameLook(a: ResolvedStyle, b: ResolvedStyle): boolean {
  const [one, two] = [a.stroke, b.stroke];
  const isSameLine =
    one === two ||
    (!!one &&
      !!two &&
      one.color === two.color &&
      one.width === two.width &&
      one.cap === two.cap &&
      one.join === two.join &&
      one.miterLimit === two.miterLimit &&
      one.dashOffset === two.dashOffset &&
      one.dash.length === two.dash.length &&
      one.dash.every((n, i) => n === two.dash[i]));
  return isSameLine && a.alpha === b.alpha && a.fill?.color === b.fill?.color;
}

/** As `drawShapes`, for shapes ordered from bottom to top. */
export function drawOrdered(
  ctx: Context,
  shapes: readonly Shape[],
  options: DrawShapesOptions = {},
): void {
  const { cache, view, images, partOf } = options;
  /** What the context is set to, for as long as shapes of one look follow each other */
  let look: ResolvedStyle | undefined;
  const leaveLook = (): void => {
    if (look) ctx.restore();
    look = undefined;
  };
  for (const shape of shapes) {
    const style = resolveStyle(shape.style);
    const { fill, stroke, alpha, shadow, blur } = style;
    const text = shape.type === "path" && shape.text;
    const image = imageOf(shape);
    if (shape.hidden || (!image && !fill && (text || !stroke))) continue;
    const box = view || blur || shadow ? boxWithEffects(shape) : null;
    if (view && box && !overlaps(box, view)) continue;
    const picture = image && images?.get(image);
    if (image && !picture) continue;
    let path: Path2D | undefined;
    if (!text && !image) {
      path = cache?.get(shape);
      if (!path) {
        path = shapePath(shape);
        cache?.set(shape, path);
      }
    }
    const part = shape.type === "path" ? partOf?.(shape) : undefined;
    if (path && !part && !shadow && !blur) {
      if (!look || !isSameLook(look, style)) {
        leaveLook();
        look = style;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (fill) ctx.fillStyle = fill.color;
        if (stroke) setLine(ctx, stroke);
      }
      if (shape.transform) {
        ctx.save();
        ctx.transform(...shape.transform);
      }
      if (fill) ctx.fill(path, fill.rule);
      if (stroke) ctx.stroke(path);
      if (shape.transform) ctx.restore();
      continue;
    }
    leaveLook();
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
      }
    };
    const paintLine = (to: Context): void => {
      if (!stroke) return;
      setLine(to, stroke);
      if (part) to.stroke(new Path2D(part.d));
      else if (path) to.stroke(path);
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
  leaveLook();
}

import { IDENTITY, isIdentity, multiply } from "../core/matrix.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape } from "../core/types.ts";
import { drawThrough } from "../filter/draw.ts";
import type { Leaf, Node } from "../filter/nodes.ts";
import { createSurface, drawShapes, type Surface } from "../pointer/internals.ts";

type Context = Parameters<typeof drawShapes>[0];
type Options = Parameters<typeof drawShapes>[2];

const alone = (shape: Shape): Pick<Scene, "shapes"> => ({ shapes: { [shape.id]: shape } });

function drawLeaf(ctx: Context, { shape, matrix, part }: Leaf, given: Options): void {
  const options = part ? { ...given, partOf: () => part } : given;
  if (isIdentity(matrix)) {
    drawShapes(ctx, alone(shape), options);
    return;
  }
  const { shadow, blur } = resolveStyle(shape.style);
  if (shadow || blur) {
    const transform = multiply(matrix, shape.transform ?? IDENTITY);
    drawShapes(ctx, alone({ ...shape, transform }), options);
    return;
  }
  const { view: _view, ...anywhere } = options ?? {};
  ctx.save();
  ctx.transform(...matrix);
  drawShapes(ctx, alone(shape), anywhere);
  ctx.restore();
}

const surfaces: Surface[] = [];

/** Paints what there is at a time. `depth`: how many pictures it is in */
export function paintNodes(
  ctx: Context,
  nodes: readonly Node[],
  options?: Options,
  depth = 0,
): void {
  for (const node of nodes) {
    if (!node.inside) drawLeaf(ctx, node, options);
    else if (node.stages) {
      // What is outside the view can come into it
      const { view: _view, ...anywhere } = options ?? {};
      const paint = (to: Context) => paintNodes(to, node.inside, anywhere, depth + 1);
      drawThrough(ctx, node.stages, paint, node.isTwice);
    } else drawFadedAsOne(ctx, node, options, depth);
  }
}

function drawFadedAsOne(
  ctx: Context,
  { opacity, box, inside }: Extract<Node, { readonly opacity: number }>,
  options: Options,
  depth: number,
): void {
  const { a, d, e, f } = ctx.getTransform();
  const edge = 1;
  const left = Math.max(0, Math.floor(box.x * a + e) - edge);
  const top = Math.max(0, Math.floor(box.y * d + f) - edge);
  const width = Math.min(ctx.canvas.width, Math.ceil((box.x + box.width) * a + e) + edge) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil((box.y + box.height) * d + f) + edge) - top;
  if (width <= 0 || height <= 0) return;
  surfaces[depth] ??= createSurface(1, 1);
  const layer = surfaces[depth] as Surface;
  layer.canvas.width = width;
  layer.canvas.height = height;
  layer.ctx.setTransform(a, 0, 0, d, e - left, f - top);
  paintNodes(layer.ctx, inside, options, depth + 1);
  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = opacity;
  ctx.drawImage(layer.canvas, left, top);
  ctx.restore();
}

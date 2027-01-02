import { applyToPoint, type Matrix } from "../core/matrix.ts";
import type { Patch, Scene, Shape, ShapeId } from "../core/types.ts";
import { touchable } from "./hit.ts";
import type { ToolEnv, ToolParts } from "./tool.ts";

export const DEFAULT_SELECTION_COLOR = "#2563eb";

const FRAME_DASH_CSS_PX = 4;
const FRAME_LINE_WIDTH_CSS_PX = 1;

export const shapeIn = (scene: Scene, id: ShapeId | null | undefined): Shape | undefined =>
  id != null && Object.hasOwn(scene.shapes, id) ? scene.shapes[id] : undefined;

export const selectedIn = (scene: Scene, env: Pick<ToolEnv, "selected">): Shape | undefined => {
  const shape = shapeIn(scene, env.selected?.());
  return shape && touchable(shape) ? shape : undefined;
};

/**
 * The selected shapes that a tool can touch, in the order of the selection. Without
 * `env.selection`, the shape of `env.selected`.
 */
export function selectedShapesIn(
  scene: Scene,
  env: Pick<ToolEnv, "selected" | "selection">,
): Shape[] {
  const ids = env.selection?.() ?? [env.selected?.()];
  return ids.flatMap((id) => {
    const shape = shapeIn(scene, id);
    return shape && touchable(shape) ? [shape] : [];
  });
}

/** Writes patches as one undo step. Whether there are any */
export function writeAsStep(store: ToolEnv["store"], patches: readonly Patch[]): boolean {
  if (patches.length === 0) return false;
  const step = store.beginStep();
  store.apply(patches);
  step.commit();
  return true;
}

export interface SelectionBox {
  matrix: Matrix;
  scale: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  gap: number;
}

export function cornersOf(box: SelectionBox, gap: number): [number, number][] {
  const { matrix, minX, minY, maxX, maxY } = box;
  return [
    [minX - gap, minY - gap],
    [maxX + gap, minY - gap],
    [maxX + gap, maxY + gap],
    [minX - gap, maxY + gap],
  ].map(([x, y]) => applyToPoint(matrix, x as number, y as number));
}

export type Point = [number, number];

const ROTATE_HANDLE_FROM_FRAME_CSS_PX = 24;

export function rotateHandleOf(
  box: SelectionBox,
  unitsPerCssPx: number,
): { stemStart: Point; center: Point } {
  const corners = cornersOf(box, box.gap) as [Point, Point, Point, Point];
  const middle = ([x0, y0]: Point, [x1, y1]: Point): Point => [(x0 + x1) / 2, (y0 + y1) / 2];
  const stemStart = middle(corners[0], corners[1]);
  const below = middle(corners[2], corners[3]);
  const [dx, dy] = [stemStart[0] - below[0], stemStart[1] - below[1]];
  const out = (ROTATE_HANDLE_FROM_FRAME_CSS_PX * unitsPerCssPx) / (Math.hypot(dx, dy) || 1);
  return { stemStart, center: [stemStart[0] + dx * out, stemStart[1] + dy * out] };
}

export const RESIZES_WITH_TWO_FINGERS = "~resizesWithTwoFingers";

export const resizesWithTwoFingers = (parts: ToolParts): ToolParts =>
  Object.assign(parts, { [RESIZES_WITH_TWO_FINGERS]: true });

export const toolResizesWithTwoFingers = (tool: unknown): boolean =>
  !!(tool as Record<string, unknown> | null)?.[RESIZES_WITH_TWO_FINGERS];

type OverlayArguments = Parameters<NonNullable<ToolParts["overlay"]>>;

export function strokeThinRect(
  ctx: OverlayArguments[0],
  unitsPerCssPx: number,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const dash = FRAME_DASH_CSS_PX * unitsPerCssPx;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = FRAME_LINE_WIDTH_CSS_PX * unitsPerCssPx;
  ctx.setLineDash([dash, dash]);
  ctx.strokeRect(x, y, width, height);
  ctx.restore();
}

export function strokeBox(
  ctx: OverlayArguments[0],
  unitsPerCssPx: number,
  color: string,
  box: SelectionBox,
  gap: number,
): void {
  ctx.save();
  ctx.transform(...box.matrix);
  strokeThinRect(
    ctx,
    unitsPerCssPx / box.scale,
    color,
    box.minX - gap,
    box.minY - gap,
    box.maxX - box.minX + gap * 2,
    box.maxY - box.minY + gap * 2,
  );
  ctx.restore();
}

/** As `strokeBox` for each, without dashes and with this part of its gap, but quick for very many */
export function strokeBoxes(
  ctx: OverlayArguments[0],
  unitsPerCssPx: number,
  color: string,
  boxes: readonly SelectionBox[],
  partOfGap: number,
): void {
  if (boxes.length === 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.setLineDash([]);
  const line = FRAME_LINE_WIDTH_CSS_PX * unitsPerCssPx;
  ctx.lineWidth = line;
  for (const box of boxes) {
    const { matrix, scale, minX, minY } = box;
    const [a, b, c, d, e, f] = matrix;
    const gap = box.gap * partOfGap;
    const [x, y] = [minX - gap, minY - gap];
    const [width, height] = [box.maxX - minX + gap * 2, box.maxY - minY + gap * 2];
    if (b === 0 && c === 0 && a === d && a > 0) {
      ctx.strokeRect(a * x + e, a * y + f, a * width, a * height);
      continue;
    }
    ctx.save();
    ctx.transform(...matrix);
    ctx.lineWidth = line / scale;
    ctx.strokeRect(x, y, width, height);
    ctx.restore();
  }
  ctx.restore();
}

export function strokeFrameAroundSelection(
  ctx: OverlayArguments[0],
  env: OverlayArguments[2],
  color: string | false,
): void {
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const box = env.frames(unitsPerCssPx).all;
  if (box && color !== false) strokeBox(ctx, unitsPerCssPx, color, box, box.gap);
}

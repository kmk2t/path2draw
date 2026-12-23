import { given, groupsOf, levelAround, levelsOf, partsOf } from "../core/groups.ts";
import { applyToPoint, IDENTITY, invert, type Matrix, scaleOf } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Patch, Scene, Shape, ShapeId } from "../core/types.ts";
import { localBox, touchable, touchableFor } from "./hit.ts";
import type { ToolEnv, ToolParts } from "./tool.ts";

export const DEFAULT_SELECTION_COLOR = "#2563eb";

const FRAME_GAP_CSS_PX = 4;
const FRAME_DASH_CSS_PX = 4;
const FRAME_LINE_WIDTH_CSS_PX = 1;
const FAINT = 0.4;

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

/** Whether the shape is in the drawing as it was at the press, and a tool may still change it. */
export const asPressed = (env: Pick<ToolEnv, "store" | "touchable">, pressed: Shape): boolean =>
  shapeIn(env.store.getScene(), pressed.id) === pressed && touchableFor(env, pressed);

/** The hidden and locked shapes that go along with the shapes: those of each group that is there whole. */
export const thoseAlong = (scene: Scene, shapes: readonly Shape[]): Shape[] =>
  given(
    sortedShapes(scene),
    shapes.map((shape) => shape.id),
  ).shapes.filter((shape) => !touchable(shape));

/**
 * Writes, as one undo step, the patches of the pressed shapes that are {@link asPressed}: a shape
 * someone else removed, changed, hid, locked or froze while it was pressed keeps what they wrote,
 * and so do the other pressed shapes of its outermost group, so that a group never comes apart.
 * A pressed shape that was hidden or locked already ({@link thoseAlong}) is written too.
 */
export function writeExisting(
  env: Pick<ToolEnv, "store" | "touchable" | "held">,
  pressed: readonly Shape[],
  patches: readonly Patch[],
): boolean {
  const { store } = env;
  const changed = pressed.filter((shape) =>
    touchable(shape)
      ? !asPressed(env, shape)
      : shapeIn(store.getScene(), shape.id) !== shape || env.held?.(shape),
  );
  const groupsChanged = new Set(changed.map((shape) => shape.groups?.[0]));
  const ids = new Set(
    pressed.flatMap((shape) => {
      const isChanged = shape.groups ? groupsChanged.has(shape.groups[0]) : changed.includes(shape);
      return isChanged ? [] : shape.id;
    }),
  );
  const kept = patches.filter((patch) => patch.op === "update" && ids.has(patch.id));
  if (kept.length === 0) return false;
  const step = store.beginStep();
  store.apply(kept);
  step.commit();
  return true;
}

export const scaledAround = (matrix: Matrix, factor: number, x: number, y: number): Matrix => {
  const [a, b, c, d, e, f] = matrix;
  return [
    a * factor,
    b * factor,
    c * factor,
    d * factor,
    x + (e - x) * factor,
    y + (f - y) * factor,
  ];
};

export interface SelectionBox {
  matrix: Matrix;
  scale: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  gap: number;
}

export function selectionBoxOf(shape: Shape, unitsPerCssPx: number): SelectionBox | null {
  const box = localBox(shape);
  if (!box) return null;
  const matrix = shape.transform ?? IDENTITY;
  const scale = scaleOf(matrix);
  const halfOutline = shape.style.strokeStyle ? (shape.style.lineWidth ?? 1) / 2 : 0;
  return {
    matrix,
    scale,
    minX: box.minX - halfOutline,
    minY: box.minY - halfOutline,
    maxX: box.maxX + halfOutline,
    maxY: box.maxY + halfOutline,
    gap: (FRAME_GAP_CSS_PX * unitsPerCssPx) / scale,
  };
}

/**
 * The box of the frame around the shapes: around the one shape in its own coordinates, or one box,
 * with its sides along the axes, around several.
 */
export function selectionBoxOfShapes(
  shapes: readonly Shape[],
  unitsPerCssPx: number,
): SelectionBox | null {
  const [only] = shapes;
  if (shapes.length === 1 && only) return selectionBoxOf(only, unitsPerCssPx);
  const corners = shapes.flatMap((shape) => {
    const box = selectionBoxOf(shape, unitsPerCssPx);
    return box ? cornersOf(box, 0) : [];
  });
  if (corners.length === 0) return null;
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return {
    matrix: IDENTITY,
    scale: 1,
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
    gap: FRAME_GAP_CSS_PX * unitsPerCssPx,
  };
}

const SMALLEST_RESIZED_SIDE_CSS_PX = 4;

export function smallestFactor(box: SelectionBox, unitsPerCssPx: number): number {
  const longerSide = Math.max(box.maxX - box.minX, box.maxY - box.minY) * box.scale;
  return Math.min(1, (SMALLEST_RESIZED_SIDE_CSS_PX * unitsPerCssPx) / longerSide);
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

/** The handle that rotates, out from the middle of the upper side of the frame (`from`). */
export function rotateHandleOf(
  box: SelectionBox,
  unitsPerCssPx: number,
): { from: Point; center: Point } {
  const corners = cornersOf(box, box.gap) as [Point, Point, Point, Point];
  const middle = ([x0, y0]: Point, [x1, y1]: Point): Point => [(x0 + x1) / 2, (y0 + y1) / 2];
  const from = middle(corners[0], corners[1]);
  const below = middle(corners[2], corners[3]);
  const [dx, dy] = [from[0] - below[0], from[1] - below[1]];
  const out = (ROTATE_HANDLE_FROM_FRAME_CSS_PX * unitsPerCssPx) / (Math.hypot(dx, dy) || 1);
  return { from, center: [from[0] + dx * out, from[1] + dy * out] };
}

export function frameContains(box: SelectionBox, x: number, y: number): boolean {
  const inverse = invert(box.matrix);
  if (!inverse) return false;
  const [lx, ly] = applyToPoint(inverse, x, y);
  const { minX, minY, maxX, maxY, gap } = box;
  return lx >= minX - gap && lx <= maxX + gap && ly >= minY - gap && ly <= maxY + gap;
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
  dashed = true,
): void {
  const dash = FRAME_DASH_CSS_PX * unitsPerCssPx;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = FRAME_LINE_WIDTH_CSS_PX * unitsPerCssPx;
  ctx.setLineDash(dashed ? [dash, dash] : []);
  ctx.strokeRect(x, y, width, height);
  ctx.restore();
}

function strokeBox(
  ctx: OverlayArguments[0],
  unitsPerCssPx: number,
  color: string,
  box: SelectionBox,
  gap: number,
  dashed?: boolean,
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
    dashed,
  );
  ctx.restore();
}

/**
 * A thin box around each group and each shape beside them while the selection has several, and a
 * faint frame around the group that the selection is a part of.
 */
export function strokeBoxAroundEachPart(
  ctx: OverlayArguments[0],
  scene: OverlayArguments[1],
  shapes: readonly Shape[],
  unitsPerCssPx: number,
  color: string,
): void {
  const [first] = shapes;
  if (!first) return;
  const groups = groupsOf(sortedShapes(scene));
  const levels = levelsOf(groups, first);
  const around = levels[levelAround(levels, shapes)];
  const outer = around && selectionBoxOfShapes(around, unitsPerCssPx);
  if (outer) {
    ctx.save();
    ctx.globalAlpha = FAINT;
    strokeBox(ctx, unitsPerCssPx, color, outer, outer.gap);
    ctx.restore();
  }
  const parts = partsOf(groups, shapes);
  if (parts.length < 2) return;
  for (const part of parts) {
    const box = selectionBoxOfShapes(part, unitsPerCssPx);
    if (box) strokeBox(ctx, unitsPerCssPx, color, box, box.gap / 4, false);
  }
}

export function strokeFrameAroundSelection(
  ctx: OverlayArguments[0],
  scene: OverlayArguments[1],
  env: OverlayArguments[2],
  color: string | false,
  turned?: SelectionBox,
): SelectionBox | null {
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const box = turned ?? selectionBoxOfShapes(selectedShapesIn(scene, env), unitsPerCssPx);
  if (box && color !== false) strokeBox(ctx, unitsPerCssPx, color, box, box.gap);
  return box;
}

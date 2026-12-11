import { applyToPoint, IDENTITY, invert, type Matrix, scaleOf } from "../core/matrix.ts";
import type { Scene, Shape, ShapeId } from "../core/types.ts";
import { localBox, touchable } from "./hit.ts";
import type { ToolEnv, ToolParts } from "./tool.ts";

export const DEFAULT_SELECTION_COLOR = "#2563eb";

const FRAME_GAP_CSS_PX = 4;
const FRAME_DASH_CSS_PX = 4;
const FRAME_LINE_WIDTH_CSS_PX = 1;

export const shapeIn = (scene: Scene, id: ShapeId | null | undefined): Shape | undefined =>
  id != null && Object.hasOwn(scene.shapes, id) ? scene.shapes[id] : undefined;

export const selectedIn = (scene: Scene, env: Pick<ToolEnv, "selected">): Shape | undefined => {
  const shape = shapeIn(scene, env.selected?.());
  return shape && touchable(shape) ? shape : undefined;
};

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

export function frameContains(box: SelectionBox, x: number, y: number): boolean {
  const inverse = invert(box.matrix);
  if (!inverse) return false;
  const [lx, ly] = applyToPoint(inverse, x, y);
  const { minX, minY, maxX, maxY, gap } = box;
  return lx >= minX - gap && lx <= maxX + gap && ly >= minY - gap && ly <= maxY + gap;
}

const RESIZES_WITH_TWO_FINGERS = "~resizesWithTwoFingers";

export const resizesWithTwoFingers = (parts: ToolParts): ToolParts =>
  Object.assign(parts, { [RESIZES_WITH_TWO_FINGERS]: true });

export const toolResizesWithTwoFingers = (tool: unknown): boolean =>
  !!(tool as Record<string, unknown> | null)?.[RESIZES_WITH_TWO_FINGERS];

type OverlayArguments = Parameters<NonNullable<ToolParts["overlay"]>>;

export function strokeFrameAroundSelectedShape(
  ctx: OverlayArguments[0],
  scene: OverlayArguments[1],
  env: OverlayArguments[2],
  color: string,
): Shape | undefined {
  const selected = selectedIn(scene, env);
  const box = selected && selectionBoxOf(selected, env.unitsPerPixel?.() ?? 1);
  if (box) {
    const unitsPerShapeCssPx = (env.unitsPerPixel?.() ?? 1) / box.scale;
    const dash = FRAME_DASH_CSS_PX * unitsPerShapeCssPx;
    const { gap } = box;
    ctx.save();
    ctx.transform(...box.matrix);
    ctx.strokeStyle = color;
    ctx.lineWidth = FRAME_LINE_WIDTH_CSS_PX * unitsPerShapeCssPx;
    ctx.setLineDash([dash, dash]);
    ctx.strokeRect(
      box.minX - gap,
      box.minY - gap,
      box.maxX - box.minX + gap * 2,
      box.maxY - box.minY + gap * 2,
    );
    ctx.restore();
  }
  return selected;
}

// The one file of path2draw/ui that reads the inside of path2draw (see CONTRIBUTING.md): the
// inspector shows a shape in the form the canvas draws it, and the bar of the selected shapes and
// Duplicate need the box around their lines, which the main entry does not give.
import { drawnBounds, exportBox } from "../core/drawn-bounds.ts";
import type { PathStyle, ShapeData, ShapeUpdate } from "../index.ts";
import { shapeGeometry } from "../pointer/shape-d.ts";
import { shapeFromData } from "../pointer/shape-data.ts";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const boxes = new WeakMap<readonly ShapeData[], Box>();

export function drawnBox(shapes: readonly ShapeData[]): Box {
  const kept = boxes.get(shapes);
  if (kept) return kept;
  const scene = {
    schema: 2 as const,
    width: Number.POSITIVE_INFINITY,
    height: Number.POSITIVE_INFINITY,
    shapes: {} as Record<string, ReturnType<typeof shapeFromData>>,
  };
  for (const shape of shapes) scene.shapes[shape.id] = shapeFromData(shape);
  const box = exportBox(scene);
  boxes.set(shapes, box);
  return box;
}

export function inkBox(shapes: readonly ShapeData[]): Box | null {
  const boxes = shapes.flatMap((shape) => drawnBounds(shapeFromData(shape)) ?? []);
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

export const boxWithoutSharpCorners = (shapes: readonly ShapeData[]): Box | null =>
  inkBox(shapes.map((shape) => ({ ...shape, style: { ...shape.style, lineJoin: "round" } })));

/** A shape as the canvas shows it: its path data with its transform applied (2 decimals) */
export function drawnPathData(shape: ShapeData): string | undefined {
  return shapeGeometry(shapeFromData(shape))?.d;
}

function styleAtScale(style: PathStyle, scale: number): PathStyle {
  const times = (n: number): number => +(n * scale).toPrecision(12);
  const { strokeStyle, lineWidth, lineDash, lineDashOffset } = style;
  return {
    ...style,
    ...(scale !== 1 &&
      (strokeStyle !== undefined || lineWidth !== undefined) && {
        lineWidth: times(lineWidth ?? 1),
      }),
    ...(lineDash && { lineDash: lineDash.map(times) }),
    ...(lineDashOffset !== undefined && { lineDashOffset: times(lineDashOffset) }),
  };
}

const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

/**
 * The item of `drawing.update` that gives a shape new path data in the form the canvas shows it
 * (as {@link drawnPathData} gives it): the transform goes, and the widths of the line take its
 * scale, so the line looks as wide as before.
 */
export function reshaped(shape: ShapeData, d: string): ShapeUpdate {
  const { id, transform } = shape;
  if (!transform) return { id, d };
  const [a, b, c, e] = transform;
  const scale = Math.sqrt(Math.abs(a * e - b * c));
  return { id, d, transform: IDENTITY, style: styleAtScale(shape.style, scale) };
}

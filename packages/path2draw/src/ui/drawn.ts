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

export function styleAtScale(style: PathStyle, scale: number): PathStyle {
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

type Matrix = NonNullable<ShapeData["transform"]>;

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/**
 * The item of `drawing.update` that gives a shape new path data in the form the canvas shows it
 * (as {@link drawnPathData} gives it): only `turn` stays of the transform, and the widths of the
 * line take its scale, so the line looks as wide as before. The form of a morph takes what `d` takes.
 */
export function reshaped(
  shape: ShapeData,
  d: string,
  { turn, rest }: Pick<Upright, "turn" | "rest"> = {
    turn: IDENTITY,
    rest: shape.transform ?? IDENTITY,
  },
): ShapeUpdate {
  const { id, transform, motion } = shape;
  if (!transform) return { id, d };
  const [a, b, c, e] = transform;
  const scale = Math.sqrt(Math.abs(a * e - b * c));
  const end = motion?.type === "morph" && drawnPathData({ ...shape, d: motion.d, transform: rest });
  return {
    id,
    d,
    transform: turn,
    style: styleAtScale(shape.style, scale),
    ...(end && {
      motion: {
        ...motion,
        d: end,
        ...(motion.style && { style: styleAtScale(motion.style, scale) }),
      },
    }),
  };
}

/** A shape before its turn: its transform is `turn` × `rest`, and `d` and `bounds` have only `rest` applied */
export interface Upright {
  readonly d: string;
  readonly bounds: Box | null;
  readonly turn: Matrix;
  readonly rest: Matrix;
}

const dropTrigError = (n: number) => +n.toFixed(12);

export function uprightOf(shape: ShapeData): Upright | undefined {
  const { transform = IDENTITY } = shape;
  const [a, b, c, e, x, y] = transform;
  const mirroredSideways = a < 0 && a * e - b * c < 0;
  const scaleX = Math.hypot(a, b) * (mirroredSideways ? -1 : 1);
  const [cos, sin] = scaleX === 0 ? [1, 0] : [a / scaleX, b / scaleX];
  const drawnByItsPath = !shape.image;
  if (cos === 1 && drawnByItsPath) {
    const geometry = shapeGeometry(shapeFromData(shape));
    return geometry && { ...geometry, turn: IDENTITY, rest: transform };
  }
  const skewX = dropTrigError(cos * c + sin * e);
  const scaleY = dropTrigError(cos * e - sin * c);
  const rest: Matrix = [dropTrigError(scaleX), 0, skewX, scaleY, 0, 0];
  const geometry = shapeGeometry(shapeFromData({ ...shape, transform: rest }));
  return geometry && { ...geometry, turn: [cos, sin, -sin, cos, x, y], rest };
}

const ROTATE_HANDLE_FROM_THE_LINE_CSS_PX = 28;

export function rotateHandleAt(
  shapes: readonly ShapeData[],
  box: Box,
  unitsPerCssPx: number,
): { x: number; y: number } | undefined {
  const out = ROTATE_HANDLE_FROM_THE_LINE_CSS_PX * unitsPerCssPx;
  const [only] = shapes;
  if (!only || shapes.length > 1) return { x: box.x + box.width / 2, y: box.y - out };
  const { bounds, turn, rest } = uprightOf(only) ?? {};
  if (!bounds || !turn || !rest) return undefined;
  const { strokeStyle, lineWidth = 1 } = only.style;
  const scale = Math.sqrt(Math.abs(rest[0] * rest[3]));
  const fromTheBounds = out + (strokeStyle ? (lineWidth * scale) / 2 : 0);
  const isUpsideDown = rest[3] < 0;
  const x = bounds.x + bounds.width / 2;
  const y = isUpsideDown ? bounds.y + bounds.height + fromTheBounds : bounds.y - fromTheBounds;
  const [cos, sin, minusSin, , left, top] = turn;
  return { x: cos * x + minusSin * y + left, y: sin * x + cos * y + top };
}

export function scaledByTransform(
  { id }: ShapeData,
  { turn, rest }: Upright,
  { x, y }: Box,
  sx: number,
  sy: number,
): ShapeUpdate {
  const transform = new DOMMatrix([...turn])
    .translate(x, y)
    .scale(sx, sy)
    .translate(-x, -y)
    .multiply(new DOMMatrix([...rest]));
  return { id, transform };
}

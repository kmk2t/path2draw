import { type Bounds, commandsBounds } from "../core/bounds.ts";
import { transformCommands } from "../core/commands.ts";
import { parsePathData } from "../core/parse.ts";
import { placingArea } from "../core/placing-area.ts";
import type { Drawing, PathStyle, ShapeData, ShapeText } from "../publicInterface.ts";

const COORDINATES =
  "Drawing units. The origin is the top-left corner of the drawing; x grows to the right and y grows downward.";
const INFINITE_COORDINATES =
  "Drawing units. The drawing is an infinite canvas: it has no edges, and x and y can be negative. x grows to the right and y grows downward. x, y, width and height are the part the person sees now.";

const drawnBounds = new WeakMap<ShapeData, Bounds | null>();

function boundsOf(shape: ShapeData): Bounds | null {
  const known = drawnBounds.get(shape);
  if (known !== undefined) return known;
  const { commands } = parsePathData(shape.d);
  const bounds = commandsBounds(
    shape.transform ? transformCommands(commands, shape.transform) : commands,
  );
  drawnBounds.set(shape, bounds);
  return bounds;
}

function union(a: Bounds | null, b: Bounds): Bounds {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

const round = (n: number): number => Math.round(n * 100) / 100 || 0;

const rounded = (bounds: Bounds | null): Bounds | null =>
  bounds && {
    x: round(bounds.x),
    y: round(bounds.y),
    width: round(bounds.width),
    height: round(bounds.height),
  };

export interface ShapeState {
  readonly id: string;
  readonly bounds: Bounds | null;
  readonly style: PathStyle;
  readonly text?: ShapeText;
  /** The size of an image shape; its picture is not given, only that it is there */
  readonly image?: { readonly width: number; readonly height: number };
  readonly hidden?: true;
  readonly locked?: true;
  readonly groups?: readonly string[];
  readonly d?: string;
  readonly transform?: readonly number[];
}

export interface DrawingState {
  /** Present on an infinite canvas, with `x` and `y`: then the size is of the part in view */
  readonly infinite?: true;
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  readonly coordinates: string;
  readonly shapes: readonly ShapeState[];
  readonly missingIds?: readonly string[];
  readonly visibleBounds: Bounds | null;
  readonly selectedIds: readonly string[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly defaults: {
    readonly color: string;
    readonly fill: string | null;
    readonly lineWidth: number;
  };
}

export interface StateOptions {
  readonly ids?: readonly string[] | undefined;
  readonly includePathData?: boolean | undefined;
}

export function drawingState(drawing: Drawing, options: StateOptions = {}): DrawingState {
  const wanted = options.ids && new Set(options.ids);
  const withPathData = options.includePathData === true || wanted !== undefined;
  const shapes: ShapeState[] = [];
  let visible: Bounds | null = null;
  for (const shape of drawing.shapes) {
    const bounds = boundsOf(shape);
    if (bounds && !shape.hidden) visible = union(visible, bounds);
    if (wanted && !wanted.has(shape.id)) continue;
    const { id, style, hidden, locked, groups, d, transform, text, image } = shape;
    shapes.push({
      id,
      bounds: rounded(bounds),
      style,
      ...(text && { text }),
      ...(image && { image: { width: image.width, height: image.height } }),
      ...(hidden && { hidden }),
      ...(locked && { locked }),
      ...(groups && { groups }),
      ...(withPathData && { d, ...(transform && { transform }) }),
    });
  }
  const found = new Set(shapes.map((shape) => shape.id));
  const missingIds = wanted ? [...wanted].filter((id) => !found.has(id)) : [];
  const infinite = !Number.isFinite(drawing.width);
  const inView = infinite && placingArea(drawing);
  return {
    ...(inView
      ? {
          infinite: true as const,
          x: round(inView.x),
          y: round(inView.y),
          width: round(inView.width),
          height: round(inView.height),
          coordinates: INFINITE_COORDINATES,
        }
      : { width: drawing.width, height: drawing.height, coordinates: COORDINATES }),
    shapes,
    ...(missingIds.length > 0 && { missingIds }),
    visibleBounds: rounded(visible),
    selectedIds: drawing.selection.ids,
    canUndo: drawing.canUndo,
    canRedo: drawing.canRedo,
    defaults: { color: drawing.color, fill: drawing.fill, lineWidth: drawing.lineWidth },
  };
}

const BOUNDS_SCHEMA = {
  type: "object",
  description:
    "A box in drawing units, around the shape as it is drawn (the curves, not the width of the line)",
  properties: {
    x: { type: "number" },
    y: { type: "number" },
    width: { type: "number" },
    height: { type: "number" },
  },
  required: ["x", "y", "width", "height"],
} as const;

const NULLABLE_BOUNDS_SCHEMA = { anyOf: [BOUNDS_SCHEMA, { type: "null" }] } as const;

export const STATE_SCHEMA = {
  type: "object",
  properties: {
    infinite: {
      type: "boolean",
      description:
        "Present and true when the drawing is an infinite canvas: then x, y, width and height are the part the person sees now",
    },
    x: { type: "number", description: "The left of the part in view (infinite canvas only)" },
    y: { type: "number", description: "The top of the part in view (infinite canvas only)" },
    width: {
      type: "number",
      description: "The width of the drawing (of the part in view on an infinite canvas)",
    },
    height: {
      type: "number",
      description: "The height of the drawing (of the part in view on an infinite canvas)",
    },
    coordinates: { type: "string", description: "How to read every place and size" },
    shapes: {
      type: "array",
      description: "The shapes, from the bottom of the stack to the top",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "Names the shape in the other tools" },
          bounds: NULLABLE_BOUNDS_SCHEMA,
          style: {
            type: "object",
            description:
              "How the shape is painted, with the names of CanvasRenderingContext2D (strokeStyle, fillStyle, lineWidth, lineCap, lineJoin, lineDash, globalAlpha …)",
          },
          text: {
            type: "object",
            properties: {
              value: { type: "string", description: "The words; a line break starts a new line" },
              size: { type: "number", description: "The size of the font, before the transform" },
              family: { type: "string", enum: ["sans-serif", "serif", "monospace"] },
            },
            required: ["value", "size", "family"],
            description:
              "Present on a text shape: its words, drawn in style.fillStyle. Its bounds and d are the box of the text",
          },
          image: {
            type: "object",
            properties: {
              width: {
                type: "number",
                description: "The width of the picture, before the transform",
              },
              height: {
                type: "number",
                description: "The height of the picture, before the transform",
              },
            },
            required: ["width", "height"],
            description:
              "Present on an image shape: a placed picture. Its bounds and d are the box it fills; the picture itself is not given",
          },
          hidden: { type: "boolean", description: "Present and true while the shape is hidden" },
          locked: {
            type: "boolean",
            description: "Present and true while the person cannot select or move the shape",
          },
          groups: {
            type: "array",
            items: { type: "string" },
            description:
              "Present on a shape in a group: the ids of its groups, from the outermost in. The person selects and moves the shapes of a group together",
          },
          d: {
            type: "string",
            description: "The SVG path data of the shape, before its transform",
          },
          transform: {
            type: "array",
            items: { type: "number" },
            description: "Where the shape is drawn, as the a, b, c, d, e, f of a 2D matrix",
          },
        },
        required: ["id", "bounds", "style"],
      },
    },
    missingIds: {
      type: "array",
      items: { type: "string" },
      description: "Ids asked for that no shape has",
    },
    visibleBounds: {
      ...NULLABLE_BOUNDS_SCHEMA,
      description: "The box around every shape that is not hidden; null when there is none",
    },
    selectedIds: {
      type: "array",
      items: { type: "string" },
      description: "The ids of the shapes the person has selected",
    },
    canUndo: { type: "boolean" },
    canRedo: { type: "boolean" },
    defaults: {
      type: "object",
      description: "The color, fill and line width of the next shape the person draws",
      properties: {
        color: { type: "string" },
        fill: { type: ["string", "null"] },
        lineWidth: { type: "number" },
      },
      required: ["color", "fill", "lineWidth"],
    },
  },
  required: [
    "width",
    "height",
    "coordinates",
    "shapes",
    "visibleBounds",
    "selectedIds",
    "canUndo",
    "canRedo",
    "defaults",
  ],
} as const;

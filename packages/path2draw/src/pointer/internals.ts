import type { ImageStore } from "../canvas/images.ts";
import type { Bounds } from "../core/bounds.ts";
import { parsePathData } from "../core/parse.ts";
import type { Patch } from "../core/types.ts";
import { validateShape } from "../core/validate.ts";
import type {
  Drawing,
  DrawingChange,
  DrawingPlayer,
  ShapeChanges,
  ShapeData,
  ShapeDraft,
  ToAnimatedSVGOptions,
} from "../publicInterface.ts";
import { shapeGeometry } from "./shape-d.ts";
import { shapeFromData } from "./shape-data.ts";
import type { ToolEnvBetweenPresses } from "./tool.ts";

/** How the canvas draws, for the shapes path2draw/room draws while someone else moves them, and the texts of the layers. */
export { drawOrdered, drawShapes, fillTextLines, type PartOfShape } from "../canvas/draw.ts";
export { paintedWith } from "../canvas/painted-with.ts";
export { createSurface, type Surface } from "../canvas/surface.ts";
export { sceneFromData, withPathsOnly } from "../core/data.ts";
export { zBetween } from "../core/fractional.ts";
export {
  filtersOfGroup,
  type Groups,
  given,
  grouped,
  groupsOf,
  idOf,
  levelAround,
  levelsOf,
  motionOfGroup,
  partsOf,
  pathsOf,
} from "../core/groups.ts";
export { newShapeId } from "../core/id.ts";
export { fromDOMMatrix2DInit, type Matrix, multiply } from "../core/matrix.ts";
export { sameValues } from "../core/shape-changes.ts";
export { type Theme, themeOf } from "../core/theme.ts";
export type { Patch } from "../core/types.ts";
export { DEFAULT_SELECTION_COLOR } from "./frame.ts";
export { shapeGeometry } from "./shape-d.ts";
export { shapeFromData } from "./shape-data.ts";
export { textBox } from "./text-box.ts";
export { type SizableField, textSizings } from "./text-sizing.ts";
export type { DrawFrame, LiveMoment, MotionsOfDrawing, Playing } from "./tool.ts";

/**
 * What the modules of this package reach in a drawing besides its public members. No entry of
 * the package exports it, so no user sees it.
 */
export interface DrawingInternals {
  /** See {@link writeShapes}. */
  writeShapes(changes: ShapeChanges): boolean;
  /** See {@link onWrite}. */
  onWrite(listener: (change: DrawingChange) => void): () => void;
  /** See {@link freezeShapes}. */
  freezeShapes(ids: Iterable<string>): void;
  /** See {@link frozenShapes}. */
  frozenShapes(): ReadonlySet<string>;
  /** See {@link onFreeze}. */
  onFreeze(listener: () => void): () => void;
  readonly canvas: HTMLCanvasElement;
  readonly env?: ToolEnvBetweenPresses | undefined;
  patchesOf?(items: readonly ShapeDraft[]): NewShapes;
  /** As `alignShapes`, where the drawing works that out itself. Without `place` the gaps become the same */
  align?(ids: readonly string[], axis: 0 | 1, place?: number): string[] | undefined;
  destroyed?(): boolean;
  onPaint(painter: Painter): () => void;
  readonly images?: Pick<ImageStore, "get">;
  insetStart?(inset: Inset): void;
}

export interface NewShapes {
  readonly ids: readonly string[];
  readonly patches: readonly Patch[];
}

export interface Inset {
  readonly x: number;
  readonly y: number;
}

export interface PlayerInternals {
  moves(id?: string): boolean;
  readonly previewing: boolean;
  preview(id: string): void;
  /** Ends `play` and `preview`. What is live goes on. */
  end(): void;
  /**
   * Shows the motions while the drawing is edited, again and again, until `stop` or `false`: all but
   * those of the selected shapes, which are at rest.
   */
  live: boolean;
  toSVG(options?: ToAnimatedSVGOptions): string;
  onChange(listener: () => void): () => void;
}

export const playerInternals = new WeakMap<DrawingPlayer, PlayerInternals>();

/** The internals of each drawing `draw` made, and of the drawing `path2draw/ui` stands in with. */
export const internals = new WeakMap<Drawing, DrawingInternals>();

/**
 * Writes shapes outside the history: a `ShapeData` puts the shape whole, `null` removes it. It
 * writes the scene, the open step, every scene of undo and redo and the scene a press began on,
 * so `undo()`, `redo()` and a cancelled press keep it; it is no undo step of its own and calls no
 * listener of `onChange`. It shows at once, also while a tool is pressed, and the press goes on.
 * A shape the same as the one there (compared by its values) changes nothing. A broken shape, or
 * one that is not SVG path data, is skipped: returns `false` if any was.
 */
export function writeShapes(drawing: Drawing, changes: ShapeChanges): boolean {
  return internals.get(drawing)?.writeShapes(changes) ?? false;
}

/**
 * Calls `listener` with what {@link writeShapes} changed (the shapes, and the selection when a
 * selected shape is gone), as `onChange` does for every other change. Returns a function that
 * stops it.
 */
export function onWrite(drawing: Drawing, listener: (change: DrawingChange) => void): () => void {
  return internals.get(drawing)?.onWrite(listener) ?? (() => {});
}

const NOT_FROZEN: ReadonlySet<string> = new Set();

/**
 * Replaces the shapes that are frozen: the ids of the shapes someone else is editing now. A frozen
 * shape is drawn and exported, and the tools and `select` leave it alone as they leave a locked
 * shape (a frozen shape that is selected leaves the selection). An id may be of no shape yet: it
 * holds once a shape with that id is there. Freezing is not part of the drawing: `toJSON()` has
 * none of it, it is no undo step and calls no listener of `onChange`. `update`, `remove`, `undo`,
 * `redo` and {@link writeShapes} still change a frozen shape, and `shapeAt` still finds it.
 * Whoever freezes keeps the shapes the user has selected out of the ids.
 */
export function freezeShapes(drawing: Drawing, ids: Iterable<string>): void {
  internals.get(drawing)?.freezeShapes(ids);
}

/** The ids {@link freezeShapes} got last. None for no drawing, and for one without the internals. */
export function frozenShapes(drawing: Drawing | undefined): ReadonlySet<string> {
  return (drawing && internals.get(drawing))?.frozenShapes() ?? NOT_FROZEN;
}

/**
 * Calls `listener` after {@link freezeShapes} changed which shapes are frozen. Returns a function
 * that stops it.
 */
export function onFreeze(drawing: Drawing, listener: () => void): () => void {
  return internals.get(drawing)?.onFreeze(listener) ?? (() => {});
}

export function imagesOf(drawing: Drawing): Pick<ImageStore, "get"> | undefined {
  return internals.get(drawing)?.images;
}

export function insetStart(drawing: Drawing, inset: Inset): void {
  internals.get(drawing)?.insetStart?.(inset);
}

export function isDestroyed(drawing: Drawing): boolean {
  return internals.get(drawing)?.destroyed?.() ?? false;
}

export function toolEnvOf(drawing: Drawing): ToolEnvBetweenPresses | undefined {
  return internals.get(drawing)?.env;
}

export function patchesOf(drawing: Drawing, items: readonly ShapeDraft[]): NewShapes | undefined {
  return internals.get(drawing)?.patchesOf?.(items);
}

export const alignIn = (
  drawing: Drawing,
  ...given: Parameters<NonNullable<DrawingInternals["align"]>>
): string[] | undefined => internals.get(drawing)?.align?.(...given);

export function canvasOf(drawing: Drawing): HTMLCanvasElement | undefined {
  return internals.get(drawing)?.canvas;
}

export function drawnShape(
  data: ShapeData,
): { readonly d: string; readonly bounds: Readonly<Bounds> | null } | undefined {
  return shapeGeometry(shapeFromData(data));
}

export function checkedShape(id: string, value: unknown): ShapeData | undefined {
  // Same check as shapeToWrite (attach.ts): change both together. A copy, so that a page without
  // path2draw/room keeps its bytes.
  let shape: ShapeData & { type?: unknown };
  try {
    shape = { type: "path", ...(structuredClone(value) as ShapeData) };
  } catch {
    return undefined;
  }
  return validateShape(shape).ok &&
    shape.type === "path" &&
    shape.id === id &&
    !parsePathData(shape.d).error &&
    !(shape.motion?.type === "morph" && parsePathData(shape.motion.d ?? "").error)
    ? shape
    : undefined;
}

export type Painter = (ctx: CanvasRenderingContext2D, unitsPerPixel: number) => void;

export function onPaint(drawing: Drawing, painter: Painter): () => void {
  return internals.get(drawing)?.onPaint(painter) ?? (() => {});
}

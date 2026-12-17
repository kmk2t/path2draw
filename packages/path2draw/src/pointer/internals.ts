import type { Drawing, DrawingChange, ShapeChanges } from "../publicInterface.ts";

/**
 * What the modules of this package reach in a drawing besides its public members. No entry of
 * the package exports it, so no user sees it.
 */
export interface DrawingInternals {
  /** See {@link writeShapes}. */
  writeShapes(changes: ShapeChanges): boolean;
  /** See {@link onWrite}. */
  onWrite(listener: (change: DrawingChange) => void): () => void;
}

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

import type { Scene, Shape, ShapeId } from "./types.ts";

type Shapes = Scene["shapes"];

/** Shapes by id: a shape to put, or `null` to remove. */
export type ShapeChanges = Readonly<Record<ShapeId, Shape | null>>;

/**
 * The shapes that differ between two versions of a scene, compared by reference (a written shape is
 * a new object): each one as it is in `after`, or `null` if `after` does not have it.
 */
export function changedShapes(before: Shapes, after: Shapes): Record<ShapeId, Shape | null> {
  const changed: Record<ShapeId, Shape | null> = {};
  if (before === after) return changed;
  for (const id of Object.keys(after)) {
    if (!Object.hasOwn(before, id) || before[id] !== after[id]) changed[id] = after[id] as Shape;
  }
  for (const id of Object.keys(before)) {
    if (!Object.hasOwn(after, id)) changed[id] = null;
  }
  return changed;
}

/** `shapes` with `changes` written over it: the same object if nothing changes. */
export function withChanges(shapes: Shapes, changes: ShapeChanges): Shapes {
  let next = shapes;
  for (const [id, shape] of Object.entries(changes)) {
    const has = Object.hasOwn(next, id);
    if (shape ? has && next[id] === shape : !has) continue;
    if (next === shapes) next = { ...shapes };
    if (shape) next[id] = shape;
    else delete next[id];
  }
  return next;
}

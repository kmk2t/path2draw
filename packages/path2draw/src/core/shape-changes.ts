import type { Scene, Shape, ShapeId } from "./types.ts";

type Shapes = Scene["shapes"];

export type ShapeChanges = Readonly<Record<ShapeId, Shape | null>>;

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

import type { Scene, Shape, ShapeId } from "./types.ts";
import { isObj } from "./validate.ts";

type Shapes = Scene["shapes"];

/** Shapes of the scene by id to write whole (the scene's form of `ShapeChanges`): a shape to put, `null` to remove one. */
export type SceneShapeChanges = Readonly<Record<ShapeId, Shape | null>>;

/** `shapes` with `changes` written; the same object when they change nothing in it. */
export function withChanges(shapes: Shapes, changes: SceneShapeChanges): Shapes {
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

/**
 * Whether two values of plain JSON (two shapes) hold the same values, whatever the order of their
 * properties. A property whose value is `undefined` counts as left out, as in JSON.
 */
export function sameValues(a: unknown, b: unknown): boolean {
  return a === b || canonical(a) === canonical(b);
}

const canonical = (value: unknown): string | undefined =>
  JSON.stringify(value, (_key, v: unknown) =>
    isObj(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );

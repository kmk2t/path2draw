import { compareZ } from "./fractional.ts";
import { passPathBox } from "./path-box.ts";
import { type Issue, type Result, unwrap, ValidationError } from "./result.ts";
import type { Patch, Scene, Shape, ShapeId } from "./types.ts";
import { validatePatch, validateShape } from "./validate.ts";

/**
 * Returns a new Scene with the patch applied (immutable update; the arguments are not modified).
 * - `put`: replaces the shape if one with the same ID exists.
 * - `update`: does nothing if the shape does not exist (e.g. it was deleted concurrently). `id` and `type` cannot be changed.
 * - `delete`: does nothing if the shape does not exist.
 * Returns the same `scene` as is when nothing changes. An invalid patch throws `ValidationError` (the non-throwing version is `tryApplyPatch`).
 */
export function applyPatch(scene: Scene, patch: Patch): Scene {
  return unwrap(tryApplyPatch(scene, patch));
}

export function tryApplyPatch(scene: Scene, patch: unknown): Result<Scene> {
  const edit = editScene(scene);
  const issues = edit.apply(patch);
  return issues ? { ok: false, issues } : { ok: true, value: edit.done() };
}

/** Patches applied one after the other to a scene, which is copied once for all of them. */
export interface SceneEdit {
  /** The scene with the patches so far. The next patch may change this same object: `done` gives one to keep. */
  readonly scene: Scene;
  /** Applies a patch. One that is not valid changes nothing, and its issues are returned. */
  apply(patch: unknown): Issue[] | null;
  /** The scene with all the patches (the given one when they change nothing). Apply no more after it. */
  done(): Scene;
}

export function editScene(given: Scene): SceneEdit {
  let scene = given;
  let isSlowToRead = false;
  const write = (id: ShapeId, after: Shape | null): void => {
    if (scene === given) {
      if (after) scene = { ...given, shapes: { ...given.shapes, [id]: after } };
      else {
        const { [id]: _removed, ...shapes } = given.shapes;
        scene = { ...given, shapes };
      }
      return;
    }
    const shapes = scene.shapes as Record<string, Shape>;
    isSlowToRead ||= !after || !Object.hasOwn(shapes, id);
    if (after) shapes[id] = after;
    else delete shapes[id];
  };
  return {
    get scene() {
      return scene;
    },
    apply(patch) {
      const change = changeOf(scene, patch);
      if (!change.ok) return change.issues;
      if (change.value) write(change.value.id, change.value.after);
      return null;
    },
    done() {
      // V8 reads an object slowly (10 times, with 1000 shapes) once keys were added to it or
      // deleted one by one; a copy of it is fast again
      return isSlowToRead ? { ...scene, shapes: { ...scene.shapes } } : scene;
    },
  };
}

/** The shape that the patch writes (`null` removes it); `null` in place of both when it changes nothing. */
function changeOf(
  scene: Scene,
  patch: unknown,
): Result<{ id: ShapeId; after: Shape | null } | null> {
  const checked = validatePatch(patch);
  if (!checked.ok) return checked;
  const p = checked.value;

  if (p.op === "put") {
    const { id } = p.shape;
    passPathBox(Object.hasOwn(scene.shapes, id) ? scene.shapes[id] : undefined, p.shape);
    return { ok: true, value: { id, after: p.shape } };
  }
  const old = Object.hasOwn(scene.shapes, p.id) ? scene.shapes[p.id] : undefined;
  if (!old) return { ok: true, value: null };
  if (p.op === "delete") {
    return { ok: true, value: { id: p.id, after: null } };
  }

  const next: Record<string, unknown> = { ...old };
  for (const [k, v] of Object.entries(p.props)) {
    if (v === null) delete next[k];
    else if (v !== undefined) next[k] = v;
  }
  // An attribute that does not fit the kind (such as `d` on a stroke) or one that must not be removed fails validation of the resulting shape.
  const shape = validateShape(next);
  if (!shape.ok)
    return {
      ok: false,
      issues: shape.issues.map((i) => ({ ...i, path: `shapes.${p.id}.${i.path}` })),
    };
  passPathBox(old, shape.value);
  return { ok: true, value: { id: p.id, after: shape.value } };
}

export function applyPatches(scene: Scene, patches: readonly Patch[]): Scene {
  const edit = editScene(scene);
  for (const patch of patches) {
    const issues = edit.apply(patch);
    if (issues) throw new ValidationError(issues);
  }
  return edit.done();
}

/** Shapes ordered from bottom (drawn first) to top. */
export function sortedShapes(scene: Pick<Scene, "shapes">): Shape[] {
  return Object.values(scene.shapes).sort(compareZ);
}

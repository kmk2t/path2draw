import { compareZ } from "./fractional.ts";
import { type Result, unwrap } from "./result.ts";
import type { Patch, Scene, Shape } from "./types.ts";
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
  const checked = validatePatch(patch);
  if (!checked.ok) return checked;
  const p = checked.value;

  if (p.op === "put") {
    return { ok: true, value: { ...scene, shapes: { ...scene.shapes, [p.shape.id]: p.shape } } };
  }
  const old = Object.hasOwn(scene.shapes, p.id) ? scene.shapes[p.id] : undefined;
  if (!old) return { ok: true, value: scene };
  if (p.op === "delete") {
    const { [p.id]: _removed, ...rest } = scene.shapes;
    return { ok: true, value: { ...scene, shapes: rest } };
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
  return { ok: true, value: { ...scene, shapes: { ...scene.shapes, [p.id]: shape.value } } };
}

export function applyPatches(scene: Scene, patches: readonly Patch[]): Scene {
  return patches.reduce(applyPatch, scene);
}

/** Shapes ordered from bottom (drawn first) to top. */
export function sortedShapes(scene: Pick<Scene, "shapes">): Shape[] {
  return Object.values(scene.shapes).sort(compareZ);
}

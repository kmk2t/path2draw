import { compareZ } from "./fractional.ts";
import type { Scene, SceneData, Shape } from "./types.ts";

type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export const isInfinite = (scene: { width: number }): boolean =>
  scene.width === Number.POSITIVE_INFINITY;

export function sceneAsData(scene: Scene): SceneData {
  if (!isInfinite(scene)) return scene;
  const { width: _width, height: _height, ...rest } = scene;
  return { ...rest, infinite: true };
}

export function sceneToData(scene: Scene): SceneData {
  return { ...structuredClone(sceneAsData(scene)), schema: 2 };
}

/** Shapes ordered from bottom (drawn first) to top. */
export function sortedShapes(scene: Pick<Scene, "shapes">): Shape[] {
  return Object.values(scene.shapes).sort(compareZ);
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

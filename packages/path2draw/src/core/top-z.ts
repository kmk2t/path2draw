import { zBetween } from "./fractional.ts";
import type { Scene, Shape } from "./types.ts";

/** The shape with the largest z (the first of them), `undefined` when there is none. */
export function topShape(scene: Scene): Shape | undefined {
  let top: Shape | undefined;
  for (const s of Object.values(scene.shapes)) if (!top || s.z > top.z) top = s;
  return top;
}

/** A z that places a shape above all existing shapes. */
export function topZ(scene: Scene): string {
  return zBetween(topShape(scene)?.z ?? null, null);
}

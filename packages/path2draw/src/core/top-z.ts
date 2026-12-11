import { zBetween } from "./fractional.ts";
import type { Scene } from "./types.ts";

/** A z that places a shape above all existing shapes. */
export function topZ(scene: Scene): string {
  let top: string | null = null;
  for (const s of Object.values(scene.shapes)) if (top === null || s.z > top) top = s.z;
  return zBetween(top, null);
}

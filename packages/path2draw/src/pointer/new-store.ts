import { sceneFromData, withPathsOnly } from "../core/data.ts";
import { createSceneStore, type SceneStoreOptions } from "../core/memory-store.ts";
import type { SceneStore } from "../core/store.ts";
import type { Scene } from "../core/types.ts";
import type { HitSurface, OutlineTest } from "./hit.ts";

// `src/wasm/new-store.ts` takes the place of this file in a build with the module

/** The store of a new drawing with the shapes of `data`, which is checked. */
export const storeOfData = (data: unknown, options: SceneStoreOptions): SceneStore =>
  createSceneStore(withPathsOnly(sceneFromData(data)), options);

/** What tells whether a point hits a shape. `member` is in the error */
export function hitSurface(member: string): HitSurface | OutlineTest {
  const surface =
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(1, 1)
      : Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const ctx = surface.getContext("2d");
  if (!ctx) throw new Error(`${member}: cannot get a 2d context for hit testing`);
  return ctx;
}

/** The store of a new drawing with no shape. */
export const storeOfSheet = (
  sheet: Pick<Scene, "width" | "height" | "background">,
  options: SceneStoreOptions,
): SceneStore => createSceneStore(sheet, options);

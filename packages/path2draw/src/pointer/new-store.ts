import { sceneFromData, withPathsOnly } from "../core/data.ts";
import { createSceneStore, type SceneStoreOptions } from "../core/memory-store.ts";
import type { SceneStore } from "../core/store.ts";
import type { Scene } from "../core/types.ts";

// `src/wasm/new-store.ts` takes the place of this file in a build with the module

/** The store of a new drawing with the shapes of `data`, which is checked. */
export const storeOfData = (data: unknown, options: SceneStoreOptions): SceneStore =>
  createSceneStore(withPathsOnly(sceneFromData(data)), options);

/** The store of a new drawing with no shape. */
export const storeOfSheet = (
  sheet: Pick<Scene, "width" | "height" | "background">,
  options: SceneStoreOptions,
): SceneStore => createSceneStore(sheet, options);

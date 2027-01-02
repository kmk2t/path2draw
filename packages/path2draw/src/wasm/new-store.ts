import { sceneAsData } from "../core/data.ts";
import type { Scene, Shape } from "../core/types.ts";
import { newModule } from "./shared.ts";
import { createWasmStore, type SceneStoreOptions, type WasmStore } from "./store.ts";

export const storeOfData = (data: unknown, options: SceneStoreOptions): WasmStore =>
  createWasmStore(newModule(), data, options, true);

export const storeOfSheet = (
  sheet: Pick<Scene, "width" | "height" | "background">,
  options: SceneStoreOptions,
): WasmStore =>
  createWasmStore(newModule(), sceneAsData({ schema: 2, ...sheet, shapes: {} }), options);

/** The shapes of a drawing as `toJSON` gives it, by id */
export const shapesOfData = (data: unknown): Readonly<Record<string, Shape>> =>
  storeOfData(data, {}).getScene().shapes;

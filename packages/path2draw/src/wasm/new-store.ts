import type { SceneStoreOptions } from "../core/memory-store.ts";
import type { Scene } from "../core/types.ts";
import { sceneAsData } from "../core/validate.ts";
import BASE64 from "./bytes.ts";
import { DrawingModule } from "./module.ts";
import { createWasmStore, type WasmStore } from "./store.ts";

// Takes the place of `src/pointer/new-store.ts` in a build with the module (`scripts/wasm-plugin.mjs`)

let module: WebAssembly.Module | undefined;

/** Each drawing has a module of its own, made from the same code */
function newModule(): DrawingModule {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(BASE64), (char) => char.charCodeAt(0)));
  return new DrawingModule(module);
}

export const storeOfData = (data: unknown, options: SceneStoreOptions): WasmStore =>
  createWasmStore(newModule(), data, options, true);

export const storeOfSheet = (
  sheet: Pick<Scene, "width" | "height" | "background">,
  options: SceneStoreOptions,
): WasmStore =>
  createWasmStore(newModule(), sceneAsData({ schema: 2, ...sheet, shapes: {} }), options);

import type { SceneStoreOptions } from "../core/memory-store.ts";
import type { Scene } from "../core/types.ts";
import { sceneAsData } from "../core/validate.ts";
import type { OutlineTest } from "../pointer/hit.ts";
import BASE64 from "./bytes.ts";
import { DrawingModule } from "./module.ts";
import { createWasmStore, type WasmStore } from "./store.ts";

// Takes the place of `src/pointer/new-store.ts` in a build with the module (`scripts/wasm-plugin.mjs`)

let module: WebAssembly.Module | undefined;

type FromBase64 = { fromBase64?(text: string): Uint8Array<ArrayBuffer> };

/** It is a good part of the time that the first drawing takes, so the browser does it where it can */
function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const { fromBase64 } = Uint8Array as FromBase64;
  if (fromBase64) return fromBase64.call(Uint8Array, base64);
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

const bytes = bytesOf(BASE64);
// Beside the work of the page, from the import on. A drawing that starts before it is done does not
// wait for it, and one that cannot start tells why
WebAssembly.compile(bytes).then(
  (compiled) => {
    module ??= compiled;
  },
  () => {},
);

/** Each drawing has a module of its own, made from the same code */
function newModule(): DrawingModule {
  module ??= new WebAssembly.Module(bytes);
  return new DrawingModule(module);
}

let shared: DrawingModule | undefined;

export const hitSurface = (): OutlineTest => (shape, x, y, tolerance) => {
  shared ??= newModule();
  return shared.isHit(shape, x, y, tolerance);
};

export const storeOfData = (data: unknown, options: SceneStoreOptions): WasmStore =>
  createWasmStore(newModule(), data, options, true);

export const storeOfSheet = (
  sheet: Pick<Scene, "width" | "height" | "background">,
  options: SceneStoreOptions,
): WasmStore =>
  createWasmStore(newModule(), sceneAsData({ schema: 2, ...sheet, shapes: {} }), options);

import type { SceneStoreOptions } from "../core/memory-store.ts";
import type { Scene } from "../core/types.ts";
import { sceneAsData } from "../core/validate.ts";
import type { OutlineTest } from "../pointer/hit.ts";
import TEXT from "./bytes.ts";
import { bytesOf } from "./from-text.ts";
import { DrawingModule } from "./module.ts";
import { createWasmStore, type WasmStore } from "./store.ts";

let module: WebAssembly.Module | undefined;

const bytes = bytesOf(TEXT);
const CANNOT_RUN =
  "path2draw needs WebAssembly, which this page cannot run. With a Content Security Policy, its script-src needs 'wasm-unsafe-eval'";

/**
 * Beside the work of the page, from the import on. A drawing that starts before it is done does not
 * wait for it, and one that cannot start tells why: an import never fails
 */
async function compileEarly(): Promise<void> {
  try {
    const compiled = await WebAssembly.compile(bytes);
    module ??= compiled;
  } catch {}
}
void compileEarly();

/** Each drawing has a module of its own, made from the same code */
function newModule(): DrawingModule {
  try {
    module ??= new WebAssembly.Module(bytes);
  } catch (cause) {
    throw new Error(CANNOT_RUN, { cause });
  }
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

import TEXT from "./bytes.ts";
import { bytesOf } from "./from-text.ts";
import { DrawingModule } from "./module.ts";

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
export function newModule(): DrawingModule {
  try {
    module ??= new WebAssembly.Module(bytes);
  } catch (cause) {
    throw new Error(CANNOT_RUN, { cause });
  }
  return new DrawingModule(module);
}

/** One module for what is asked of no drawing, such as `shapeAt` */
let shared: DrawingModule | undefined;

/**
 * What `work` gives with the module for what is asked of no drawing. When that stops halfway, the
 * next time there is a new one.
 */
export function withoutDrawing<T>(work: (module: DrawingModule) => T): T {
  try {
    shared ??= newModule();
    return work(shared);
  } catch (error) {
    shared = undefined;
    throw error;
  }
}

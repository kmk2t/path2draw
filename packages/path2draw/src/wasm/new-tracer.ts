import type * as inJavaScript from "../trace/tracer.ts";
import { bytesOf } from "./from-base64.ts";
import BASE64 from "./trace-bytes.ts";
import { cutOutInModule, traceInModule } from "./trace-module.ts";

// Takes the place of `src/trace/new-tracer.ts` in a build with the module (`scripts/wasm-plugin.mjs`)

let compiled: Promise<WebAssembly.Module> | undefined;

function code(): Promise<WebAssembly.Module> {
  compiled ??= WebAssembly.compile(bytesOf(BASE64));
  return compiled;
}

export const traceShapes: typeof inJavaScript.traceShapes = async (pixels, options, signal) =>
  traceInModule(await code(), pixels, options, signal);

export const cutOut: typeof inJavaScript.cutOut = async (pixels, signal) =>
  cutOutInModule(await code(), pixels, signal);

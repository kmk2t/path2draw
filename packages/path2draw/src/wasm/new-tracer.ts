import type * as inJavaScript from "../trace/tracer.ts";
import { bytesOf } from "./from-text.ts";
import TEXT from "./trace-bytes.ts";
import { cutOutInModule, traceInModule } from "./trace-module.ts";

let compiled: Promise<WebAssembly.Module> | undefined;

function code(): Promise<WebAssembly.Module> {
  compiled ??= WebAssembly.compile(bytesOf(TEXT));
  return compiled;
}

export const traceShapes: typeof inJavaScript.traceShapes = async (pixels, options, signal) =>
  traceInModule(await code(), pixels, options, signal);

export const cutOut: typeof inJavaScript.cutOut = async (pixels, signal) =>
  cutOutInModule(await code(), pixels, signal);

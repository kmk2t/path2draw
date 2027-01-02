import type { traceAreas as traceInJavaScript } from "../trace/trace-areas.ts";
import { bytesOf } from "./from-base64.ts";
import BASE64 from "./trace-bytes.ts";
import { traceInModule } from "./trace-module.ts";

// Takes the place of `src/trace/new-tracer.ts` in a build with the module (`scripts/wasm-plugin.mjs`)

let code: Promise<WebAssembly.Module> | undefined;

export const traceAreas: typeof traceInJavaScript = async (pixels, options, signal) => {
  code ??= WebAssembly.compile(bytesOf(BASE64));
  return traceInModule(await code, pixels, options, signal);
};

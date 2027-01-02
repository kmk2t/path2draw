// A plugin of Vite and tsdown that makes a build with the modules in the place of the JavaScript that
// is published: each file of `SWAPS` becomes the one of the same name in `src/wasm/`.
import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { traceWasmFile, wasmFile } from "./build-wasm.mjs";

const src = resolve(import.meta.dirname, "../src");
const SWAPS = new Set(
  ["pointer/new-store.ts", "trace/new-tracer.ts"].map((file) => resolve(src, file)),
);
const MODULES = new Map([
  [resolve(src, "wasm/bytes.ts"), wasmFile],
  [resolve(src, "wasm/trace-bytes.ts"), traceWasmFile],
]);

/** @returns {import("vite").Plugin} */
export const withWasm = () => ({
  name: "with-wasm",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || !id.startsWith(".")) return null;
    const file = resolve(dirname(importer), id);
    if (MODULES.has(file)) return `\0${file}`;
    return SWAPS.has(file) ? resolve(src, "wasm", basename(file)) : null;
  },
  load(id) {
    const wasm = id.startsWith("\0") && MODULES.get(id.slice(1));
    return wasm ? `export default ${JSON.stringify(readFileSync(wasm).toString("base64"))};` : null;
  },
});

// A plugin of Vite and tsdown that makes a build with the module in the place of the JavaScript that
// is published: `src/pointer/new-store.ts` becomes `src/wasm/new-store.ts`, with the module in it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { wasmFile } from "./build-wasm.mjs";

const src = resolve(import.meta.dirname, "../src");
const BYTES = "\0path2draw.wasm";

/** @returns {import("vite").Plugin} */
export const withWasm = () => ({
  name: "with-wasm",
  enforce: "pre",
  resolveId(id, importer) {
    if (id === "./bytes.ts" && importer?.startsWith(src)) return BYTES;
    if (id !== "./new-store.ts" || !importer?.startsWith(resolve(src, "pointer"))) return null;
    return resolve(src, "wasm/new-store.ts");
  },
  load(id) {
    if (id !== BYTES) return null;
    return `export default ${JSON.stringify(readFileSync(wasmFile).toString("base64"))};`;
  },
});

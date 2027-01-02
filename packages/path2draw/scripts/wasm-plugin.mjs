// The plugin of Vite and tsdown that puts the modules into `src/wasm/bytes.ts` and the other
// `-bytes.ts` there as text. It builds them first when the Rust code has changed.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { freshTraceWasm, freshWasm } from "./build-wasm.mjs";
import { textOf } from "./wasm-text.mjs";

const src = resolve(import.meta.dirname, "../src");
const MODULES = new Map([
  [resolve(src, "wasm/bytes.ts"), () => freshWasm("first")],
  [resolve(src, "wasm/edit-bytes.ts"), () => freshWasm("edit")],
  [resolve(src, "wasm/motion-bytes.ts"), () => freshWasm("motion")],
  [resolve(src, "wasm/trace-bytes.ts"), freshTraceWasm],
]);

/** Whether the code of a bundler with this id is a module made from Rust */
export const isWasm = (id) => id.startsWith("\0") && MODULES.has(id.slice(1));

/** @returns {import("vite").Plugin} */
export const withWasm = () => ({
  name: "with-wasm",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || !id.startsWith(".")) return null;
    const file = resolve(dirname(importer), id);
    return MODULES.has(file) ? `\0${file}` : null;
  },
  load(id) {
    if (!isWasm(id)) return null;
    const wasm = readFileSync(MODULES.get(id.slice(1))());
    return `export default ${JSON.stringify(textOf(wasm))};`;
  },
});

// Builds the modules and checks what only JavaScript can see of them: the size, that they ask nothing of
// the page, and that what goes in and comes out is right. What it computes is tested in crates/.
//   node scripts/check-wasm.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildTraceWasm, buildWasm } from "./build-wasm.mjs";
import { withWasm } from "./wasm-plugin.mjs";

// Node gets the modules as the build does
const { resolveId, load } = withWasm();
registerHooks({
  resolve(id, context, next) {
    const importer = context.parentURL?.startsWith("file:") && fileURLToPath(context.parentURL);
    const found = resolveId(id, importer);
    return found ? { url: `wasm:${found.slice(1)}`, shortCircuit: true } : next(id, context);
  },
  load(url, context, next) {
    if (!url.startsWith("wasm:")) return next(url, context);
    const source = load(`\0${url.slice("wasm:".length)}`);
    return { format: "module", source, shortCircuit: true };
  },
});
const { checkMotions } = await import("./check-wasm-motions.mjs");
const { checkPainters } = await import("./check-wasm-painter.mjs");
const { checkStores } = await import("./check-wasm-store.mjs");
const { checkSVGs } = await import("./check-wasm-svg.mjs");
const { checkTools } = await import("./check-wasm-tools.mjs");
const { checkTraces } = await import("./check-wasm-trace.mjs");

const { useEdit } = await import("../src/wasm/use-edit.ts");
const { useMotion } = await import("../src/wasm/use-motion.ts");

const MOST_GZIP_BYTES = { first: 104_000, edit: 18_000, motion: 43_000 };
const MOST_GZIP_BYTES_OF_TRACE = 85_000;
const cases = resolve(import.meta.dirname, "../../../crates/path2draw/tests/cases");

function moduleOf(name, bytes, most, hasImports = false) {
  const size = gzipSync(bytes, { level: 9 }).length;
  console.log(`${name}: ${bytes.length} bytes, ${size} gzip`);
  assert.ok(size <= most, `${name} has ${size} bytes of gzip, over ${most}`);
  const module = new WebAssembly.Module(bytes);
  const asked = WebAssembly.Module.imports(module).map(({ module }) => module);
  const from = hasImports ? ["p"] : [];
  assert.deepEqual([...new Set(asked)], from, `${name} imports nothing of the page`);
  return module;
}

const modules = Object.entries(buildWasm()).map(([name, bytes]) =>
  moduleOf(`path2draw.wasm (${name})`, bytes, MOST_GZIP_BYTES[name], name !== "first"),
);
const [module] = modules;
const traceModule = moduleOf("path2draw-trace.wasm", buildTraceWasm(), MOST_GZIP_BYTES_OF_TRACE);

function open() {
  const { memory, room, answer, read_path } = new WebAssembly.Instance(module).exports;
  const readPath = (d) => {
    const text = new TextEncoder().encode(d);
    const bytes = 4 + text.length;
    const at = room(bytes);
    new DataView(memory.buffer).setUint32(at, text.length, true);
    new Uint8Array(memory.buffer, at + 4, text.length).set(text);
    read_path(bytes);
    const [start, length] = new Uint32Array(memory.buffer, answer(), 2);
    return Array.from(new Float64Array(memory.buffer.slice(start, start + length)));
  };
  return { memory, readPath };
}

const drawing = open();
for (const line of readFileSync(`${cases}/faults.txt`, "utf8").trimEnd().split("\n")) {
  const [d, code, index] = line.split("\t");
  assert.deepEqual(drawing.readPath(d).slice(0, 2), [Number(code), Number(index)], d);
}
assert.deepEqual(drawing.readPath("M1 2L11 22"), [0, 0, 1, 2, 10, 20]);
assert.deepEqual(drawing.readPath(""), [0, 0, NaN, NaN, NaN, NaN]);

// A long text makes the memory grow, which moves no answer, and the room for it is used again
const long = `M0 0${"L9 9L0 0".repeat(200_000)}`;
assert.deepEqual(drawing.readPath(long), [0, 0, 0, 0, 9, 9]);
drawing.readPath("M1 2L11 22");
drawing.readPath(long);
const held = drawing.memory.buffer.byteLength;
for (let i = 0; i < 20; i++) {
  drawing.readPath(long);
  assert.deepEqual(drawing.readPath("M1 2L11 22"), [0, 0, 1, 2, 10, 20]);
}
assert.equal(drawing.memory.buffer.byteLength, held, "The memory does not grow any more");

// Another drawing has a memory of its own
const other = open();
assert.ok(other.memory.buffer.byteLength < held);
assert.deepEqual(other.readPath("M0 0H5V6"), [0, 0, 0, 0, 5, 6]);

// Each works with no more than the parts that a page has for it
await checkStores(module, 600);
useEdit();
await checkTools(module, 600);
useMotion();
await checkPainters(module, 600);
await checkMotions(module, 600);
await checkSVGs(module, 600);
await checkTraces(traceModule, 300);

console.log("OK");

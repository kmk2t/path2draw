// Builds the modules and checks what only JavaScript can see of them: the size, that they ask nothing of
// the page, and that what goes in and comes out is right. What it computes is tested in crates/.
//   node scripts/check-wasm.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { buildTraceWasm, buildWasm } from "./build-wasm.mjs";
import { checkMotions } from "./check-wasm-motions.mjs";
import { checkPainters } from "./check-wasm-painter.mjs";
import { checkStores } from "./check-wasm-store.mjs";
import { checkSVGs } from "./check-wasm-svg.mjs";
import { checkTraces } from "./check-wasm-trace.mjs";

const MOST_GZIP_BYTES = 160_000;
const MOST_GZIP_BYTES_OF_TRACE = 50_000;
const cases = resolve(import.meta.dirname, "../../../crates/path2draw/tests/cases");

function moduleOf(name, bytes, most) {
  const size = gzipSync(bytes, { level: 9 }).length;
  console.log(`${name}: ${bytes.length} bytes, ${size} gzip`);
  assert.ok(size <= most, `${name} has ${size} bytes of gzip, over ${most}`);
  const module = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(module), [], `${name} imports nothing`);
  return module;
}

const module = moduleOf("path2draw.wasm", buildWasm(), MOST_GZIP_BYTES);
const traceModule = moduleOf("path2draw-trace.wasm", buildTraceWasm(), MOST_GZIP_BYTES_OF_TRACE);

function open() {
  const { memory, room, answer, read_path } = new WebAssembly.Instance(module).exports;
  const readPath = (d) => {
    const text = new TextEncoder().encode(d);
    const at = room(text.length);
    new Uint8Array(memory.buffer, at, text.length).set(text);
    read_path(text.length);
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

const runs = Number(process.env.PATH2DRAW_RUNS ?? 1500);
await checkStores(module, runs);
checkPainters(module, runs);
checkMotions(module, runs);
checkSVGs(module, runs);
await checkTraces(traceModule, Math.ceil(runs / 5));

console.log("OK");

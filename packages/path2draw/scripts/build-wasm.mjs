// Builds the crates path2draw-wasm and path2draw-trace-wasm: crates/ -> target/path2draw.wasm and
// target/path2draw-trace.wasm. It needs Rust (rustup reads the version and the target from
// rust-toolchain.toml).
//   node scripts/build-wasm.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "../../..");
const TARGET = "wasm32-unknown-unknown";
// Chrome 75, Firefox 79 and Safari 15 have all three
const RUST_FEATURES = "+bulk-memory,+nontrapping-fptoint,+sign-ext";
const STACK_BYTES = 65536;

export const wasmFile = resolve(root, "target/path2draw.wasm");
export const traceWasmFile = resolve(root, "target/path2draw-trace.wasm");

/** The bytes of the module of a drawing */
export const buildWasm = () => build("path2draw-wasm", wasmFile);

/** The bytes of the module that traces a picture */
export const buildTraceWasm = () => build("path2draw-trace-wasm", traceWasmFile);

function build(crate, file) {
  execFileSync(
    "cargo",
    ["build", "--locked", "--profile=wasm", `--target=${TARGET}`, `--package=${crate}`],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        RUSTFLAGS: `-Ctarget-feature=${RUST_FEATURES} -Clink-arg=-zstack-size=${STACK_BYTES} -Clink-arg=--export=__stack_pointer`,
      },
    },
  );
  const wasmOpt = fileURLToPath(import.meta.resolve("binaryen/bin/wasm-opt"));
  execFileSync(process.execPath, [
    wasmOpt,
    "-Oz",
    "--converge",
    "--strip-producers",
    "--enable-bulk-memory",
    "--enable-nontrapping-float-to-int",
    "--enable-sign-ext",
    "--enable-mutable-globals",
    "--strip-target-features",
    resolve(root, `target/${TARGET}/wasm/${crate.replaceAll("-", "_")}.wasm`),
    "-o",
    file,
  ]);
  return readFileSync(file);
}

if (import.meta.main) {
  for (const [file, bytes] of [
    [wasmFile, buildWasm()],
    [traceWasmFile, buildTraceWasm()],
  ]) {
    console.log(`${file}: ${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} gzip`);
  }
}

// Builds the crate path2draw-wasm: crates/ -> target/path2draw.wasm. It needs Rust (rustup reads the
// version and the target from rust-toolchain.toml).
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

export function buildWasm() {
  execFileSync(
    "cargo",
    ["build", "--locked", "--profile=wasm", `--target=${TARGET}`, "--package=path2draw-wasm"],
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
    resolve(root, `target/${TARGET}/wasm/path2draw_wasm.wasm`),
    "-o",
    wasmFile,
  ]);
  return readFileSync(wasmFile);
}

if (import.meta.main) {
  const bytes = buildWasm();
  console.log(`${wasmFile}: ${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} gzip`);
}

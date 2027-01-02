// Builds the crates path2draw-wasm and path2draw-trace-wasm: crates/ -> target/path2draw.wasm and
// target/path2draw-trace.wasm. It needs Rust (rustup reads the version and the target from
// rust-toolchain.toml).
//   node scripts/build-wasm.mjs
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, renameSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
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

const MADE_FROM = [
  "crates/**/*.rs",
  "crates/*/Cargo.toml",
  "Cargo.{toml,lock}",
  "rust-toolchain.toml",
  "packages/path2draw/scripts/build-wasm.mjs",
];

const timeOf = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** The file of a module, built again when what it is made from is newer */
function fresh(build, file) {
  const sources = globSync(MADE_FROM, { cwd: root }).map((name) => timeOf(resolve(root, name)));
  if (timeOf(file) <= Math.max(...sources)) build();
  return file;
}
export const freshWasm = () => fresh(buildWasm, wasmFile);
export const freshTraceWasm = () => fresh(buildTraceWasm, traceWasmFile);

/** The crates whose code is in the modules, and the library of Rust, for the list of the licenses */
export function cratesInWasm() {
  const about = execFileSync(
    "cargo",
    ["metadata", "--format-version=1", "--locked", `--filter-platform=${TARGET}`],
    { cwd: root, encoding: "utf8", maxBuffer: 1e8 },
  );
  const crates = JSON.parse(about)
    .packages.filter(({ source }) => source)
    .map(({ name, version, license, repository, manifest_path }) => ({
      name: `${name} (Rust)`,
      version,
      license: license.replaceAll("/", " OR "),
      source: repository,
      dir: dirname(manifest_path),
    }));
  const [, version] = /channel = "(.+)"/.exec(
    readFileSync(resolve(root, "rust-toolchain.toml"), "utf8"),
  );
  crates.push({
    name: "core and alloc (Rust)",
    version,
    license: "MIT OR Apache-2.0",
    source: "https://github.com/rust-lang/rust",
    dir: resolve(root, "packages/path2draw/scripts/rust-license"),
  });
  return crates;
}

function build(crate, file) {
  // Two builds at the same time do not read what the other one has only half written
  const made = `${file}.${process.pid}`;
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
    made,
  ]);
  renameSync(made, file);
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

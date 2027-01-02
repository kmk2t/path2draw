// Builds the crates path2draw-wasm and path2draw-trace-wasm: crates/ -> target/path2draw.wasm with
// its parts (split-wasm.mjs), and target/path2draw-trace.wasm. It needs Rust (rustup reads the version and the target from
// rust-toolchain.toml).
//   node scripts/build-wasm.mjs
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { keptApart, PARTS, split } from "./split-wasm.mjs";

const root = resolve(import.meta.dirname, "../../..");
const TARGET = "wasm32-unknown-unknown";
// Chrome 75, Firefox 79 and Safari 15 have all three
const RUST_FEATURES = "+bulk-memory,+nontrapping-fptoint,+sign-ext";
/** Where in the code each panic is, which nothing reads: a panic only stops the module. 2 kB of gzip */
const NO_LOCATIONS = "-Zlocation-detail=none";
const STACK_BYTES = 65536;
/** Where the code of the crates is, which is in the module and would differ between computers */
const CRATES = resolve(process.env.CARGO_HOME ?? resolve(homedir(), ".cargo"), "registry/src");

const fileOf = (name) => resolve(root, `target/${name}.wasm`);
const FILES = {
  first: fileOf("path2draw"),
  ...Object.fromEntries(Object.keys(PARTS).map((part) => [part, fileOf(`path2draw-${part}`)])),
};
const TRACE_FILE = fileOf("path2draw-trace");

/** The bytes of the module of a drawing, as `first`, and of each part of it */
export function buildWasm() {
  compile("path2draw-wasm");
  const whole = `${FILES.first}.${process.pid}.wat`;
  optimize(compiled("path2draw-wasm"), whole, [...keptApart, "-Oz", "--converge", "-g", "-S"]);
  const texts = split(withInstructions(readFileSync(whole, "utf8")));
  const made = Object.entries(FILES).map(([name, file]) => {
    writeFileSync(whole, texts[name]);
    return [name, finished(whole, file)];
  });
  rmSync(whole);
  return Object.fromEntries(made);
}

/** The functions of libm that WebAssembly has an instruction for. Both give the same number, always */
const INSTRUCTIONS = ["sqrt", "floor", "ceil"];

/**
 * Calls of those functions as the instruction, which takes a tenth of the time. Rust has it on this
 * target only in `std`, which is not in the module. `text` has the names of the functions
 */
function withInstructions(text) {
  return INSTRUCTIONS.reduce((text, name) => {
    const named = new RegExp(`^ \\(func \\$_RNv\\S*4libm4math\\S*${name.length}${name} `, "gm");
    const found = text.match(named)?.length;
    if (found !== 1) throw new Error(`build-wasm: ${found ?? 0} functions are ${name}, not 1`);
    const start = text.search(named);
    const end = text.indexOf("\n )\n", start);
    const head = /^ \(func \$\S+ \(param (\$\S+) f64\) \(result f64\)\n/.exec(text.slice(start));
    if (!head) throw new Error(`build-wasm: ${name} does not take a number and give one`);
    const body = `${head[0]}  (f64.${name} (local.get ${head[1]}))`;
    return text.slice(0, start) + body + text.slice(end);
  }, text);
}

/** The bytes of the module that traces a picture */
export function buildTraceWasm() {
  compile("path2draw-trace-wasm");
  return finished(compiled("path2draw-trace-wasm"), TRACE_FILE);
}

const MADE_FROM = [
  "crates/**/*.rs",
  "crates/*/Cargo.toml",
  "Cargo.{toml,lock}",
  "rust-toolchain.toml",
  "packages/path2draw/scripts/{build,split}-wasm.mjs",
];

const timeOf = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** Builds the files again when what they are made from is newer */
function refresh(build, files) {
  const sources = globSync(MADE_FROM, { cwd: root }).map((name) => timeOf(resolve(root, name)));
  if (Math.min(...files.map(timeOf)) <= Math.max(...sources)) build();
}

/** The file of the module of a drawing (`first`) or of a part of it */
export function freshWasm(name) {
  refresh(buildWasm, Object.values(FILES));
  return FILES[name];
}
export function freshTraceWasm() {
  refresh(buildTraceWasm, [TRACE_FILE]);
  return TRACE_FILE;
}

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

const compiled = (crate) =>
  resolve(root, `target/${TARGET}/wasm/${crate.replaceAll("-", "_")}.wasm`);

function compile(crate) {
  execFileSync(
    "cargo",
    ["build", "--locked", "--profile=wasm", `--target=${TARGET}`, `--package=${crate}`],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        // The flag for the locations is not stable, and rust-toolchain.toml names one version
        RUSTC_BOOTSTRAP: "1",
        RUSTFLAGS: `${NO_LOCATIONS} -Ctarget-feature=${RUST_FEATURES} -Clink-arg=-zstack-size=${STACK_BYTES} -Clink-arg=--export=__stack_pointer --remap-path-prefix=${CRATES}=`,
      },
    },
  );
}

function optimize(from, to, how) {
  const wasmOpt = fileURLToPath(import.meta.resolve("binaryen/bin/wasm-opt"));
  execFileSync(process.execPath, [
    wasmOpt,
    from,
    ...how,
    "--strip-producers",
    "--enable-bulk-memory",
    "--enable-nontrapping-float-to-int",
    "--enable-sign-ext",
    "--enable-mutable-globals",
    // For a second table. Chrome 96, Firefox 79 and Safari 15 have it
    "--enable-reference-types",
    "--strip-target-features",
    "-o",
    to,
  ]);
}

/** The bytes of a module as it is published, which are in the file then too */
function finished(from, file) {
  // Two builds at the same time do not read what the other one has only half written
  const made = `${file}.${process.pid}`;
  // The stack is at the start of the memory, so nothing has an address below 1024
  optimize(from, made, ["--low-memory-unused", "-Oz", "--converge", "--strip-debug"]);
  renameSync(made, file);
  return readFileSync(file);
}

if (import.meta.main) {
  for (const [name, bytes] of Object.entries({ ...buildWasm(), trace: buildTraceWasm() })) {
    console.log(`${name}: ${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} gzip`);
  }
}

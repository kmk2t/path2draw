import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const rust = resolve(import.meta.dirname, "../rust");
const target = "wasm32-unknown-unknown";
const file = resolve(import.meta.dirname, "../src/core/wasm/bytes.ts");

const FEATURES = [
  "--enable-bulk-memory",
  "--enable-nontrapping-float-to-int",
  "--enable-sign-ext",
  "--enable-mutable-globals",
  "--enable-multivalue",
  "--enable-reference-types",
];

function compile() {
  execFileSync("cargo", ["build", "--quiet", "--release", "--locked", `--target=${target}`], {
    cwd: rust,
    stdio: "inherit",
    env: {
      ...process.env,
      RUSTFLAGS:
        "-Ctarget-feature=+bulk-memory,+nontrapping-fptoint,+sign-ext -Clink-arg=-zstack-size=65536 -Clink-arg=--compress-relocations",
    },
  });
  const small = join(mkdtempSync(join(tmpdir(), "path2draw-")), "core.wasm");
  execFileSync("wasm-opt", [
    "-Oz",
    "--converge",
    "--strip-producers",
    "--strip-target-features",
    ...FEATURES,
    join(rust, `target/${target}/release/path2draw_core.wasm`),
    "-o",
    small,
  ]);
  return readFileSync(small);
}

/** One character for each byte: after gzip it is smaller than base64 */
function literal(bytes) {
  let out = "'";
  bytes.forEach((byte, i) => {
    const next = bytes[i + 1];
    if (byte === 0) out += next >= 48 && next <= 57 ? "\\x00" : "\\0";
    else if (byte === 10) out += "\\n";
    else if (byte === 13) out += "\\r";
    else if (byte === 39 || byte === 92) out += `\\${String.fromCharCode(byte)}`;
    else out += String.fromCharCode(byte);
  });
  return `${out}'`;
}

const bytes = compile();
const code = `// Made by scripts/build-wasm.mjs from rust/. Do not edit.\nexport const bytes =\n  ${literal(bytes)};\n`;
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8") !== code) {
    console.error("src/core/wasm/bytes.ts is not what rust/ gives now. Run `bun run wasm`");
    process.exitCode = 1;
  }
} else {
  writeFileSync(file, code);
  console.log(`${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} with gzip`);
}

export const FORBIDDEN_BINARY_EXT_RE =
  /\.(?:wasm|node|so(?:\.\d+)*|dylib|dll|exe|bin|o|a|lib|pyc|class)$/i;

export const ALLOWED_LICENSE_RE = /^(?:MIT|Apache-2\.0|BSD(?:-[23]-Clause)?|ISC)$/;

export function detectBinaryMagic(bytes) {
  if (bytes.length < 4) return undefined;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];
  if (b0 === 0x00 && b1 === 0x61 && b2 === 0x73 && b3 === 0x6d) return "wasm";
  if (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) return "elf";
  const u32be = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  if (
    u32be === 0xfeedface ||
    u32be === 0xfeedfacf ||
    u32be === 0xcefaedfe ||
    u32be === 0xcffaedfe ||
    u32be === 0xcafebabe
  ) {
    return "mach-o";
  }
  if (b0 === 0x4d && b1 === 0x5a) {
    const head = bytes.subarray(0, Math.min(bytes.length, 64));
    if (head.includes(0x00)) return "pe";
  }
  return undefined;
}

export function checkTarballBinaries(entries) {
  const errors = [];
  for (const { path, bytes } of entries) {
    if (FORBIDDEN_BINARY_EXT_RE.test(path)) {
      errors.push(`forbidden binary file in tarball: ${path}`);
      continue;
    }
    const magic = detectBinaryMagic(bytes);
    if (magic !== undefined) {
      errors.push(`forbidden ${magic} binary content in tarball: ${path}`);
    }
  }
  return errors;
}

export function checkPackageLicense(license) {
  if (typeof license !== "string" || !ALLOWED_LICENSE_RE.test(license)) {
    return [`disallowed package.json license: ${String(license)}`];
  }
  return [];
}

const TEST_FILE_RE = /\.test(?:-d)?\.[^/]+$/;
const TEST_FOLDER_RE = /(?:^|\/)(?:testing|test|tests|__tests__|__fixtures__|__golden__)\//;

export function checkTarballTests(entries) {
  const errors = [];
  for (const { path } of entries) {
    if (TEST_FILE_RE.test(path)) {
      errors.push(`test file in tarball: ${path}`);
    } else if (TEST_FOLDER_RE.test(path)) {
      errors.push(`test helper or fixture in tarball: ${path}`);
    }
  }
  return errors;
}

const STATIC_IMPORT_RE =
  /\bfrom\s*["'`](\.\/[^"'`]+\.js)["'`]|\bimport\s*["'`](\.\/[^"'`]+\.js)["'`]/g;
const DYNAMIC_IMPORT_RE = /\bimport\(\s*["'`](\.\/[^"'`]+\.js)["'`]\s*\)/g;

function importsOfTarball(entries) {
  const text = new TextDecoder();
  return new Map(
    entries
      .filter(({ path }) => /^package\/dist\/[^/]+\.js$/.test(path))
      .map(({ path, bytes }) => {
        const code = text.decode(bytes);
        const named = (re) =>
          [...code.matchAll(re)].map((m) => `package/dist/${(m[1] ?? m[2]).slice("./".length)}`);
        return [path, { atOnce: named(STATIC_IMPORT_RE), later: named(DYNAMIC_IMPORT_RE) }];
      }),
  );
}

export function checkTarballImports(entries) {
  const errors = [];
  const files = importsOfTarball(entries);
  for (const [path, { atOnce, later }] of files) {
    for (const imported of [...atOnce, ...later]) {
      if (!files.has(imported)) errors.push(`${path} imports ${imported}, which is not in tarball`);
    }
  }
  return errors;
}

export function checkAppLoadsTracingLater(entries) {
  const errors = [];
  const files = importsOfTarball(entries);
  const app = "package/dist/ui.js";
  const tracing = "package/dist/trace.js";
  const withItsImports = (paths) => {
    const loaded = new Set(paths);
    for (const path of loaded) for (const next of files.get(path)?.atOnce ?? []) loaded.add(next);
    return loaded;
  };
  const importedLaterBy = (paths) => [...paths].flatMap((path) => files.get(path)?.later ?? []);
  const atTheStart = withItsImports([app]);
  if (atTheStart.has(tracing)) errors.push(`${app} loads ${tracing} at the start`);
  // The rest of the app, which the app loads by itself once it is on the screen
  const rest = importedLaterBy(atTheStart).filter((path) => path !== tracing);
  const byItself = withItsImports(rest);
  if (!atTheStart.has(tracing) && byItself.has(tracing)) {
    errors.push(`${app} loads ${tracing} with the rest of the app`);
  }
  if (!importedLaterBy([...atTheStart, ...byItself]).includes(tracing)) {
    errors.push(`${app} does not load ${tracing} with import()`);
  }
  return errors;
}

/** The fields of package.json that only the repository uses: the published package.json has none. */
export const REPOSITORY_ONLY_FIELDS = [
  "scripts",
  "devDependencies",
  "packageManager",
  "devEngines",
];

/** The package.json to publish: the one of the repository without REPOSITORY_ONLY_FIELDS. */
export function publishedManifest(pkg) {
  return Object.fromEntries(
    Object.entries(pkg).filter(([field]) => !REPOSITORY_ONLY_FIELDS.includes(field)),
  );
}

export function checkPublishedManifest(pkg) {
  const errors = REPOSITORY_ONLY_FIELDS.filter((field) => field in pkg).map(
    (field) => `package.json in tarball has ${field}, which only the repository uses`,
  );
  if (JSON.stringify(pkg).includes('"workspace:')) {
    errors.push("package.json in tarball has a workspace: version");
  }
  return errors;
}

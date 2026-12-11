export const FORBIDDEN_BINARY_EXT_RE =
  /\.(?:wasm|node|so(?:\.\d+)*|dylib|dll|exe|bin|o|a|lib|pyc|class)$/i;

export const ALLOWED_LICENSE_RE = /^(?:MIT|Apache-2\.0|BSD(?:-[23]-Clause)?|ISC)$/;

export const COPYLEFT_RE =
  /\b(?:AGPL|LGPL|GPL|MPL|CDDL|EPL|CPL|EUPL|SSPL|OSL|CC-BY-SA)(?:-[0-9.]+)?\b|Mozilla Public License|GNU (?:Lesser |Affero )?General Public License|\bCopyleft\b/i;

const SECTION_HEADER_RE = /^={10,}\r?\n([^\r\n]+)\r?\n={10,}$/gm;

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

export function checkThirdPartyLicenses(text) {
  const errors = [];
  const copyleft = COPYLEFT_RE.exec(text);
  if (copyleft) {
    errors.push(`disallowed copyleft license in THIRD-PARTY-LICENSES: ${copyleft[0]}`);
  }
  const headers = [...text.matchAll(SECTION_HEADER_RE)].map((m) => m[1].trim());
  if (headers.length === 0) {
    errors.push("THIRD-PARTY-LICENSES has no package license sections");
    return errors;
  }
  for (const header of headers) {
    const match = /\(([^()]+)\)\s*$/.exec(header);
    const license = match?.[1]?.trim();
    if (!license || !ALLOWED_LICENSE_RE.test(license)) {
      errors.push(`disallowed license in THIRD-PARTY-LICENSES section: ${header}`);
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

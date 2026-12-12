// Packs the package as it is published (scripts/pack-publish.mjs), checks the tarball and its
// package.json, installs the tarball in an empty folder outside the repo, and imports the entries.
//   node scripts/pack-check.mjs [<work folder (empty or missing)>]
// Without an argument it uses a new temporary folder.
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  checkPackageLicense,
  checkPublishedManifest,
  checkTarballBinaries,
  checkTarballTests,
  checkThirdPartyLicenses,
} from "./pack-policy.mjs";
import { packForPublish } from "./pack-publish.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.argv[2]
  ? resolve(process.argv[2])
  : mkdtempSync(resolve(tmpdir(), "path2draw-pack-"));
if (existsSync(work) && readdirSync(work).length > 0) {
  console.error(`The work folder is not empty: ${work}`);
  process.exit(2);
}
const packs = resolve(work, "packs");
const consumer = resolve(work, "consumer");
mkdirSync(packs, { recursive: true });
mkdirSync(consumer, { recursive: true });

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8" });
let ok = true;

const tgz = packForPublish(root, packs);
const files = run("tar", ["-tzf", tgz]).split("\n").filter(Boolean);
const allowed = /^package\/(dist\/.+|bin\/p2d\.js|README\.md|LICENSE|package\.json)$/;
const P2D_FILES = ["cli.js", "index.html", "THIRD-PARTY-LICENSES"];
for (const must of [
  "package/README.md",
  "package/LICENSE",
  "package/package.json",
  "package/bin/p2d.js",
  ...P2D_FILES.map((file) => `package/dist/p2d/${file}`),
  ...["index", "ui"].flatMap((entry) => [`package/dist/${entry}.js`, `package/dist/${entry}.d.ts`]),
]) {
  if (!files.includes(must)) {
    ok = false;
    console.error(`NG ${must} is missing from the tarball`);
  }
}
// The library bundles no other package, so its build writes no license file of bundled packages
if (files.includes("package/dist/THIRD-PARTY-LICENSES")) {
  ok = false;
  console.error(
    "NG package/dist/THIRD-PARTY-LICENSES: the build of the library bundled another package (see the file)",
  );
}
const stray = files.filter((p) => !allowed.test(p));
if (stray.length > 0) {
  ok = false;
  console.error(`NG unexpected files: ${stray.join(", ")}`);
}
const maps = files.filter((p) => p.endsWith(".map"));
if (maps.length > 0) {
  ok = false;
  console.error(`NG source maps in the tarball: ${maps.join(", ")}`);
}
console.log(`${files.length} files in the tarball`);
for (const p of files) console.log(`  ${p}`);

const unpacked = resolve(work, "unpacked");
mkdirSync(unpacked);
run("tar", ["-xzf", tgz, "-C", unpacked]);
const { version } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const p2d = (args) =>
  spawnSync(process.execPath, ["package/bin/p2d.js", ...args], { cwd: unpacked, encoding: "utf8" });
const versionRun = p2d(["--version"]);
if (versionRun.status !== 0 || versionRun.stdout !== `${version}\n`) {
  ok = false;
  console.error(
    `NG p2d --version: exit ${versionRun.status}, ${JSON.stringify(versionRun.stdout)} (expected ${version})`,
  );
}
const drawRun = p2d(["--timeout", "1"]);
if (drawRun.status !== 124 || !/^url=http:\/\/[\d.]+:\d+\/\?t=/m.test(drawRun.stderr)) {
  ok = false;
  console.error(`NG p2d --timeout 1: exit ${drawRun.status} (expected 124)\n${drawRun.stderr}`);
}
console.log(
  `p2d runs from the unpacked tarball: --version ${version}, --timeout 1 exits 124 with url=`,
);

const home = homedir();
const absolute = /\/Users\/|\/home\/|[A-Z]:\\Users\\/;
const unpackedEntries = files.map((p) => ({ path: p, bytes: readFileSync(resolve(unpacked, p)) }));
for (const problem of [
  ...checkTarballBinaries(unpackedEntries),
  ...checkTarballTests(unpackedEntries),
]) {
  ok = false;
  console.error(`NG ${problem}`);
}
const thirdPartyPath = resolve(unpacked, "package/dist/p2d/THIRD-PARTY-LICENSES");
if (existsSync(thirdPartyPath)) {
  for (const problem of checkThirdPartyLicenses(readFileSync(thirdPartyPath, "utf8"))) {
    ok = false;
    console.error(`NG ${problem}`);
  }
}
const packedPkg = JSON.parse(readFileSync(resolve(unpacked, "package/package.json"), "utf8"));
for (const problem of [
  ...checkPackageLicense(packedPkg.license),
  ...checkPublishedManifest(packedPkg),
]) {
  ok = false;
  console.error(`NG ${problem}`);
}
console.log(`package.json in the tarball: ${Object.keys(packedPkg).join(", ")}`);
for (const { path: p, bytes } of unpackedEntries) {
  const text = bytes.toString("utf8");
  if (text.includes(home) || absolute.test(text)) {
    ok = false;
    console.error(`NG ${p} has an absolute path: ${(absolute.exec(text) ?? [home])[0]}`);
  }
}
console.log(
  "no binary, no test, no disallowed license, no source map, and no absolute path in the tarball",
);

writeFileSync(
  resolve(consumer, "package.json"),
  `${JSON.stringify({ name: "consumer", private: true, type: "module" }, null, 2)}\n`,
);
run("npm", ["install", "--no-audit", "--no-fund", tgz], consumer);
writeFileSync(
  resolve(consumer, "main.mjs"),
  `import * as main from "path2draw";
import * as ui from "path2draw/ui";

for (const [name, mod] of Object.entries({ main, ui })) {
  const count = Object.keys(mod).length;
  console.log(name + ":", count, "exports");
  if (count === 0) process.exit(1);
}
for (const [mod, name] of [
  [main, "draw"],
  [main, "penTool"],
  [main, "lineTool"],
  [main, "shapeTool"],
  [main, "eraserTool"],
  [main, "moveTool"],
  [main, "editTool"],
]) {
  if (typeof mod[name] !== "function") {
    console.error("missing export: " + name);
    process.exit(1);
  }
}
for (const gone of ["parts", "scene"]) {
  let resolves = true;
  try {
    import.meta.resolve("path2draw/" + gone);
  } catch {
    resolves = false;
  }
  if (resolves) {
    console.error("path2draw/" + gone + " resolves; the package has two entries, the main one and /ui");
    process.exit(1);
  }
}
console.log("two entries: path2draw and path2draw/ui");

const uiNames = Object.keys(ui).sort();
if (uiNames.join() !== "mountDrawingApp,openDrawingAppDialog") {
  console.error("the exports of path2draw/ui are not mountDrawingApp and openDrawingAppDialog: " + uiNames.join(", "));
  process.exit(1);
}
for (const stylesheet of ["path2draw/ui/style.css", "path2draw/style.css"]) {
  let resolves = true;
  try {
    import.meta.resolve(stylesheet);
  } catch {
    resolves = false;
  }
  if (resolves) {
    console.error(stylesheet + " resolves; the CSS of the app comes with its script");
    process.exit(1);
  }
}
console.log("ui: mountDrawingApp, openDrawingAppDialog, and no stylesheet to import");
`,
);
console.log(run("node", ["main.mjs"], consumer));

const byUrl = resolve(work, "consumer-url");
mkdirSync(byUrl, { recursive: true });
writeFileSync(
  resolve(byUrl, "package.json"),
  `${JSON.stringify({ name: "consumer-url", private: true, type: "module" }, null, 2)}\n`,
);
run("npm", ["install", "--no-audit", "--no-fund", pathToFileURL(tgz).href], byUrl);
const docs = resolve(root, "docs");
copyFileSync(resolve(docs, "snippets/quick-start.ts"), resolve(byUrl, "main.ts"));
const uiDoc = readFileSync(resolve(docs, "ui.md"), "utf8");
const firstUiExample = /```ts[^\n]*\n([\s\S]*?)```/.exec(uiDoc)?.[1];
if (!firstUiExample) {
  ok = false;
  console.error("NG docs/ui.md has no ts example");
}
writeFileSync(
  resolve(byUrl, "app.ts"),
  `${firstUiExample}
import type { AppTool, DrawingAppOptions, ExportedFile } from "path2draw/ui";
const options: DrawingAppOptions = {
  tools: ["pen", { id: "eraser", label: "Rubber" }],
  colors: false,
  export: ["png"],
  onExport: (file: ExportedFile) => console.log(file.format, file.fileName, file.blob.size),
};
const tool: AppTool | undefined = undefined;
const app = mountDrawingApp(document.body, options);
console.log(tool, app.drawing.toJSON());
`,
);
writeFileSync(
  resolve(byUrl, "tsconfig.json"),
  `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2023",
        lib: ["ES2023", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      include: ["main.ts", "app.ts"],
    },
    null,
    2,
  )}\n`,
);
const tsc = resolve(
  dirname(fileURLToPath(import.meta.resolve("typescript/package.json"))),
  "bin/tsc",
);
run(process.execPath, [tsc, "-p", resolve(byUrl, "tsconfig.json")], root);
console.log(
  "the quick start, the first example of docs/ui.md and the types of path2draw/ui type-check against the installed tarball",
);

const selfFile = resolve(root, ".pack-check-self.mjs");
writeFileSync(
  selfFile,
  `const main = await import("path2draw");
const ui = await import("path2draw/ui");
for (const [name, mod] of Object.entries({ main, ui })) {
  const count = Object.keys(mod).length;
  console.log("self " + name + ":", count, "exports");
  if (count === 0) process.exit(1);
}
`,
);
try {
  console.log(run("node", [selfFile], root));
} finally {
  unlinkSync(selfFile);
}
if (!ok) process.exit(1);
console.log("OK");

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import { examplePages, licensePlugin, movedPages, movedToPages } from "../vite.config.ts";
import { brokenLinks, renderDocs } from "./docs.ts";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(demo, "dist");
const mainEntry = fileURLToPath(import.meta.resolve("path2draw"));
const singleFile = resolve(out, "path2draw.js");
if (!existsSync(mainEntry)) {
  console.error(`NG ${mainEntry} is not there: run bun run build first`);
  process.exit(1);
}

await build({ configFile: resolve(demo, "vite.config.ts"), logLevel: "warn" });

await build({
  root: demo,
  configFile: false,
  logLevel: "warn",
  publicDir: false,
  plugins: [licensePlugin({ merge: true })],
  build: {
    lib: { entry: mainEntry, formats: ["es"], fileName: () => "path2draw.js" },
    outDir: out,
    emptyOutDir: false,
    target: "es2023",
    minify: true,
  },
});

const exportsOf = async (file) => Object.keys(await import(pathToFileURL(file).href)).sort();
const importsAnotherFile = /^\s*(import|export)\b[^;]*\bfrom\b/m.test(
  readFileSync(singleFile, "utf8"),
);
const expected = await exportsOf(mainEntry);
const built = await exportsOf(singleFile);

const PAGES = [
  "index.html",
  "examples.html",
  "examples/index.html",
  "readme/index.html",
  ...[...examplePages, ...Object.keys(movedPages), ...Object.keys(movedToPages)].map(
    (name) => `examples/${name}/index.html`,
  ),
  ...[...renderDocs().keys()].filter((path) => path.endsWith(".html")),
];

const problems = [];
for (const page of PAGES) {
  if (!existsSync(resolve(out, page))) problems.push(`${page} is missing from demo/dist`);
}
if (!readFileSync(resolve(out, "examples.html"), "utf8").includes('url=./examples/"')) {
  problems.push("examples.html does not send the old address to examples/");
}
const newAddresses = {
  ...Object.fromEntries(
    Object.entries(movedPages).map(([name, doc]) => [
      name,
      `docs/${doc.replace(/\.md$/, ".html")}`,
    ]),
  ),
  ...movedToPages,
};
for (const [name, page] of Object.entries(newAddresses)) {
  const old = readFileSync(resolve(out, `examples/${name}/index.html`), "utf8");
  if (!old.includes(`url=../../${page}"`)) {
    problems.push(`examples/${name}/ does not send the old address to ${page}`);
  }
}
const readSite = (path) => {
  const file = resolve(out, path);
  if (!existsSync(file) || !statSync(file).isFile()) return undefined;
  return path.endsWith(".html") ? readFileSync(file, "utf8") : "";
};
problems.push(
  ...brokenLinks(
    PAGES.filter((page) => readSite(page) !== undefined),
    readSite,
  ),
);
const licenses = resolve(out, "THIRD-PARTY-LICENSES");
if (!existsSync(licenses) || !/^path2draw@\S+ \(MIT\)$/m.test(readFileSync(licenses, "utf8"))) {
  problems.push(
    "THIRD-PARTY-LICENSES of demo/dist does not list path2draw, which the site bundles",
  );
}
if (importsAnotherFile) problems.push("path2draw.js imports another file");
if (built.join() !== expected.join()) {
  problems.push(
    `path2draw.js exports ${built.join(", ")}; the package exports${expected.join(", ")}`,
  );
}
if (problems.length > 0) {
  for (const p of problems) console.error(`NG ${p}`);
  process.exit(1);
}
console.log(`OK demo/dist (${PAGES.length} pages, path2draw.js: ${built.length} exports)`);

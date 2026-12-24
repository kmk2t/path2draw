import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import { examplePages, licensePlugin, movedPages } from "../vite.config.ts";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(demo, "dist");
const mainEntry = fileURLToPath(import.meta.resolve("path2draw"));
const singleFile = resolve(out, "path2draw.js");
const schema = fileURLToPath(import.meta.resolve("path2draw/drawing-2.schema.json"));
const sitePath = "schema/drawing-2.json";
const siteSchema = resolve(out, sitePath);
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

mkdirSync(dirname(siteSchema), { recursive: true });
copyFileSync(schema, siteSchema);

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
  ...[...examplePages, ...Object.keys(movedPages)].map((name) => `examples/${name}/index.html`),
];

const problems = [];
for (const page of PAGES) {
  if (!existsSync(resolve(out, page))) problems.push(`${page} is missing from demo/dist`);
}
if (!readFileSync(resolve(out, "examples.html"), "utf8").includes('url=./examples/"')) {
  problems.push("examples.html does not send the old address to examples/");
}
for (const [name, doc] of Object.entries(movedPages)) {
  if (
    !readFileSync(resolve(out, `examples/${name}/index.html`), "utf8").includes(`/docs/${doc}"`)
  ) {
    problems.push(`examples/${name}/ does not send the old address to docs/${doc}`);
  }
}
const licenses = resolve(out, "THIRD-PARTY-LICENSES");
if (!existsSync(licenses) || !/^path2draw@\S+ \(MIT\)$/m.test(readFileSync(licenses, "utf8"))) {
  problems.push(
    "THIRD-PARTY-LICENSES of demo/dist does not list path2draw, which the site bundles",
  );
}
if (!existsSync(siteSchema) || !readFileSync(siteSchema).equals(readFileSync(schema))) {
  problems.push(`${sitePath} is not the drawing-2.schema.json of the package`);
}
const { $id } = JSON.parse(readFileSync(schema, "utf8"));
if ($id !== `https://kmk2t.github.io/path2draw/${sitePath}`) {
  problems.push(`the $id of the schema, ${$id}, is not where the site serves it`);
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

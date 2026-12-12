// The last step of the build of p2d: the page that vite.p2d.config.ts built into dist-web/ becomes one
// dist/p2d/index.html, next to dist/p2d/cli.js that tsdown built.
//   node scripts/p2d-assemble.mjs           assemble
//   node scripts/p2d-assemble.mjs --check   fail when dist/p2d/ is not built (prepack)
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LICENSE_FILE_NAME, mergeLicenses } from "./bundle-licenses.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "dist-web");
const dist = join(root, "dist/p2d");
const FILES = ["cli.js", "index.html"];

if (process.argv.includes("--check")) {
  const missing = FILES.filter((file) => !existsSync(join(dist, file)));
  if (missing.length > 0) {
    console.error(`dist/p2d/ has no ${missing.join(", ")}. Run \`bun run build\` first.`);
    process.exit(1);
  }
  console.log(`dist/p2d: ${FILES.join(", ")}`);
  process.exit(0);
}

let html = readFileSync(join(web, "index.html"), "utf8");
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, file) => {
  const code = readFileSync(join(web, file), "utf8").replaceAll("</script", "<\\/script");
  return `<script type="module">${code}</script>`;
});
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, file) => {
  return `<style>${readFileSync(join(web, file), "utf8")}</style>`;
});
if (/(src|href)="\.\//.test(html)) throw new Error("index.html still has external references");
writeFileSync(join(dist, "index.html"), html);

// The page names the license file of what it bundles from another package; the command's is already in dist/p2d/.
const pageLicenses = join(web, LICENSE_FILE_NAME);
if (existsSync(pageLicenses)) {
  const commandLicenses = join(dist, LICENSE_FILE_NAME);
  const texts = [pageLicenses, commandLicenses]
    .filter(existsSync)
    .map((f) => readFileSync(f, "utf8"));
  writeFileSync(commandLicenses, mergeLicenses(...texts));
}

rmSync(web, { recursive: true, force: true });
console.log(`dist/p2d: ${FILES.join(", ")}`);

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "dist-web");
const dist = join(root, "dist");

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

// The bundler writes the source path of each module as a comment; it depends on where the package manager keeps its store.
const cliPath = join(dist, "cli.js");
writeFileSync(
  cliPath,
  readFileSync(cliPath, "utf8").replace(/^\/\/ [^\n]*node_modules\/[^\n]*\n/gm, ""),
);

const licenses = [
  ["path2draw (MIT)", "node_modules/path2draw/LICENSE"],
  ["uqr (MIT)", "node_modules/uqr/LICENSE"],
];
let text = "This package bundles the following software.\n";
for (const [name, file] of licenses) {
  const body = readFileSync(join(root, file), "utf8").trimEnd();
  text += `\n${"=".repeat(60)}\n${name}\n${"=".repeat(60)}\n\n${body}\n`;
}
writeFileSync(join(dist, "THIRD-PARTY-LICENSES"), text);

rmSync(web, { recursive: true, force: true });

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

rmSync(web, { recursive: true, force: true });

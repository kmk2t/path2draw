import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = resolve(root, "../rakugaki/dist");
const to = resolve(root, "dist/p2d");
const FILES = ["cli.js", "index.html", "THIRD-PARTY-LICENSES"];

const check = process.argv.includes("--check");
const source = check ? to : from;
const missing = FILES.filter((file) => !existsSync(resolve(source, file)));
if (missing.length > 0) {
  console.error(
    check
      ? `dist/p2d/ has no ${missing.join(", ")}. Run \`bun run build\` at the root of the repository.`
      : `packages/rakugaki/dist/ has no ${missing.join(", ")}. Run \`bun run --filter rakugaki build\` first.`,
  );
  process.exit(1);
}
if (!check) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  for (const file of FILES) copyFileSync(resolve(from, file), resolve(to, file));
}
console.log(`dist/p2d: ${FILES.join(", ")}`);

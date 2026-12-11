// Checks that the package has no runtime dependencies.
//   node scripts/check-no-deps.mjs
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const problems = [];
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
for (const field of [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
  "bundleDependencies",
]) {
  const value = pkg[field];
  const size = Array.isArray(value) ? value.length : Object.keys(value ?? {}).length;
  if (size > 0) problems.push(`package.json has ${field} (path2draw has no runtime dependencies)`);
}

if (problems.length > 0) {
  for (const p of problems) console.error(`NG ${p}`);
  process.exit(1);
}
console.log("OK no runtime dependencies");

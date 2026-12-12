// Checks that the license of every installed package of the workspace is on the allowlist
// (license-allowlist.json), or is an exception with a reason.
//   node scripts/check-licenses.mjs
// It reads all the packages, not only the ones that are not devDependencies: what the command (p2d) and the
// site bundle are devDependencies too. CI runs it when the dependencies change, on every update of Dependabot,
// and before a release.
// licenseProblems takes the allowlist and the output of `bun pm licenses --json`, and returns the problems.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** True when one of the choices of an SPDX expression (… OR …) has only allowed licenses (… AND …). */
function isAllowed(expression, allowed) {
  return expression
    .replace(/[()]/g, "")
    .split(/\s+OR\s+/)
    .some((option) => option.split(/\s+AND\s+/).every((id) => allowed.has(id.trim())));
}

/**
 * @param {{ allow: string[], exceptions?: { name: string, license: string, reason: string }[] }} allowlist
 * @param {Record<string, { name: string, versions: string[] }[]>} licenses the packages by license
 * @returns {{ problems: string[], total: number }}
 */
export function licenseProblems({ allow, exceptions = [] }, licenses) {
  const problems = [];
  for (const e of exceptions) {
    if (!e.name || !e.license || !e.reason) {
      problems.push(`an exception needs a name, a license and a reason: ${JSON.stringify(e)}`);
    }
  }
  const allowed = new Set(allow);
  let total = 0;
  for (const [license, packages] of Object.entries(licenses)) {
    for (const pkg of packages) {
      total += 1;
      if (isAllowed(license, allowed)) continue;
      if (exceptions.some((e) => e.name === pkg.name && e.license === license)) continue;
      problems.push(`${pkg.name}@${pkg.versions.join(", ")}: ${license} is not on the allowlist`);
    }
  }
  return { problems, total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const allowlist = JSON.parse(readFileSync(resolve(pkg, "license-allowlist.json"), "utf8"));
  const output = execFileSync("bun", ["pm", "licenses", "--json"], {
    cwd: resolve(pkg, "../.."),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const { problems, total } = licenseProblems(allowlist, JSON.parse(output));
  if (problems.length > 0) {
    for (const p of problems) console.error(`NG ${p}`);
    console.error(
      "Add the license to allow in license-allowlist.json, or the package to exceptions with a reason.",
    );
    process.exit(1);
  }
  console.log(`OK the licenses of ${total} packages`);
}

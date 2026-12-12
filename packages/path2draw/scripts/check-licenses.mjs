// Checks that the license of every installed package of the workspace is on the allowlist
// (license-allowlist.json), or is an exception with a reason.
//   node scripts/check-licenses.mjs
// It reads all the packages, not only the ones that are not devDependencies: what the command (p2d) and the
// site bundle are devDependencies too.
// The name of an exception that ends with "-*" stands for every package whose name starts with what is before the
// "*": the binaries of a package for each platform, of which a machine installs only some.
// Each exception says whether it may ship in a bundle ("distribute"); the builds check what they bundle
// against the same allowlist, with the same reading of the SPDX expressions (path2draw-testing/bundle-licenses).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isAllowed, namesMatch } from "path2draw-testing/bundle-licenses";

export function licenseProblems({ allow, exceptions = [] }, licenses) {
  const problems = [];
  for (const e of exceptions) {
    if (!e.name || !e.license || !e.reason || typeof e.distribute !== "boolean") {
      problems.push(
        `an exception needs a name, a license, a reason and distribute (true or false): ${JSON.stringify(e)}`,
      );
    }
  }
  const allowed = new Set(allow);
  let total = 0;
  for (const [license, packages] of Object.entries(licenses)) {
    for (const pkg of packages) {
      total += 1;
      if (isAllowed(license, allowed)) continue;
      if (exceptions.some((e) => namesMatch(e.name, pkg.name) && e.license === license)) continue;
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
      'Add the license to allow in license-allowlist.json, or the package to exceptions with a reason and "distribute" (false when it only builds or tests and must not be bundled).',
    );
    process.exit(1);
  }
  console.log(`OK the licenses of ${total} packages`);
}

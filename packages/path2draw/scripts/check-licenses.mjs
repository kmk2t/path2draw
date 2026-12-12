// Checks that the license of every installed package of the workspace is on the allowlist
// (license-allowlist.json), or is an exception with a reason.
//   node scripts/check-licenses.mjs
// It reads all the packages, not only the ones that are not devDependencies: what the command (p2d) and the
// site bundle are devDependencies too.
// The name of an exception that ends with "-*" stands for every package whose name starts with what is before the
// "*": the binaries of a package for each platform, of which a machine installs only some.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function namesMatch(pattern, name) {
  return pattern.endsWith("-*") ? name.startsWith(pattern.slice(0, -1)) : pattern === name;
}

// An SPDX expression: AND binds tighter than OR, and parentheses group. "<id> WITH <exception>" is allowed
// only when the allowlist has it whole. An expression that does not parse is not allowed.
function isAllowed(expression, allowed) {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const atom = () => {
    const token = tokens[at++];
    if (token === "(") {
      const value = or();
      if (tokens[at++] !== ")") throw new Error("no )");
      return value;
    }
    if (token === undefined || token === ")" || token === "AND" || token === "OR") {
      throw new Error(`unexpected ${token}`);
    }
    if (tokens[at] === "WITH") {
      at += 1;
      return allowed.has(`${token} WITH ${tokens[at++]}`);
    }
    return allowed.has(token);
  };
  const and = () => {
    let value = atom();
    while (tokens[at] === "AND") {
      at += 1;
      value = atom() && value;
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (tokens[at] === "OR") {
      at += 1;
      value = and() || value;
    }
    return value;
  };
  try {
    const value = or();
    return at === tokens.length && value;
  } catch {
    return false;
  }
}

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
      "Add the license to allow in license-allowlist.json, or the package to exceptions with a reason.",
    );
    process.exit(1);
  }
  console.log(`OK the licenses of ${total} packages`);
}

// Checks, for each workspace of the root package.json, the licenses of the installed packages that the workspace
// brings in (its package.json, directly or not, devDependencies too) against <workspace>/license-allowlist.json.
// A workspace without an allowlist fails. What only the root installs is not checked: it builds nothing that ships.
//   node scripts/check-licenses.mjs
// The name of an exception that ends with "-*" stands for every package whose name starts with what is before the
// "*": the binaries of a package for each platform, of which a machine installs only some.
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync, realpathSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isAllowed, namesMatch } from "./bundle-licenses.mjs";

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

export function installedFrom(dir) {
  const names = new Set();
  const visited = new Set();
  const installed = (name, from) => {
    try {
      const found = findPackageJSON(name, from);
      return found && realpathSync(found);
    } catch (error) {
      // an optional or peer dependency that is not installed (an optional one for another platform)
      if (error?.code === "ERR_MODULE_NOT_FOUND") return undefined;
      throw error;
    }
  };
  const visit = (packageJson, own) => {
    const manifest = JSON.parse(readFileSync(packageJson, "utf8"));
    const from = pathToFileURL(packageJson);
    for (const name of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies,
      ...(own ? manifest.devDependencies : {}),
    })) {
      const found = installed(name, from);
      if (found === undefined) continue;
      names.add(name);
      // Each version of a package is a folder of its own, with dependencies of its own
      if (visited.has(found)) continue;
      visited.add(found);
      visit(found, false);
    }
  };
  visit(resolve(dir, "package.json"), true);
  return names;
}

const ALLOWLIST = "license-allowlist.json";

/**
 * The folders of the workspaces that the package.json of `root` names, relative to `root` and sorted. A pattern
 * that matches no folder with a package.json throws, so a workspace written wrong is not left unchecked.
 */
export function workspaceFolders(root) {
  const { workspaces = [] } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const patterns = Array.isArray(workspaces) ? workspaces : (workspaces.packages ?? []);
  const folders = patterns.flatMap((pattern) => {
    const found = globSync(pattern, { cwd: root }).filter((folder) =>
      existsSync(join(root, folder, "package.json")),
    );
    if (found.length === 0) {
      throw new Error(
        `the workspaces of the package.json of the root: ${JSON.stringify(pattern)} matches no folder with a package.json`,
      );
    }
    return found;
  });
  return [...new Set(folders)].sort();
}

/**
 * Checks each workspace of `root` against its own allowlist. `licenses` is what `bun pm licenses --json` prints
 * at the root: the installed packages of the whole repository, by license.
 */
export function checkWorkspaces(root, licenses) {
  return workspaceFolders(root).map((workspace) => {
    const dir = join(root, workspace);
    if (!existsSync(join(dir, ALLOWLIST))) {
      return {
        workspace,
        problems: [`it has no ${ALLOWLIST}, so the licenses of what it brings in are not checked`],
        total: 0,
      };
    }
    const allowlist = JSON.parse(readFileSync(join(dir, ALLOWLIST), "utf8"));
    const ours = installedFrom(dir);
    const own = Object.fromEntries(
      Object.entries(licenses)
        .map(([license, packages]) => [license, packages.filter((p) => ours.has(p.name))])
        .filter(([, packages]) => packages.length > 0),
    );
    return { workspace, ...licenseProblems(allowlist, own) };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const output = execFileSync("bun", ["pm", "licenses", "--json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const results = checkWorkspaces(root, JSON.parse(output));
  if (results.length === 0) {
    console.error("NG the package.json of the root names no workspace");
    process.exit(1);
  }
  let failed = false;
  for (const { workspace, problems, total } of results) {
    if (problems.length === 0) {
      console.log(`OK ${workspace}: the licenses of ${total} packages`);
      continue;
    }
    failed = true;
    for (const p of problems) console.error(`NG ${workspace}: ${p}`);
  }
  if (failed) {
    console.error(
      `Add the license to allow in the ${ALLOWLIST} of the workspace, or the package to exceptions with a reason and "distribute" (false when it only builds or tests and must not be bundled).`,
    );
    process.exit(1);
  }
}

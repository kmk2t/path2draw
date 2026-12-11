// The release labels of a pull request: what changed in what path2draw ships between two commits,
// and whether that is a new feature (new-feature) or breaks what works now (breaking-change).
// It compares the public surface of the library (docs/reference/surface.md, made by `bun run api`
// and kept up to date by `bun run api:check`), the exports and bin of package.json, and the
// options and exit codes of p2d (the tables of the README, made from rakugaki's options.ts and
// kept up to date by its docs:check). It only reads git: no install, no build.
//   node packages/path2draw/scripts/release-labels.mjs <base> <head> [--github]
// The labels are a hint for the release: the maintainer picks the version (CONTRIBUTING.md,
// Release labels). It never fails on what it finds; it fails only when it cannot read a file.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSurface } from "./api-surface.mjs";

export const LABEL_FEATURE = "new-feature";
export const LABEL_BREAKING = "breaking-change";
export const LABELS = [LABEL_FEATURE, LABEL_BREAKING];

const FILES = {
  surface: "packages/path2draw/docs/reference/surface.md",
  pkg: "packages/path2draw/package.json",
  readme: "README.md",
};

const IN = "in";
const OUT = "out";
/** Given only as `Partial<T>`: the members of T may be left out, so a new one breaks nothing. */
const PARTIAL = "in?";
const TYPE_KINDS = new Set(["interface", "type", "class", "enum"]);
const BOTH = new Set([IN, OUT]);

/** The parts of a key: `<import>:<name>[.<member>][#<n>]` and one suffix. */
export function keyParts(key) {
  const m =
    /^(?<item>[^(<[]+?)(?:\((?<param>\d+)\)|(?<returns>\(\))|(?<types><>)|\[(?<heritage>\w+)\])?$/.exec(
      key,
    );
  const item = m?.groups?.item ?? key;
  const colon = item.indexOf(":");
  const path = item.slice(colon + 1);
  const dot = path.indexOf(".");
  const owner = dot === -1 ? undefined : `${item.slice(0, colon)}:${path.slice(0, dot)}`;
  return {
    item,
    owner,
    top: owner ?? item.replace(/#\d+$/, ""),
    overload: /#\d+$/.test(item),
    param: m?.groups?.param,
    returns: m?.groups?.returns !== undefined,
    types: m?.groups?.types !== undefined,
    heritage: m?.groups?.heritage,
  };
}

/** Splits a type at its top-level `|`, sorted, so that `a | b` and `b | a` are the same. */
export function unionOf(type = "") {
  const parts = [];
  let depth = 0;
  let quote;
  let start = 0;
  for (let i = 0; i < type.length; i++) {
    const c = type[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = undefined;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{<".includes(c)) depth++;
    else if (")]}".includes(c) || (c === ">" && type[i - 1] !== "=")) depth--;
    else if (c === "|" && depth === 0) {
      parts.push(type.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(type.slice(start));
  return [...new Set(parts.map((p) => p.trim()).filter(Boolean))].sort();
}

/** The exported type names a type mentions, and whether each one is only given as Partial<…>. */
function references(type, names) {
  const found = new Map();
  for (const m of (type ?? "").matchAll(/[A-Za-z_$][\w$]*/g)) {
    if (!names.has(m[0])) continue;
    const name = m[0];
    const all = type.match(new RegExp(`(?<![\\w$])${name}(?![\\w$])`, "g"))?.length ?? 0;
    const partial = type.match(new RegExp(`Partial<${name}>`, "g"))?.length ?? 0;
    found.set(name, all === partial);
  }
  return found;
}

const flip = (dirs) => new Set([...dirs].map((d) => (d === OUT ? IN : OUT)));
const plain = (dirs) => new Set([...dirs].map((d) => (d === PARTIAL ? IN : d)));

/**
 * Which way each exported type goes: in (users pass it to path2draw), out (path2draw gives it to
 * users), or both. A function's parameters are in and its return type out; a method's parameters
 * go the other way from its type; a property that users can set goes in too.
 * @param {Map<string, { key: string, kind: string, readonly: boolean, type?: string }>} records
 * @returns {Map<string, Set<string>>} the ways of each top-level key
 */
export function directions(records) {
  /** @type {Map<string, string[]>} the keys of each exported type name */
  const byName = new Map();
  for (const r of records.values()) {
    const { item, owner, overload } = keyParts(r.key);
    if (owner || overload || item !== r.key || !TYPE_KINDS.has(r.kind)) continue;
    const name = item.slice(item.indexOf(":") + 1);
    byName.set(name, [...(byName.get(name) ?? []), item]);
  }
  const ways = new Map();
  let changed = true;
  const give = (type, dirs) => {
    for (const [name, partial] of references(type, byName)) {
      const add = partial ? new Set([...dirs].map((d) => (d === IN ? PARTIAL : d))) : dirs;
      for (const key of byName.get(name) ?? []) {
        const set = ways.get(key) ?? new Set();
        for (const d of add) {
          if (!set.has(d)) {
            set.add(d);
            changed = true;
          }
        }
        ways.set(key, set);
      }
    }
  };
  while (changed) {
    changed = false;
    for (const r of records.values()) {
      const parts = keyParts(r.key);
      const ownerWays = parts.owner ? plain(ways.get(parts.owner) ?? new Set()) : undefined;
      const parent = records.get(parts.item);
      if (parts.param !== undefined) {
        if (parts.owner)
          give(r.type, parent?.kind === "constructor" ? new Set([IN]) : flip(ownerWays));
        else give(r.type, new Set([IN]));
      } else if (parts.returns) {
        give(r.type, parts.owner ? ownerWays : new Set([OUT]));
      } else if (parts.heritage || parts.types) {
        give(r.type, plain(ways.get(parts.top) ?? new Set()));
      } else if (parts.owner) {
        const extra = ownerWays.has(OUT) && !r.readonly && r.kind === "property" ? [IN] : [];
        give(r.type, new Set([...ownerWays, ...extra]));
      } else if (r.kind === "variable") {
        give(r.type, new Set([OUT]));
      } else if (r.kind === "type") {
        give(r.type, plain(ways.get(parts.item) ?? new Set()));
      } else if (r.kind === "class") {
        const set = ways.get(parts.item) ?? new Set();
        if (!set.has(OUT)) {
          ways.set(parts.item, set.add(OUT));
          changed = true;
        }
      }
    }
  }
  return ways;
}

/**
 * The options and exit codes of p2d, from the tables of the README.
 * @param {string} readme the text of README.md
 */
export function readP2d(readme) {
  const table = (part) => {
    const m = new RegExp(`<!-- generated:${part} -->([\\s\\S]*?)<!-- /generated:${part} -->`).exec(
      readme,
    );
    if (!m) throw new Error(`README.md has no table ${part}`);
    return m[1]
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .slice(2)
      .map((line) => line.split("|")[1]?.trim() ?? "");
  };
  /** @type {Map<string, boolean>} each name of an option, and whether it takes a value */
  const options = new Map();
  for (const cell of table("p2d-options")) {
    for (const m of cell.matchAll(/`(-[\w-]+)( [^`]+)?`/g)) options.set(m[1], m[2] !== undefined);
  }
  const exitCodes = new Set(table("p2d-exit-codes").map(Number));
  return { options, exitCodes };
}

const has = (dirs, ...ways) => ways.some((w) => dirs.has(w));
const label = (labels, name, text) => labels.push({ label: name, text });

/** How the type of a part changed, given which way the part goes. */
function typeChange(where, before, after, dirs, out) {
  const [a, b] = [unionOf(before), unionOf(after)];
  const removed = a.filter((t) => !b.includes(t));
  const added = b.filter((t) => !a.includes(t));
  if (removed.length === 0 && added.length === 0) return;
  const text = `${where}: the type changed from \`${before}\` to \`${after}\``;
  const takesIn = has(dirs, IN, PARTIAL);
  if ((removed.length > 0 && takesIn) || (added.length > 0 && !takesIn)) {
    label(out, LABEL_BREAKING, text);
  } else {
    label(out, undefined, `${text} (it accepts more: no label)`);
  }
}

/** The ways of a part: a member, a parameter or a return type. */
function waysOf(key, records, ways) {
  const parts = keyParts(key);
  const of = (k) => (ways.get(k)?.size ? ways.get(k) : BOTH);
  if (parts.param !== undefined) {
    if (!parts.owner) return new Set([IN]);
    return records.get(parts.item)?.kind === "constructor"
      ? new Set([IN])
      : flip(plain(of(parts.owner)));
  }
  if (parts.returns) return parts.owner ? plain(of(parts.owner)) : new Set([OUT]);
  if (parts.owner) {
    const owner = of(parts.owner);
    const record = records.get(key);
    const settable = owner.has(OUT) && record?.kind === "property" && !record.readonly;
    return new Set([...owner, ...(settable ? [IN] : [])]);
  }
  return of(parts.item);
}

/**
 * Compares the library's surface of two commits.
 * @returns {{ label: string | undefined, text: string }[]}
 */
export function compareSurface(before, after) {
  const out = [];
  const waysBefore = directions(before);
  const waysAfter = directions(after);
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort();
  /** Whether the item of a part (a parameter, a return type) is in both, of the same kind. */
  const kept = (item) =>
    before.get(item)?.kind !== undefined && before.get(item)?.kind === after.get(item)?.kind;
  for (const key of keys) {
    const [a, b] = [before.get(key), after.get(key)];
    const parts = keyParts(key);
    const where = `\`${key}\``;
    const part = parts.item !== key;
    // A part of what was added, removed or changed its kind is told with it.
    if (part && !kept(parts.item)) continue;
    if (!part && parts.owner && !(before.has(parts.owner) && after.has(parts.owner))) continue;
    if (a === undefined && b !== undefined) {
      const ways = waysOf(key, after, waysAfter);
      if (parts.param !== undefined) {
        if (b.optional || !has(ways, IN))
          label(out, undefined, `${where}: a new optional parameter \`${b.name}\` (no label)`);
        else label(out, LABEL_BREAKING, `${where}: a new required parameter \`${b.name}\``);
      } else if (parts.heritage && !has(ways, IN, PARTIAL)) {
        label(out, LABEL_FEATURE, `${where}: now ${parts.heritage} \`${b.type}\``);
      } else if (part) {
        label(out, LABEL_BREAKING, `${where}: added \`${b.type}\``);
      } else if (parts.overload) {
        label(out, undefined, `${where}: a new overload (no label)`);
      } else if (!parts.owner) {
        label(out, LABEL_FEATURE, `${where}: a new ${b.kind}`);
      } else if (!has(ways, IN, PARTIAL)) {
        label(out, LABEL_FEATURE, `${where}: a new ${b.kind} of a type that path2draw gives`);
      } else if (b.optional || !has(ways, IN)) {
        label(out, undefined, `${where}: a new optional ${b.kind} (no label)`);
      } else {
        label(out, LABEL_BREAKING, `${where}: a new required ${b.kind} of a type that users pass`);
      }
      continue;
    }
    if (a !== undefined && b === undefined) {
      const what =
        parts.param !== undefined ? `the parameter \`${a.name}\` was removed` : "removed";
      label(out, LABEL_BREAKING, `${where}: ${what}`);
      continue;
    }
    if (a === undefined || b === undefined) continue;
    const ways = new Set([...waysOf(key, before, waysBefore), ...waysOf(key, after, waysAfter)]);
    if (a.kind !== b.kind) {
      label(out, LABEL_BREAKING, `${where}: was a ${a.kind}, is a ${b.kind}`);
      continue;
    }
    if (parts.types || parts.heritage) {
      if (a.type !== b.type) {
        label(out, LABEL_BREAKING, `${where}: changed from \`${a.type}\` to \`${b.type}\``);
      }
      continue;
    }
    if (a.optional && !b.optional && has(ways, IN)) {
      label(out, LABEL_BREAKING, `${where}: was optional, is required`);
    }
    if (!a.optional && b.optional && has(ways, OUT)) {
      label(out, LABEL_BREAKING, `${where}: was always there, may be left out now`);
    }
    if (!a.readonly && b.readonly && has(ways, OUT)) {
      label(out, LABEL_BREAKING, `${where}: is read-only now`);
    }
    if (a.readonly && !b.readonly && has(ways, OUT)) {
      label(out, LABEL_FEATURE, `${where}: can be set now`);
    }
    if (a.type !== b.type) typeChange(where, a.type, b.type, ways, out);
  }
  return out;
}

/**
 * Compares the exports and bin of package.json, and the options and exit codes of p2d.
 * @returns {{ label: string | undefined, text: string }[]}
 */
export function comparePackage(before, after) {
  const out = [];
  const diff = (a, b, onAdd, onRemove) => {
    for (const name of [...b].filter((n) => !a.has(n)).sort()) onAdd(name);
    for (const name of [...a].filter((n) => !b.has(n)).sort()) onRemove(name);
  };
  const imports = (pkg) =>
    new Set(
      Object.keys(pkg.exports ?? {}).map((p) =>
        p === "." ? pkg.name : `${pkg.name}/${p.slice(2)}`,
      ),
    );
  diff(
    imports(before.pkg),
    imports(after.pkg),
    (name) => label(out, LABEL_FEATURE, `\`${name}\`: a new import`),
    (name) => label(out, LABEL_BREAKING, `\`${name}\`: the import was removed`),
  );
  diff(
    new Set(Object.keys(before.pkg.bin ?? {})),
    new Set(Object.keys(after.pkg.bin ?? {})),
    (name) => label(out, LABEL_FEATURE, `\`${name}\`: a new command`),
    (name) => label(out, LABEL_BREAKING, `\`${name}\`: the command was removed`),
  );
  const [a, b] = [before.p2d, after.p2d];
  diff(
    new Set(a.options.keys()),
    new Set(b.options.keys()),
    (name) => label(out, undefined, `\`p2d ${name}\`: a new option (no label)`),
    (name) => label(out, LABEL_BREAKING, `\`p2d ${name}\`: the option was removed`),
  );
  for (const [name, takes] of b.options) {
    if (a.options.has(name) && a.options.get(name) !== takes) {
      label(
        out,
        LABEL_BREAKING,
        `\`p2d ${name}\`: ${takes ? "takes a value now" : "takes no value now"}`,
      );
    }
  }
  diff(
    a.exitCodes,
    b.exitCodes,
    (code) => label(out, LABEL_BREAKING, `\`p2d\`: a new exit code ${code}`),
    (code) => label(out, LABEL_BREAKING, `\`p2d\`: the exit code ${code} was removed`),
  );
  return out;
}

/**
 * The labels from the files of two commits. A commit without the surface page (made before it
 * was added) is not compared for the library: that is said in the notes.
 * @param {{ surface?: string, pkg: string, readme: string }} before the texts of the files
 * @param {{ surface?: string, pkg: string, readme: string }} after
 * @returns {{ labels: string[], changes: { label: string | undefined, text: string }[],
 *   notes: string[] }}
 */
export function releaseLabels(before, after) {
  const notes = [];
  const changes = [];
  if (before.surface === undefined || after.surface === undefined) {
    notes.push(
      `the library was not compared: ${before.surface === undefined ? "the base" : "the head"} has no ${FILES.surface}`,
    );
  } else {
    changes.push(...compareSurface(parseSurface(before.surface), parseSurface(after.surface)));
  }
  const side = (files) => ({ pkg: JSON.parse(files.pkg), p2d: readP2d(files.readme) });
  changes.push(...comparePackage(side(before), side(after)));
  const labels = LABELS.filter((name) => changes.some((c) => c.label === name));
  return { labels, changes, notes };
}

/** The text of the result, for a person (and the job summary of GitHub, as Markdown). */
export function render({ labels, changes, notes }, title) {
  const out = [`### ${title}`, "", `Labels: ${labels.length > 0 ? labels.join(", ") : "none"}`];
  for (const name of [LABEL_BREAKING, LABEL_FEATURE, undefined]) {
    const list = changes.filter((c) => c.label === name);
    if (list.length === 0) continue;
    out.push("", `${name ?? "No label"}:`, ...list.map((c) => `- ${c.text}`));
  }
  if (changes.length === 0) out.push("", "Nothing that path2draw ships changed.");
  for (const note of notes) out.push("", `Note: ${note}.`);
  out.push(
    "",
    "Behaviour, defaults, the output of p2d and the look of the app are not compared: the maintainer reads those at release time.",
  );
  return `${out.join("\n")}\n`;
}

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** The texts of the files at a commit; a file that is not there is undefined. */
export function readCommit(rev) {
  const show = (path) => {
    try {
      return execFileSync("git", ["show", `${rev}:${path}`], {
        cwd: repo,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 64 * 1024 * 1024,
      });
    } catch {
      return undefined;
    }
  };
  const files = { surface: show(FILES.surface), pkg: show(FILES.pkg), readme: show(FILES.readme) };
  for (const name of ["pkg", "readme"]) {
    if (files[name] === undefined) throw new Error(`${rev} has no ${FILES[name]}`);
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, head] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (!base || !head) {
    console.error("usage: node release-labels.mjs <base> <head> [--github]");
    process.exit(2);
  }
  const result = releaseLabels(readCommit(base), readCommit(head));
  const text = render(result, `Release labels (${base.slice(0, 7)}..${head.slice(0, 7)})`);
  process.stdout.write(text);
  if (process.argv.includes("--github")) {
    for (const c of result.changes) {
      if (c.label) console.log(`::notice title=${c.label}::${c.text.replaceAll("\n", " ")}`);
    }
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `labels=${result.labels.join(",")}\n`);
    }
  }
}

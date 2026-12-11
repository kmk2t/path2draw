// Checks the README and the docs: the code blocks and docs/snippets, the sections of the README,
// the first example of docs/ui.md, the tables and the links.
//   node scripts/check-docs.mjs
// checkDocs takes the texts of the files and the list of the files, and returns the problems.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The pages, by their path from packages/path2draw. */
export const ROOT_README = "../../README.md";
const UI = "docs/ui.md";
const DOCS = [
  "README.md",
  "docs/api.md",
  UI,
  "docs/recipes.md",
  "docs/install.md",
  "docs/comparison.md",
];
export const PAGES = [ROOT_README, ...DOCS];
/** Pages whose links are checked too. */
export const LINK_PAGES = [...PAGES, "CHANGELOG.md", "../../CONTRIBUTING.md", "../../SECURITY.md"];

const SNIPPETS = "docs/snippets/";
const EXAMPLE_PAGES = "../../demo/examples/";
const UNTAGGED_LANGS = ["sh", "ini", "yaml", "toml", "json"];
/** Examples that only tsc checks: they have no browser test. */
const TYPE_CHECKED_BUT_NOT_RUN = [];
const FUNCTIONS = [
  "draw",
  "penTool",
  "eraserTool",
  "moveTool",
  "shapeTool",
  "lineTool",
  "polylineTool",
  "editTool",
  "isValidationError",
  "zoomGestures",
  "mountDrawingApp",
  "openDrawingAppDialog",
];
/** The examples about a type import that type. */
const TYPE_EXAMPLES = {
  "path-style.ts": ["type PathStyle"],
  "ui-dialog.ts": ["import type { DrawingData }"],
  "ui-own-tool.ts": ["type AppTool"],
};
const README_SECTIONS = [
  "## Basic usage",
  "## Just drawing, with your own UI",
  "## The full drawing app",
  "## Examples",
  "## Command line: `p2d`",
  "## Entry points",
  "## Docs",
  "## License",
  "## Development",
];
const README_MAX_LINES = 190;
const README_HEAD_LINES = 40;
const FIRST_EXAMPLE_MAX_LINES = 5;
const CELL_MAX = 200;

const withoutCode = (text) => text.replace(/^```[\s\S]*?^```$/gm, "");

/** The ids GitHub gives the headings of a document: lower case, punctuation dropped, spaces to "-". */
function anchors(text) {
  const ids = new Set();
  for (const m of withoutCode(text).matchAll(/^#{1,6} (.+)$/gm)) {
    ids.add(
      m[1]
        .toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu, "")
        .replaceAll(" ", "-"),
    );
  }
  return ids;
}

/** The blocks tagged example=<name> of the docs, by <name>.<lang>. */
function examplesOf(texts, problems) {
  const found = new Map();
  for (const doc of DOCS) {
    for (const m of (texts[doc] ?? "").matchAll(/^```(\w+) example=([\w-]+)\n([\s\S]*?)^```$/gm)) {
      const [, lang, name, body] = m;
      const key = `${name}.${lang}`;
      if (found.has(key)) problems.push(`${doc}: ${key} appears twice`);
      else found.set(key, { lang, body, doc });
    }
  }
  return found;
}

function checkExamples(texts, files, problems) {
  const examples = examplesOf(texts, problems);

  for (const doc of PAGES) {
    const fences = (texts[doc] ?? "").match(/^```\w.*$/gm) ?? [];
    for (const line of fences) {
      if (!/ example=[\w-]+$/.test(line) && !UNTAGGED_LANGS.includes(line.slice(3))) {
        problems.push(`${doc}: the code block ${line} has no example=<name> tag`);
      }
    }
  }

  const snippetFiles = files
    .filter((file) => file.startsWith(SNIPPETS) && !file.slice(SNIPPETS.length).includes("/"))
    .map((file) => file.slice(SNIPPETS.length))
    .filter((file) => !file.endsWith(".browser.test.ts"));
  for (const file of snippetFiles) {
    if (!examples.has(file)) problems.push(`${SNIPPETS}${file} is in no example=<name> block`);
  }
  for (const [file, { body, doc }] of examples) {
    if (!snippetFiles.includes(file)) problems.push(`${doc}: ${SNIPPETS}${file} does not exist`);
    else if (texts[SNIPPETS + file] !== body) {
      problems.push(`${doc}: the block of ${file} is not the text of ${SNIPPETS}${file}`);
    }
  }

  for (const [file, { lang, body }] of examples) {
    if (lang !== "ts" && lang !== "tsx") continue;
    const allowed = new Set([...FUNCTIONS, ...(TYPE_EXAMPLES[file] ?? [])]);
    if (!TYPE_EXAMPLES[file] && /import\s+type\b/.test(body)) {
      problems.push(`${file}: imports a type of path2draw`);
    }
    for (const m of body.matchAll(/import\s*\{([^}]*)\}\s*from\s*"path2draw[^"]*"/g)) {
      for (const name of m[1].split(",").map((s) => s.trim())) {
        if (name && !allowed.has(name)) problems.push(`${file}: imports ${name}`);
      }
    }
  }
  for (const [file, types] of Object.entries(TYPE_EXAMPLES)) {
    for (const name of types) {
      if (!examples.get(file)?.body.includes(name)) problems.push(`${file}: has no ${name}`);
    }
  }

  for (const file of examples.keys()) {
    const name = file.slice(0, file.lastIndexOf("."));
    if (TYPE_CHECKED_BUT_NOT_RUN.includes(file)) continue;
    const test = `${SNIPPETS}${name}.browser.test.ts`;
    if (!files.includes(test)) problems.push(`${SNIPPETS}${file} has no ${name}.browser.test.ts`);
    else if (!texts[test]?.includes(`"./${file}`)) problems.push(`${test} does not load ./${file}`);
  }

  for (const doc of PAGES) {
    const inside = withoutCode(texts[doc] ?? "").match(/\b(Scene|Patch|ShapeId|SceneStore)\b/);
    if (inside) problems.push(`${doc}: names ${inside[0]}, a type inside path2draw`);
  }
}

function checkReadme(texts, files, problems) {
  const readme = texts[ROOT_README] ?? "";
  const lines = readme.split("\n");
  const sections = withoutCode(readme).match(/^## .+$/gm) ?? [];
  if (sections.join("\n") !== README_SECTIONS.join("\n")) {
    problems.push(
      `${ROOT_README}: the sections are ${JSON.stringify(sections)}, not ${JSON.stringify(README_SECTIONS)}`,
    );
  }
  if (lines.length > README_MAX_LINES) {
    problems.push(`${ROOT_README}: ${lines.length} lines, more than ${README_MAX_LINES}`);
  }

  const head = lines.slice(0, README_HEAD_LINES).join("\n");
  const inHead = `in the first ${README_HEAD_LINES} lines`;
  if (!/^Hand drawing on a `<canvas>`/.test(lines[2] ?? "")) {
    problems.push(
      `${ROOT_README}: line 3 does not say what it does ("Hand drawing on a \`<canvas>\`…")`,
    );
  }
  const firstExample = head.match(/```ts example=own-ui\n([\s\S]*?)^```$/m)?.[1];
  if (firstExample === undefined) problems.push(`${ROOT_README}: no own-ui example ${inHead}`);
  else if (firstExample.trim().split("\n").length > FIRST_EXAMPLE_MAX_LINES) {
    problems.push(
      `${ROOT_README}: the own-ui example is longer than ${FIRST_EXAMPLE_MAX_LINES} lines`,
    );
  }
  for (const link of [
    "](https://kmk2t.github.io/path2draw/)",
    "packages/path2draw/docs/install.md)",
  ]) {
    if (!head.includes(link)) problems.push(`${ROOT_README}: no link ${link} ${inHead}`);
  }

  const examplePages = new Set(
    files
      .filter((file) => file.startsWith(EXAMPLE_PAGES))
      .map((file) => file.slice(EXAMPLE_PAGES.length).split("/"))
      .filter((parts) => parts.length > 1 && parts[0] !== "react")
      .map((parts) => parts[0]),
  );
  if (examplePages.size === 0) problems.push(`${EXAMPLE_PAGES} has no example page`);
  for (const name of examplePages) {
    for (const link of [
      `(https://kmk2t.github.io/path2draw/examples/${name}/)`,
      `([source](demo/examples/${name}))`,
    ]) {
      if (!readme.includes(link)) problems.push(`${ROOT_README}: no link ${link}`);
    }
  }

  if (/token|401|\.npmrc/i.test(readme)) {
    problems.push(`${ROOT_README}: says something about tokens (that is in docs/install.md)`);
  }

  const install = texts["docs/install.md"] ?? "";
  const firstCommand = install.match(/^```sh\n([\s\S]*?)^```$/m)?.[1] ?? "";
  if (!/^npm install path2draw\n/.test(firstCommand)) {
    problems.push(
      "docs/install.md: does not start with the install from npm (npm install path2draw)",
    );
  }
}

function checkUiPage(texts, problems) {
  const doc = texts[UI] ?? "";
  const code = /```ts[^\n]*\n([\s\S]*?)```/.exec(doc)?.[1] ?? "";
  const expected = [
    'import { mountDrawingApp } from "path2draw/ui";',
    "",
    'mountDrawingApp(document.querySelector("#app")!);',
  ];
  if (code.trim() !== expected.join("\n")) {
    problems.push(
      `${UI}: the first example is not one import of mountDrawingApp and one call of it, with no options`,
    );
  }
  const first = doc.indexOf("## Options you will want first");
  const all = doc.indexOf("## All options");
  if (!(doc.indexOf(code) < first && first < all)) {
    problems.push(
      `${UI}: the order is not the first example, "Options you will want first", "All options"`,
    );
  }
  const section = doc.slice(first, all);
  for (const name of ["storageKey", "onChange", "lang"]) {
    if (!section.includes(`- **\`${name}\`**`)) {
      problems.push(`${UI}: "Options you will want first" has no ${name}`);
    }
  }
  const from = new Set([...doc.matchAll(/from "([^"]+)"/g)].map((m) => m[1]));
  for (const name of from) {
    if (name !== "path2draw" && name !== "path2draw/ui") {
      problems.push(`${UI}: imports from ${name}`);
    }
  }
  for (const name of ["path2draw", "path2draw/ui"]) {
    if (!from.has(name)) problems.push(`${UI}: never imports from ${name}`);
  }
  if (doc.includes('"path2draw-ui"')) problems.push(`${UI}: names a package path2draw-ui`);
}

function checkTables(texts, problems) {
  for (const doc of PAGES) {
    for (const row of withoutCode(texts[doc] ?? "").match(/^\|.*\|$/gm) ?? []) {
      const cells = row
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim());
      for (const cell of cells) {
        if (cell.length > CELL_MAX) {
          problems.push(`${doc}: a table cell of ${cell.length} characters: ${cell.slice(0, 60)}…`);
        }
      }
    }
  }
}

const PACKAGE = "packages/path2draw";
/** "../../packages/path2draw/docs/" is "docs", "../../README.md" stays. */
const fromPackage = (path) => posix.relative(PACKAGE, posix.join(PACKAGE, path)) || ".";

function checkLinks(texts, files, problems) {
  const exists = (path) =>
    path === "." || files.some((file) => file === path || file.startsWith(`${path}/`));
  for (const doc of LINK_PAGES) {
    const text = withoutCode(texts[doc] ?? "");
    const links = [
      ...text.matchAll(/\]\((?!https?:|mailto:)([^)#\s]*)(?:#([^)\s]*))?\)/g),
      ...text.matchAll(/\b(?:src|href)="(?!https?:)([^"#]*)(?:#([^"]*))?"/g),
    ];
    for (const [, file, hash] of links) {
      const target = file === "" ? doc : fromPackage(posix.join(posix.dirname(doc), file));
      if (!exists(target)) problems.push(`${doc}: ${file} does not exist`);
      else if (hash !== undefined && target.endsWith(".md")) {
        if (!anchors(texts[target] ?? "").has(hash)) {
          problems.push(`${doc}: no heading for ${file}#${hash}`);
        }
      }
    }
  }
}

/**
 * @param {{ texts: Record<string, string>, files: string[] }} input the texts of the pages, of
 *   the Markdown files they link to and of docs/snippets, and every file of the repository, by
 *   their path from packages/path2draw
 * @returns {string[]} the problems
 */
export function checkDocs({ texts, files }) {
  const problems = [];
  checkExamples(texts, files, problems);
  checkReadme(texts, files, problems);
  checkUiPage(texts, problems);
  checkTables(texts, problems);
  checkLinks(texts, files, problems);
  return problems;
}

function readRepository() {
  const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const repo = resolve(pkg, "../..");
  const listed = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    {
      cwd: repo,
      encoding: "utf8",
    },
  );
  const files = listed
    .split("\0")
    .filter((file) => file && existsSync(join(repo, file)))
    .map((file) => relative(pkg, join(repo, file)).split("\\").join(posix.sep));
  const texts = {};
  for (const file of files) {
    if (file.endsWith(".md") || file.startsWith(SNIPPETS)) {
      texts[file] = readFileSync(join(pkg, file), "utf8");
    }
  }
  return { texts, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkDocs(readRepository());
  if (problems.length > 0) {
    for (const p of problems) console.error(`NG ${p}`);
    process.exit(1);
  }
  console.log("OK README and docs");
}

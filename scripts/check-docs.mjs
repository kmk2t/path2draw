// Checks that every relative link of the Markdown files goes to a file, and to a heading, that exist.
//   node scripts/check-docs.mjs
// checkLinks takes the texts of the Markdown files and the list of the files, and returns the problems.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const withoutCode = (text) => text.replace(/^```[\s\S]*?^```$/gm, "").replace(/`[^`\n]*`/g, "");

/** The ids GitHub gives the headings of a document: lower case, punctuation dropped, spaces to "-". */
function anchors(text) {
  const ids = new Set();
  for (const m of text.replace(/^```[\s\S]*?^```$/gm, "").matchAll(/^#{1,6} (.+)$/gm)) {
    ids.add(
      m[1]
        .toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu, "")
        .replaceAll(" ", "-"),
    );
  }
  return ids;
}

/**
 * @param {{ texts: Record<string, string>, files: string[] }} input the texts of the Markdown files
 *   and every file of the repository, by their path from the root
 * @returns {string[]} the problems
 */
export function checkLinks({ texts, files }) {
  const problems = [];
  const exists = (path) =>
    path === "." || files.some((file) => file === path || file.startsWith(`${path}/`));
  for (const [doc, raw] of Object.entries(texts)) {
    const text = withoutCode(raw);
    const links = [
      ...text.matchAll(/\]\((?![a-z][\w+.-]*:)([^)#\s]*)(?:#([^)\s]*))?\)/gi),
      ...text.matchAll(/\b(?:src|href)="(?![a-z][\w+.-]*:)([^"#]*)(?:#([^"]*))?"/gi),
    ];
    for (const [, file, hash] of links) {
      if (file.startsWith("/")) continue;
      const target = file === "" ? doc : posix.normalize(posix.join(posix.dirname(doc), file));
      const path = target.replace(/\/$/, "") || ".";
      if (!exists(path)) problems.push(`${doc}: ${file} does not exist`);
      else if (hash !== undefined && hash !== "" && path.endsWith(".md")) {
        if (!anchors(texts[path] ?? "").has(hash)) {
          problems.push(`${doc}: no heading for ${file}#${hash}`);
        }
      }
    }
  }
  return problems;
}

function readRepository() {
  const repo = resolve(fileURLToPath(import.meta.url), "../..");
  const listed = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: repo, encoding: "utf8" },
  );
  const files = listed.split("\0").filter((file) => file && existsSync(join(repo, file)));
  const texts = {};
  for (const file of files) {
    if (file.endsWith(".md") && !file.startsWith(".claude/")) {
      texts[file] = readFileSync(join(repo, file), "utf8");
    }
  }
  return { texts, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkLinks(readRepository());
  if (problems.length > 0) {
    for (const p of problems) console.error(`NG ${p}`);
    process.exit(1);
  }
  console.log("OK the links of the Markdown files");
}

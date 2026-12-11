import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(pkg, "../..");
const source = join(repo, "README.md");
const target = join(pkg, "README.md");

const NOTE =
  "<!-- A copy of the README.md of the repository, made by scripts/readme-copy.mjs. Edit that file, then run bun run readme. -->";

const GITHUB = "https://github.com/kmk2t/path2draw";

const SHIPPED = [
  ...JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).files,
  "package.json",
  "README.md",
];
const isShipped = (moved) => SHIPPED.some((file) => moved === file || moved.startsWith(`${file}/`));

function moveLink(link, attribute) {
  if (/^(?:[a-z][\w+.-]*:|#|\/)/i.test(link)) return link;
  const [path, hash = ""] = link.split(/(?=#)/);
  if (path === "LICENSE") return `LICENSE${hash}`;
  const moved = relative(pkg, join(repo, path)).split("\\").join(posix.sep);
  if (moved === "" || isShipped(moved)) return (moved === "" ? "." : moved) + hash;
  const fromRoot = relative(repo, join(repo, path)).split("\\").join(posix.sep);
  const kind =
    attribute === "src" ? "raw" : statSync(join(repo, fromRoot)).isDirectory() ? "tree" : "blob";
  return `${GITHUB}/${kind}/main/${fromRoot}${hash}`;
}

// The links of a table get longer in the copy: pad its columns again, as the formatter does.
function alignTables(text) {
  return text.replace(/(?:^\|.*\|\n)+/gm, (table) => {
    const rows = table
      .trimEnd()
      .split("\n")
      .map((row) =>
        row
          .slice(1, -1)
          .split(/(?<!\\)\|/)
          .map((cell) => cell.trim()),
      );
    const widths = rows[0].map((_, i) =>
      Math.max(...rows.filter((_, r) => r !== 1).map((row) => row[i].length)),
    );
    const lines = rows.map((row, r) =>
      r === 1
        ? `| ${widths.map((w) => "-".repeat(w)).join(" | ")} |`
        : `| ${row.map((cell, i) => cell.padEnd(widths[i])).join(" | ")} |`,
    );
    return `${lines.join("\n")}\n`;
  });
}

function copyOf(text) {
  const withoutDevelopment = text.replace(/^## Development\n[\s\S]*?(?=^## |(?![\s\S]))/m, "");
  const outsideCode = withoutDevelopment.split(/(^```[\s\S]*?^```$)/m);
  const moved = outsideCode.map((part, i) =>
    i % 2 === 1
      ? part
      : alignTables(
          part
            .replace(/\]\(([^)\s]+)\)/g, (_, link) => `](${moveLink(link, "href")})`)
            .replace(
              /\b(src|href)="([^"]+)"/g,
              (_, name, link) => `${name}="${moveLink(link, name)}"`,
            ),
        ),
  );
  return `${NOTE}\n\n${moved.join("").trimEnd()}\n`;
}

const expected = copyOf(readFileSync(source, "utf8"));

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== expected) {
    console.error(
      "packages/path2draw/README.md is not the copy of README.md of the repository. Run bun run readme.",
    );
    process.exit(1);
  }
  console.log("packages/path2draw/README.md is the copy of README.md");
} else {
  writeFileSync(target, expected);
  console.log("wrote packages/path2draw/README.md");
}

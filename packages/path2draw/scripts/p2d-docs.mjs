// Writes the tables of the options and the exit codes of p2d (from src/p2d/options.ts) into the README and the
// manual of p2d (docs/p2d.md, docs/p2d.ja.md).
//   node scripts/p2d-docs.mjs           write them
//   node scripts/p2d-docs.mjs --check   fail when one is out of date
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { markdownTable, updateGenerated } from "path2draw-testing/generated";
import { EXIT_CODES, OPTIONS } from "../src/p2d/options.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(root, "../..");
const check = process.argv.includes("--check");

const flagsCell = ({ names, value }) =>
  names.map((name) => `\`${value === undefined ? name : `${name} ${value}`}\``).join(", ");

const optionsTable = (lang) =>
  markdownTable([
    lang === "ja" ? ["オプション", "意味"] : ["Option", "Meaning"],
    ...OPTIONS.map((option) => [flagsCell(option), option.readme[lang]]),
  ]);

const exitCodesTable = (lang) =>
  markdownTable([
    lang === "ja" ? ["コード", "意味"] : ["Code", "Meaning"],
    ...EXIT_CODES.map((exit) => [String(exit.code), exit.readme[lang]]),
  ]);

const forLang = (lang) => ({
  "p2d-options": optionsTable(lang),
  "p2d-exit-codes": exitCodesTable(lang),
});

const parts = new Map([
  [resolve(repo, "README.md"), forLang("en")],
  [resolve(root, "docs/p2d.md"), forLang("en")],
  [resolve(root, "docs/p2d.ja.md"), forLang("ja")],
]);

const problems = updateGenerated({
  parts,
  prefix: "p2d-",
  check,
  root: repo,
  command: "bun run docs",
});
for (const problem of problems) console.error(`NG ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);

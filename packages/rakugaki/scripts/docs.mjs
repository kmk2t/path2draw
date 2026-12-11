import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { markdownTable, updateGenerated } from "path2draw-testing/generated";
import { EXIT_CODES, OPTIONS } from "../src/options.ts";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const check = process.argv.includes("--check");

const readJson = (path) => JSON.parse(readFileSync(resolve(repo, path), "utf8"));
const marketplace = readJson(".claude-plugin/marketplace.json");
const githubRepo = /github\.com\/([^/]+\/[^/.]+)/.exec(
  readJson("packages/path2draw/package.json").repository.url,
)?.[1];
if (githubRepo === undefined) throw new Error("packages/path2draw/package.json has no GitHub URL");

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

const plugins = marketplace.plugins.map((plugin) => `"${plugin.name}@${marketplace.name}": true`);
const settings = `\`\`\`json
{
  "extraKnownMarketplaces": {
    "${marketplace.name}": {
      "source": { "source": "github", "repo": "${githubRepo}" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": { ${plugins.join(", ")} }
}
\`\`\``;

const forLang = (lang) => ({
  "p2d-options": optionsTable(lang),
  "p2d-exit-codes": exitCodesTable(lang),
  "p2d-settings": settings,
});

const parts = new Map([
  ["README.md", forLang("en")],
  ["packages/rakugaki/README.md", forLang("en")],
  ["packages/rakugaki/README.ja.md", forLang("ja")],
  ["plugins/rakugaki/README.md", { "p2d-settings": settings }],
]);

const problems = updateGenerated({
  parts: new Map([...parts].map(([file, texts]) => [resolve(repo, file), texts])),
  prefix: "p2d-",
  check,
  root: repo,
  command: "bun run docs",
});
for (const problem of problems) console.error(`NG ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);

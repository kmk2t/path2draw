import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EXIT_CODES, OPTIONS } from "../cli/options.ts";
import { markdownTable, updateGenerated } from "./generated.mjs";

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

// The settings.json of Claude Code that installs the plugin rakugaki, which runs p2d
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const marketplace = readJson(resolve(repo, ".claude-plugin/marketplace.json"));
const githubRepo = /github\.com\/([^/]+\/[^/.]+)/.exec(
  readJson(resolve(root, "package.json")).repository.url,
)?.[1];
if (githubRepo === undefined) throw new Error("package.json has no GitHub URL");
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
const settingsIn = ["README.md", "plugins/rakugaki/README.md", "plugins/rakugaki/README.ja.md"];

const problems = [
  ...updateGenerated({ parts, prefix: "p2d-", check, root: repo, command: "bun run docs" }),
  ...updateGenerated({
    parts: new Map(
      settingsIn.map((file) => [resolve(repo, file), { "rakugaki-settings": settings }]),
    ),
    prefix: "rakugaki-",
    check,
    root: repo,
    command: "bun run docs",
  }),
];
for (const problem of problems) console.error(`NG ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);

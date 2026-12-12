import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { updateGenerated } from "path2draw-testing/generated";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const check = process.argv.includes("--check");

const readJson = (path) => JSON.parse(readFileSync(resolve(repo, path), "utf8"));
const marketplace = readJson(".claude-plugin/marketplace.json");
const githubRepo = /github\.com\/([^/]+\/[^/.]+)/.exec(
  readJson("packages/rakugaki/package.json").repository.url,
)?.[1];
if (githubRepo === undefined) throw new Error("packages/rakugaki/package.json has no GitHub URL");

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

const files = [
  "README.md",
  "packages/rakugaki/README.md",
  "packages/rakugaki/README.ja.md",
  "plugins/rakugaki/README.md",
];

const problems = updateGenerated({
  parts: new Map(files.map((file) => [resolve(repo, file), { "rakugaki-settings": settings }])),
  prefix: "rakugaki-",
  check,
  root: repo,
  command: "bun run docs",
});
for (const problem of problems) console.error(`NG ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);

import { readFileSync } from "node:fs";

const text = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const json = (path) => JSON.parse(text(path));
const errors = [];

function checkMarketplacePluginUnversioned() {
  const plugin = json("plugins/rakugaki/.claude-plugin/plugin.json");
  const market = json(".claude-plugin/marketplace.json");
  const skill = text("plugins/rakugaki/skills/rakugaki/SKILL.md");

  if (plugin.version !== undefined) {
    errors.push(
      `plugins/rakugaki/.claude-plugin/plugin.json has a version (${plugin.version}); remove it (a release's version comes from its tag)`,
    );
  }
  if (market.name !== "path2draw") {
    errors.push(`.claude-plugin/marketplace.json is named ${market.name}; keep it path2draw`);
  }
  const entry = market.plugins?.find((p) => p.name === plugin.name);
  if (!entry) {
    errors.push(`.claude-plugin/marketplace.json has no plugin named ${plugin.name}`);
  } else {
    if (entry.source !== "./plugins/rakugaki") {
      errors.push(
        `.claude-plugin/marketplace.json: the source of ${plugin.name} is not ./plugins/rakugaki`,
      );
    }
    if (entry.version !== undefined) {
      errors.push(
        `.claude-plugin/marketplace.json gives ${plugin.name} a version (${entry.version}); remove it`,
      );
    }
  }
  if (!/^\s*p2d --description /m.test(skill)) {
    errors.push("plugins/rakugaki SKILL.md does not run p2d --description");
  }
  if (/\bnpx\b|pnpm dlx|bunx|CLAUDE_PLUGIN_ROOT|\b\d+\.\d+\.\d+\b/.test(skill)) {
    errors.push("plugins/rakugaki SKILL.md must not use npx, the plugin's folder or a version");
  }
}

function checkReadmesInstallThePlugin() {
  for (const readme of ["packages/rakugaki/README.md", "packages/rakugaki/README.ja.md"]) {
    const readmeText = text(readme);
    for (const line of [
      "/plugin marketplace add kmk2t/path2draw\n",
      "/plugin install rakugaki@path2draw",
      "claude --plugin-dir plugins/rakugaki",
      "p2d --open --description",
    ]) {
      if (!readmeText.includes(line))
        errors.push(`${readme} does not have ${JSON.stringify(line)}`);
    }
    if (/npx github:|kmk2t\/rakugaki|rakugaki-plugin|dist\/cli\.js/.test(readmeText)) {
      errors.push(`${readme} installs or runs the command another way than p2d of path2draw`);
    }
  }
}

checkMarketplacePluginUnversioned();
checkReadmesInstallThePlugin();

if (errors.length > 0) {
  for (const e of errors) console.error(`check-plugin-version: ${e}`);
  process.exit(1);
}
console.log("check-plugin-version ok (the plugin has no version)");

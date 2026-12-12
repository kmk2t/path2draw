import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { transform } from "lightningcss";
import { defineConfig, type Rolldown, type UserConfig } from "tsdown";
import manifest from "./package.json" with { type: "json" };
import { bundleLicenses } from "./scripts/bundle-licenses.mjs";

const INLINE = /\.css\?inline$/;
const ENTRIES = Object.fromEntries(
  Object.keys(manifest.exports).map((key) => {
    const name = key === "." ? "index" : key.slice("./".length);
    return [name, `src/${name}.ts`];
  }),
);
const ENTRY_FILES = new Set(
  Object.values(ENTRIES).map((file) => resolve(import.meta.dirname, file)),
);

const shared: UserConfig = {
  format: "esm",
  clean: ["dist/*", "!dist/p2d"],
  // tsconfig.json is for the typecheck (its paths point path2draw at src/); the build needs none of it
  tsconfig: false,
  fixedExtension: false,
};

const entryAsPublicInterfaceReexport: Rolldown.Plugin = {
  name: "entry-as-public-interface-reexport",
  load(id) {
    if (!ENTRY_FILES.has(id)) return null;
    const code = readFileSync(id, "utf8");
    const names = new Set<string>();
    for (const node of this.parse(code, { lang: "ts" }).body) {
      if (node.type !== "ExportNamedDeclaration") continue;
      for (const specifier of node.specifiers) {
        if (specifier.exported.type === "Identifier") names.add(specifier.exported.name);
      }
      const declaration = node.declaration;
      if (declaration?.type === "VariableDeclaration") {
        for (const { id: binding } of declaration.declarations) {
          if (binding.type === "Identifier") names.add(binding.name);
        }
      } else if (declaration?.type === "TSTypeAliasDeclaration") {
        names.add(declaration.id.name);
      }
    }
    const comment = /^\/\*\*[\s\S]*?\*\//.exec(code)?.[0] ?? "";
    return `${comment}\nexport { ${[...names].join(", ")} } from "./publicInterface.ts";\n`;
  },
};

export default defineConfig([
  {
    ...shared,
    entry: ENTRIES,
    // oxc writes the declarations file by file, as isolatedDeclarations does
    dts: { dtsOnly: true, generator: "oxc" },
    plugins: [entryAsPublicInterfaceReexport],
  },
  {
    ...shared,
    entry: ENTRIES,
    dts: false,
    plugins: [
      bundleLicenses({
        allowlist: resolve(import.meta.dirname, "license-allowlist.json"),
        root: import.meta.dirname,
      }),
      {
        name: "minified-css-string",
        resolveId(source, importer) {
          if (!INLINE.test(source) || !importer) return null;
          return resolve(dirname(importer), source);
        },
        load(id) {
          if (!INLINE.test(id)) return null;
          const file = id.replace(/\?inline$/, "");
          const { code } = transform({
            filename: file,
            code: readFileSync(file),
            minify: true,
          });
          return { code: `export default ${JSON.stringify(code.toString())};`, moduleType: "js" };
        },
      },
    ],
  },
  // The command p2d (the bin of the package); vite.p2d.config.ts builds its page
  {
    entry: { cli: "src/p2d/cli-bin.ts" },
    outDir: "dist/p2d",
    format: "esm",
    platform: "node",
    target: "node22",
    dts: false,
    tsconfig: false,
    fixedExtension: false,
    clean: true,
    define: { __P2D_VERSION__: JSON.stringify(manifest.version) },
    plugins: [
      bundleLicenses({
        allowlist: resolve(import.meta.dirname, "license-allowlist.json"),
        root: import.meta.dirname,
      }),
    ],
  },
]);

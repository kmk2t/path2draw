import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { defineConfig, type Rolldown, type UserConfig } from "tsdown";
import { build } from "vite";
import { bundleLicenses } from "../../scripts/bundle-licenses.mjs";
import manifest from "./package.json" with { type: "json" };

const INLINE = /\.css\?inline$/;
const ENTRIES = Object.fromEntries(
  Object.keys(manifest.exports).map((key) => {
    const name = key === "." ? "index" : key.slice("./".length);
    return [name, `src/${name}.ts`];
  }),
);
const declaresItsOwnTypes = (name: string): boolean => name.startsWith("schema/");
const PUBLIC_INTERFACE_ENTRY_FILES = new Set(
  Object.entries(ENTRIES)
    .filter(([name]) => !declaresItsOwnTypes(name))
    .map(([, file]) => resolve(import.meta.dirname, file)),
);

const EXPORT_NAMES_KEPT_BY_MINIFY = Object.values(ENTRIES).flatMap((file) =>
  [...readFileSync(resolve(import.meta.dirname, file), "utf8").matchAll(/^export \{([^}]*)\};/gm)]
    .flatMap((match) => (match[1] ?? "").split(","))
    .map((name) => name.trim())
    .filter(Boolean),
);

const shared: UserConfig = {
  format: "esm",
  clean: ["dist/*"],
  // tsconfig.json is for the typecheck (its paths point path2draw at src/); the build needs none of it
  tsconfig: false,
  fixedExtension: false,
};

const topComment = (code: string): string => /^\/\*\*[\s\S]*?\*\//.exec(code)?.[0] ?? "";

// The declarations are made from the file of a schema, which drops the comment at its top: the
// reference reads it there.
const schemaEntryComment: Rolldown.Plugin = {
  name: "schema-entry-comment",
  renderChunk(code, chunk) {
    if (!declaresItsOwnTypes(chunk.fileName)) return null;
    const source = resolve(import.meta.dirname, "src", chunk.fileName.replace(/\.d\.ts$/, ".ts"));
    return `${topComment(readFileSync(source, "utf8"))}\n${code}`;
  },
};

const entryAsPublicInterfaceReexport: Rolldown.Plugin = {
  name: "entry-as-public-interface-reexport",
  load(id) {
    if (!PUBLIC_INTERFACE_ENTRY_FILES.has(id)) return null;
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
    return `${topComment(code)}\nexport { ${[...names].join(", ")} } from "./publicInterface.ts";\n`;
  },
};

const MAIN_ENTRY = resolve(import.meta.dirname, "src/index.ts");
const INSIDE = "?inside";

// An entry keeps all it exports, so a module that imports one name of the main entry would load
// every tool. This copy is no entry: the import goes to the module of the name, and the app starts
// without the tools that `src/ui/rest.ts` loads later.
const mainEntryNameByName: Rolldown.Plugin = {
  name: "main-entry-name-by-name",
  resolveId(source, importer) {
    if (!importer || !source.endsWith("/index.ts")) return null;
    if (resolve(dirname(importer), source) !== MAIN_ENTRY) return null;
    return { id: `${MAIN_ENTRY}${INSIDE}`, moduleSideEffects: false };
  },
  load(id) {
    if (id !== `${MAIN_ENTRY}${INSIDE}`) return null;
    return { code: readFileSync(MAIN_ENTRY, "utf8"), moduleType: "ts" };
  },
};

export default defineConfig([
  {
    ...shared,
    entry: ENTRIES,
    // oxc writes the declarations file by file, as isolatedDeclarations does
    dts: { dtsOnly: true, generator: "oxc" },
    plugins: [entryAsPublicInterfaceReexport, schemaEntryComment],
  },
  {
    ...shared,
    entry: ENTRIES,
    dts: false,
    minify: { mangle: { reserved: EXPORT_NAMES_KEPT_BY_MINIFY } },
    plugins: [
      bundleLicenses({
        allowlist: resolve(import.meta.dirname, "license-allowlist.json"),
        root: import.meta.dirname,
      }),
      mainEntryNameByName,
      {
        name: "minified-css-string",
        resolveId(source, importer) {
          if (!INLINE.test(source) || !importer) return null;
          return resolve(dirname(importer), source);
        },
        async load(id) {
          if (!INLINE.test(id)) return null;
          const file = id.replace(/\?inline$/, "");
          this.addWatchFile(file);
          const result = await build({
            configFile: false,
            root: import.meta.dirname,
            envDir: false,
            publicDir: false,
            css: { postcss: {} },
            logLevel: "warn",
            build: {
              rolldownOptions: { input: file },
              cssCodeSplit: true,
              cssMinify: "lightningcss",
              cssTarget: "esnext",
              write: false,
            },
          });
          if (!("output" in result)) this.error(`Expected a Vite build output for ${file}`);
          const asset = result.output.find((item) => item.fileName.endsWith(".css"));
          const css = asset?.type === "asset" ? Buffer.from(asset.source).toString().trimEnd() : "";
          return { code: `export default ${JSON.stringify(css)};`, moduleType: "js" };
        },
      },
    ],
  },
]);

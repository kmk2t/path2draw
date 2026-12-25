import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";
import {
  collectLinks,
  exampleUses,
  renderEntry,
  renderIndex,
  SIZE_PARTS,
  undocumented,
} from "./api-docs.mjs";
import { renderSurface, SURFACE_PAGE } from "./api-surface.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..");
const root = resolve(repo, "packages/path2draw");
const check = process.argv.includes("--check");
const pagesDir = resolve(root, "docs/reference");
const cacheDir = resolve(repo, "node_modules/.cache/api-extractor");
mkdirSync(pagesDir, { recursive: true });

const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const name = pkg.name.replace(/^@[^/]+\//, "");
const targets = [];
for (const [subpath, entry] of Object.entries(pkg.exports)) {
  const types = typeof entry === "string" ? entry : entry.types;
  const label = subpath === "." ? name : `${name}-${subpath.slice(2).replaceAll("/", "-")}`;
  targets.push({
    label,
    types,
    importName: subpath === "." ? pkg.name : `${pkg.name}/${subpath.slice(2)}`,
    page: `${label}.md`,
    ...(subpath.startsWith("./schema/") && { source: `src/${subpath.slice(2)}.ts` }),
    modelPath: resolve(cacheDir, `${label}.api.json`),
  });
}

function exportedNames(t) {
  const text = readFileSync(resolve(root, t.types), "utf8");
  const names = new Set();
  for (const m of text.matchAll(/^export (?:type )?\{([^}]*)\}/gm)) {
    for (const part of m[1].split(",")) {
      const exported = part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)
        .pop();
      if (exported) names.add(exported);
    }
  }
  for (const m of text.matchAll(
    /^export (?:declare )?(?:function|class|const|interface|type)\s+(\w+)/gm,
  )) {
    names.add(m[1]);
  }
  return names;
}
for (const t of targets) t.names = exportedNames(t);

const INTERNAL_WORDS = [
  {
    pattern: /\b(scenes?|stores?)\b/i,
    hint: 'use the words of the README ("drawing")',
  },
  {
    pattern:
      /\b(rectTool|roundRectTool|ellipseTool|partEraserTool|ToolDef|ToolEnv|ToolPatch|ToolContext|createEditor|attachDrawing|openDrawingApp|defineTool|trackPointer|drawScene|createSceneStore|AttachDrawingOptions|DrawingDialogOptions|DrawingResult)\b/,
    hint: 'use the public API names (such as "drawing", "shapeTool", "eraserTool", "AppTool")',
  },
];

function internalWords(model) {
  const problems = [];
  const visit = (item) => {
    for (const { pattern, hint } of INTERNAL_WORDS) {
      const word = pattern.exec(item.docComment ?? "")?.[0];
      if (word) {
        problems.push(
          `${item.canonicalReference}: the doc comment says "${word}", an internal or removed name. Users read these comments in editor hovers; ${hint}`,
        );
      }
    }
    for (const member of item.members ?? []) visit(member);
  };
  visit(model);
  return problems;
}

let failed = false;
for (const t of targets) {
  const configObject = {
    projectFolder: root,
    mainEntryPointFilePath: resolve(root, t.types),
    compiler: {
      overrideTsconfig: {
        compilerOptions: {
          target: "ES2023",
          module: "ESNext",
          moduleResolution: "Bundler",
          skipLibCheck: true,
        },
      },
    },
    apiReport: { enabled: false },
    docModel: { enabled: true, apiJsonFilePath: t.modelPath },
    dtsRollup: { enabled: false },
    tsdocMetadata: { enabled: false },
    messages: {
      extractorMessageReporting: {
        default: { logLevel: "none" },
        "ae-forgotten-export": { logLevel: "warning" },
      },
      compilerMessageReporting: { default: { logLevel: "none" } },
      tsdocMessageReporting: { default: { logLevel: "none" } },
    },
  };
  const prepared = ExtractorConfig.prepare({
    configObject,
    configObjectFullPath: resolve(root, "api-extractor.json"),
    packageJsonFullPath: resolve(root, "package.json"),
  });
  const forgotten = [];
  const result = Extractor.invoke(prepared, {
    localBuild: !check,
    showVerboseMessages: false,
    messageCallback(message) {
      if (message.messageId === "ae-forgotten-export") {
        forgotten.push(message.text);
        message.logLevel = "none";
      }
      message.handled = true;
    },
  });
  const others = targets.filter((o) => o !== t);
  const problems = forgotten.filter((text) => {
    const symbol = /The symbol "(\w+)"/.exec(text)?.[1];
    return !(symbol && others.some((o) => o.names.has(symbol)));
  });
  if (result.succeeded) {
    t.model = JSON.parse(readFileSync(t.modelPath, "utf8"));
    problems.push(
      ...undocumented(t.model).map((missing) => `${missing} has no doc comment`),
      ...internalWords(t.model),
    );
  }
  for (const text of problems) console.error(`WARN ${t.label}: ${text}`);
  if (!result.succeeded || problems.length > 0) {
    failed = true;
    console.error(`NG ${t.label}`);
  }
}
if (failed) process.exit(1);

const links = collectLinks(targets);
const examplesDir = resolve(repo, "demo/examples");
const examples = exampleUses(
  readdirSync(examplesDir, { withFileTypes: true })
    .filter((dir) => dir.isDirectory())
    .flatMap((dir) =>
      readdirSync(resolve(examplesDir, dir.name))
        .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
        .sort()
        .map((file) => ({
          example: dir.name,
          file: relative(pagesDir, resolve(examplesDir, dir.name, file))
            .split(sep)
            .join("/"),
          text: readFileSync(resolve(examplesDir, dir.name, file), "utf8"),
          page: existsSync(resolve(examplesDir, dir.name, "index.html")),
        })),
    ),
);
const pages = new Map(targets.map((t) => [t.page, renderEntry(t, t.model, links, examples)]));
const indexNow = existsSync(resolve(pagesDir, "README.md"))
  ? readFileSync(resolve(pagesDir, "README.md"), "utf8")
  : "";
const sizes = Object.fromEntries(
  SIZE_PARTS.map((part) => [
    part,
    new RegExp(`<!-- generated:${part} -->([\\s\\S]*?)<!-- /generated:${part} -->`).exec(
      indexNow,
    )?.[1] ?? "",
  ]),
);
pages.set("README.md", renderIndex(targets, links, sizes));
pages.set(SURFACE_PAGE, renderSurface(targets));

const onDisk = readdirSync(pagesDir).filter((file) => file.endsWith(".md"));
for (const [file, text] of pages) {
  const path = resolve(pagesDir, file);
  const current = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  if (current === text) {
    console.log(`OK docs/reference/${file}`);
  } else if (check) {
    failed = true;
    console.error(
      `NG docs/reference/${file} is ${current === undefined ? "missing" : "out of date"}. Run \`bun run api\` and commit docs/reference/`,
    );
  } else {
    writeFileSync(path, text);
    console.log(`wrote docs/reference/${file}`);
  }
}
for (const file of onDisk.filter((file) => !pages.has(file))) {
  if (check) {
    failed = true;
    console.error(
      `NG docs/reference/${file} is not a page of an entry. Run \`bun run api\` and commit docs/reference/`,
    );
  } else {
    unlinkSync(resolve(pagesDir, file));
    console.log(`removed docs/reference/${file}`);
  }
}
process.exit(failed ? 1 : 0);

// Packs the package as it is published (scripts/pack-publish.mjs), checks the tarball and its
// package.json, installs the tarball in an empty folder outside the repo, and imports the entries.
//   node scripts/pack-check.mjs [<work folder (empty or missing)>]
// Without an argument it uses a new temporary folder.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import {
  checkAppLoadsTracingLater,
  checkPackageLicense,
  checkPublishedManifest,
  checkTarballBinaries,
  checkTarballImports,
  checkTarballTests,
} from "./pack-policy.mjs";
import { packForPublish } from "./pack-publish.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.argv[2]
  ? resolve(process.argv[2])
  : mkdtempSync(resolve(tmpdir(), "path2draw-pack-"));
if (existsSync(work) && readdirSync(work).length > 0) {
  console.error(`The work folder is not empty: ${work}`);
  process.exit(2);
}
const packs = resolve(work, "packs");
const consumer = resolve(work, "consumer");
mkdirSync(packs, { recursive: true });
mkdirSync(consumer, { recursive: true });

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8" });
let ok = true;

const tgz = packForPublish(root, packs);
const files = run("tar", ["-tzf", tgz]).split("\n").filter(Boolean);
const allowed = /^package\/(dist\/.+|README\.md|LICENSE|package\.json)$/;
for (const must of [
  "package/README.md",
  "package/LICENSE",
  "package/package.json",
  ...["index", "ui", "room", "agent", "trace", "animate", "schema/drawing/v2"].flatMap((entry) => [
    `package/dist/${entry}.js`,
    `package/dist/${entry}.d.ts`,
  ]),
  "package/dist/ui-whole.js",
]) {
  if (!files.includes(must)) {
    ok = false;
    console.error(`NG ${must} is missing from the tarball`);
  }
}
if (files.includes("package/dist/THIRD-PARTY-LICENSES")) {
  ok = false;
  console.error(
    "NG package/dist/THIRD-PARTY-LICENSES: the build of the library bundled another package (see the file)",
  );
}
const stray = files.filter((p) => !allowed.test(p));
if (stray.length > 0) {
  ok = false;
  console.error(`NG unexpected files: ${stray.join(", ")}`);
}
const maps = files.filter((p) => p.endsWith(".map"));
if (maps.length > 0) {
  ok = false;
  console.error(`NG source maps in the tarball: ${maps.join(", ")}`);
}
console.log(`${files.length} files in the tarball`);
for (const p of files) console.log(`  ${p}`);

const unpacked = resolve(work, "unpacked");
mkdirSync(unpacked);
run("tar", ["-xzf", tgz, "-C", unpacked]);

const home = homedir();
const absolute = /\/Users\/|\/home\/|[A-Z]:\\Users\\/;
const unpackedEntries = files.map((p) => ({ path: p, bytes: readFileSync(resolve(unpacked, p)) }));
for (const problem of [
  ...checkTarballBinaries(unpackedEntries),
  ...checkTarballTests(unpackedEntries),
  ...checkTarballImports(unpackedEntries),
  ...checkAppLoadsTracingLater(unpackedEntries),
]) {
  ok = false;
  console.error(`NG ${problem}`);
}
const SCHEMA_TITLE = "path2draw drawing";
for (const { path: p, bytes } of unpackedEntries) {
  if (!p.startsWith("package/dist/")) continue;
  const isSchema = p === "package/dist/schema/drawing/v2.js";
  if (bytes.toString("utf8").includes(SCHEMA_TITLE) !== isSchema) {
    ok = false;
    console.error(`NG ${p} ${isSchema ? "has no" : "has the"} JSON Schema of a drawing`);
  }
}
const packedPkg = JSON.parse(readFileSync(resolve(unpacked, "package/package.json"), "utf8"));
for (const problem of [
  ...checkPackageLicense(packedPkg.license),
  ...checkPublishedManifest(packedPkg),
]) {
  ok = false;
  console.error(`NG ${problem}`);
}
console.log(`package.json in the tarball: ${Object.keys(packedPkg).join(", ")}`);
for (const { path: p, bytes } of unpackedEntries) {
  const text = bytes.toString("utf8");
  if (text.includes(home) || absolute.test(text)) {
    ok = false;
    console.error(`NG ${p} has an absolute path: ${(absolute.exec(text) ?? [home])[0]}`);
  }
}
console.log(
  "no binary, no test, no disallowed license, no source map, and no absolute path in the tarball",
);

writeFileSync(
  resolve(consumer, "package.json"),
  `${JSON.stringify({ name: "consumer", private: true, type: "module" }, null, 2)}\n`,
);
run("npm", ["install", "--no-audit", "--no-fund", tgz], consumer);
writeFileSync(
  resolve(consumer, "main.mjs"),
  `import * as main from "path2draw";
import * as ui from "path2draw/ui";
import * as room from "path2draw/room";
import * as agent from "path2draw/agent";
import * as trace from "path2draw/trace";
import * as animate from "path2draw/animate";
import { drawingSchema } from "path2draw/schema/drawing/v2";

if (drawingSchema.properties.schema.const !== 2) {
  console.error("path2draw/schema/drawing/v2 is not the schema of a drawing with schema: 2");
  process.exit(1);
}
for (const [name, mod] of Object.entries({ main, ui, room, agent, trace, animate })) {
  const count = Object.keys(mod).length;
  console.log(name + ":", count, "exports");
  if (count === 0) process.exit(1);
}
for (const [mod, name] of [
  [main, "draw"],
  [main, "penTool"],
  [main, "lineTool"],
  [main, "shapeTool"],
  [main, "eraserTool"],
  [main, "moveTool"],
  [main, "editTool"],
]) {
  if (typeof mod[name] !== "function") {
    console.error("missing export: " + name);
    process.exit(1);
  }
}
for (const gone of ["parts", "scene"]) {
  let resolves = true;
  try {
    import.meta.resolve("path2draw/" + gone);
  } catch {
    resolves = false;
  }
  if (resolves) {
    console.error("path2draw/" + gone + " resolves; the code of the package has six entries, the main one, /ui, /room, /agent, /trace and /animate");
    process.exit(1);
  }
}
console.log("six entries: path2draw, path2draw/ui, path2draw/room, path2draw/agent, path2draw/trace and path2draw/animate");
if (Object.keys(room).join() !== "createRoom") {
  console.error("the exports of path2draw/room are not createRoom: " + Object.keys(room).join(", "));
  process.exit(1);
}
if (Object.keys(agent).join() !== "registerDrawingTools") {
  console.error("the exports of path2draw/agent are not registerDrawingTools: " + Object.keys(agent).join(", "));
  process.exit(1);
}
if (Object.keys(trace).join() !== "traceImage") {
  console.error("the exports of path2draw/trace are not traceImage: " + Object.keys(trace).join(", "));
  process.exit(1);
}
if (Object.keys(animate).sort().join() !== "animate,toAnimatedSVG") {
  console.error("the exports of path2draw/animate are not animate and toAnimatedSVG: " + Object.keys(animate).join(", "));
  process.exit(1);
}

const uiNames = Object.keys(ui).sort();
if (uiNames.join() !== "mountDrawingApp,openDrawingAppDialog") {
  console.error("the exports of path2draw/ui are not mountDrawingApp and openDrawingAppDialog: " + uiNames.join(", "));
  process.exit(1);
}
for (const stylesheet of ["path2draw/ui/style.css", "path2draw/style.css"]) {
  let resolves = true;
  try {
    import.meta.resolve(stylesheet);
  } catch {
    resolves = false;
  }
  if (resolves) {
    console.error(stylesheet + " resolves; the CSS of the app comes with its script");
    process.exit(1);
  }
}
console.log("ui: mountDrawingApp, openDrawingAppDialog, and no stylesheet to import");
`,
);
console.log(run("node", ["main.mjs"], consumer));

// Rollup stops with an error on more than one file when it makes one file. The repository does not
// have it, so Vite builds with the conditions of Rollup and of a browser, and the files are counted.
const appFile = resolve(consumer, "app.mjs");
writeFileSync(
  appFile,
  `import { mountDrawingApp, openDrawingAppDialog } from "path2draw/ui";
mountDrawingApp(document.body, { trace: false });
openDrawingAppDialog();
`,
);
async function scriptsOfAnApp(conditions) {
  const { output } = await build({
    root: consumer,
    configFile: false,
    logLevel: "silent",
    resolve: { conditions },
    build: { write: false, rolldownOptions: { input: appFile } },
  });
  return output.filter((file) => file.type === "chunk");
}
const TRACING = "traceImage: colors";
const whole = await scriptsOfAnApp(["module"]);
if (whole.length !== 1 || !whole[0].code.includes(TRACING)) {
  ok = false;
  console.error(
    `NG Rollup cannot build an app of path2draw/ui into one file without a setting: ${whole.map((file) => file.fileName).join(", ")}`,
  );
}
const split = await scriptsOfAnApp(["module", "browser"]);
if (split.find((file) => file.isEntry).code.includes(TRACING)) {
  ok = false;
  console.error("NG an app of path2draw/ui built for a browser loads the tracing at the start");
}
console.log(
  `path2draw/ui: ${whole.length} file with the conditions of Rollup, ${split.length} with those of a browser`,
);

const byUrl = resolve(work, "consumer-url");
mkdirSync(byUrl, { recursive: true });
writeFileSync(
  resolve(byUrl, "package.json"),
  `${JSON.stringify({ name: "consumer-url", private: true, type: "module" }, null, 2)}\n`,
);
run("npm", ["install", "--no-audit", "--no-fund", pathToFileURL(tgz).href], byUrl);
writeFileSync(
  resolve(byUrl, "main.ts"),
  `import { draw, eraserTool, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600, tool: penTool() });
document.querySelector("#eraser")!.addEventListener("click", () => {
  drawing.tool = eraserTool({ radius: 8 });
});
drawing.onChange(() => console.log(drawing.canUndo, drawing.shapes.length));
`,
);
const readme = readFileSync(resolve(root, "README.md"), "utf8");
const firstUiExample = /```ts\n([\s\S]*?)```/.exec(readme)?.[1];
if (!firstUiExample?.includes('from "path2draw/ui"')) {
  ok = false;
  console.error("NG README.md has no ts example of path2draw/ui");
}
writeFileSync(
  resolve(byUrl, "app.ts"),
  `${firstUiExample}
import type { AppTool, DrawingAppOptions, ExportedFile } from "path2draw/ui";
const options: DrawingAppOptions = {
  tools: ["pen", { id: "eraser", label: "Rubber" }],
  colors: false,
  export: ["png"],
  trace: false,
  onExport: (file: ExportedFile) => console.log(file.format, file.fileName, file.blob.size),
};
const tool: AppTool | undefined = undefined;
const app = mountDrawingApp(document.body, options);
console.log(tool, app.drawing.toJSON());
`,
);
writeFileSync(
  resolve(byUrl, "room.ts"),
  `import { draw } from "path2draw";
import { createRoom, type RoomMessage } from "path2draw/room";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
const socket = new WebSocket("wss://example.com/room");
const room = createRoom(drawing, { id: crypto.randomUUID(), send: (m: RoomMessage) => socket.send(JSON.stringify(m)) });
socket.onmessage = (event) => room.receive(JSON.parse(String(event.data)) as RoomMessage);
socket.onopen = () => room.join();
`,
);
writeFileSync(
  resolve(byUrl, "agent.ts"),
  `import { draw } from "path2draw";
import { type DrawingToolsSurface, registerDrawingTools } from "path2draw/agent";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
const tools = registerDrawingTools(drawing);
const surface: DrawingToolsSurface | null = await tools.registered;
console.log(surface, tools.list().map((tool) => tool.name), await tools.call("path2draw_read_drawing"));
tools.dispose();
`,
);
writeFileSync(
  resolve(byUrl, "trace.ts"),
  `import { draw } from "path2draw";
import { type TraceImageOptions, traceImage } from "path2draw/trace";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
const options: TraceImageOptions = { detail: 0.7, signal: AbortSignal.timeout(5000) };
const ids = drawing.update(await traceImage(document.querySelector("img")!, options));
drawing.select(ids);
`,
);
writeFileSync(
  resolve(byUrl, "animate.ts"),
  `import { draw, type ShapeMotion } from "path2draw";
import { animate, type DrawingPlayer, toAnimatedSVG } from "path2draw/animate";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
const motion: ShapeMotion = { type: "rotate", turns: 1, duration: 4, repeat: "loop" };
drawing.update([{ d: "M0 0H40V40H0Z", style: { fillStyle: "#f00" }, motion }]);
const player: DrawingPlayer = animate(drawing);
player.play({ loop: true });
console.log(player.playing, player.duration, toAnimatedSVG(drawing));
`,
);
writeFileSync(
  resolve(byUrl, "tsconfig.json"),
  `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2023",
        lib: ["ES2023", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      include: ["main.ts", "app.ts", "room.ts", "agent.ts", "trace.ts", "animate.ts"],
    },
    null,
    2,
  )}\n`,
);
const tsc = resolve(
  dirname(fileURLToPath(import.meta.resolve("typescript/package.json"))),
  "bin/tsc",
);
run(process.execPath, [tsc, "-p", resolve(byUrl, "tsconfig.json")], root);
console.log(
  "a quick start, the example of the README and the types of path2draw/ui, path2draw/room, path2draw/agent, path2draw/trace and path2draw/animate type-check against the installed tarball",
);

const forServer = resolve(work, "consumer-server");
mkdirSync(forServer, { recursive: true });
writeFileSync(
  resolve(forServer, "package.json"),
  `${JSON.stringify({ name: "consumer-server", private: true, type: "module" }, null, 2)}\n`,
);
run("npm", ["install", "--no-audit", "--no-fund", tgz], forServer);
const linkValidatorOfPackageTests = (folder) =>
  symlinkSync(resolve(root, "node_modules/ajv"), resolve(folder, "node_modules/ajv"), "dir");
linkValidatorOfPackageTests(forServer);
const guide = readFileSync(resolve(root, "docs/format.md"), "utf8");
const check = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)]
  .map((block) => block[1])
  .find((code) => code.includes("function isDrawing"));
if (!check) throw new Error("docs/format.md has no ts block with isDrawing");
writeFileSync(resolve(forServer, "check.ts"), check);
for (const [module, moduleResolution] of [
  ["NodeNext", "NodeNext"],
  ["ESNext", "Bundler"],
]) {
  writeFileSync(
    resolve(forServer, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2023",
          lib: ["ES2023"],
          module,
          moduleResolution,
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          types: [],
        },
        include: ["check.ts"],
      },
      null,
      2,
    )}\n`,
  );
  run(process.execPath, [tsc, "-p", resolve(forServer, "tsconfig.json")], forServer);
}
writeFileSync(
  resolve(forServer, "run.mjs"),
  `import { readdirSync, readFileSync } from "node:fs";
import { isDrawing } from "./check.ts";

if (typeof document !== "undefined") throw new Error("there is a DOM");
const fixtures = process.argv[2];
const saved = readdirSync(fixtures)
  .filter((file) => file.endsWith(".json"))
  .map((file) => [file, JSON.parse(readFileSync(fixtures + "/" + file, "utf8"))])
  .filter(([, data]) => data?.schema === 2);
if (saved.length === 0) throw new Error("no saved drawing with schema: 2");
for (const [file, data] of saved) {
  if (!isDrawing(JSON.stringify(data))) throw new Error("refused: " + file);
}

const motion = { type: "blink", duration: 1 };
const shape = { type: "path", id: "a", z: "a1", d: "M0 0L1 1", style: {}, groups: ["g"] };
const drawing = (key, groupMotions) =>
  JSON.stringify({ schema: 2, infinite: true, shapes: { [key]: { ...shape, groupMotions } } });
if (!isDrawing(drawing("a", { g: motion }))) throw new Error("refused a drawing that is right");
if (isDrawing(drawing("b", { g: motion }))) throw new Error("passed: the key is not the id");
if (isDrawing(drawing("a", { other: motion }))) throw new Error("passed: a motion of no group");
console.log("the check of docs/format.md:", saved.length, "saved drawings passed, two rules hold");
`,
);
console.log(run("node", ["run.mjs", resolve(root, "testing/fixtures")], forServer));

const selfFile = resolve(root, ".pack-check-self.mjs");
writeFileSync(
  selfFile,
  `const main = await import("path2draw");
const ui = await import("path2draw/ui");
const room = await import("path2draw/room");
const agent = await import("path2draw/agent");
const trace = await import("path2draw/trace");
const animate = await import("path2draw/animate");
for (const [name, mod] of Object.entries({ main, ui, room, agent, trace, animate })) {
  const count = Object.keys(mod).length;
  console.log("self " + name + ":", count, "exports");
  if (count === 0) process.exit(1);
}
`,
);
try {
  console.log(run("node", [selfFile], root));
} finally {
  unlinkSync(selfFile);
}
if (!ok) process.exit(1);
console.log("OK");

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { markdownTable, updateGenerated } from "./generated.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../packages/path2draw");
const dist = resolve(root, "dist/index.js");
const distUi = resolve(root, "dist/ui.js");
const distRoom = resolve(root, "dist/room.js");
const distAgent = resolve(root, "dist/agent.js");
const distTrace = resolve(root, "dist/trace.js");
const distAnimate = resolve(root, "dist/animate.js");

const writeDocs = process.argv.includes("--docs");
const checkDocs = process.argv.includes("--docs-check");

const GZIP_BYTES_LINES = {
  path2draw: { warning: 130_000, error: 200_000 },
  "path2draw/ui": { warning: 270_000, error: 320_000 },
  "path2draw/agent": { warning: 140_000, error: 200_000 },
  "path2draw/trace": { warning: 215_000, error: 320_000 },
  "path2draw/animate": { warning: 175_000, error: 200_000 },
};

const MOVING_TOOLS_WARNING = 155_000;

const EDIT_TOOL = { text: "editTool", of: "editTool" };
const TEXT_FIELD = { text: "compositionstart", of: "the text field of textTool and editTool" };
const IMAGE_SHAPE = { text: "createImageBitmap", of: "imageShape" };
const APP_CSS = { text: "@layer path2draw-ui{", of: "the CSS of path2draw/ui" };
const APP_CODE = { text: "data-p2d-layout", of: "the code of path2draw/ui" };
const DIALOG = { text: "p2d-dialog", of: "openDrawingAppDialog" };
const NOT_THE_APP = [APP_CSS, APP_CODE, DIALOG];
const ROOM = { text: "createRoom:", of: "path2draw/room" };
const ZOOM_GESTURES = { text: "gesturestart", of: "zoomGestures" };
const AGENT = { text: "path2draw_read_drawing", of: "path2draw/agent" };
const TRACE = { text: "traceImage: colors", of: "path2draw/trace" };
const ANIMATE = { text: "play: loop:", of: "path2draw/animate" };
const CONVERT_PANEL = {
  text: "p2d-button p2d-convert-button",
  of: "the panel of Convert to shapes",
};

const MAIN = "path2draw";
const UI = "path2draw/ui";
const AGENT_ENTRY = "path2draw/agent";
const TRACE_ENTRY = "path2draw/trace";
const ANIMATE_ENTRY = "path2draw/animate";

const CASES = [
  {
    name: "quick start (draw, penTool, eraserTool)",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
`,
    mustNotContain: [
      EDIT_TOOL,
      TEXT_FIELD,
      IMAGE_SHAPE,
      ZOOM_GESTURES,
      ...NOT_THE_APP,
      ROOM,
      AGENT,
      TRACE,
      ANIMATE,
    ],
  },
  {
    name: "all tools (penTool, lineTool, polylineTool, shapeTool, eraserTool, moveTool, editTool)",
    entry: MAIN,
    warning: MOVING_TOOLS_WARNING,
    code: `
import {
  draw,
  editTool,
  eraserTool,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
} from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = lineTool();
drawing.tool = polylineTool();
drawing.tool = shapeTool();
drawing.tool = shapeTool({ shape: "ellipse" });
drawing.tool = eraserTool();
drawing.tool = eraserTool({ part: true });
drawing.tool = moveTool();
drawing.tool = editTool();
`,
    mustContain: [EDIT_TOOL],
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "four tools, without editTool (penTool, eraserTool, moveTool, shapeTool)",
    entry: MAIN,
    warning: MOVING_TOOLS_WARNING,
    code: `
import { draw, eraserTool, moveTool, penTool, shapeTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = moveTool();
drawing.tool = shapeTool();
`,
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "four tools, with every shape of shapeTool (penTool, eraserTool, moveTool, shapeTool)",
    entry: MAIN,
    warning: MOVING_TOOLS_WARNING,
    code: `
import { draw, shapeTool, eraserTool, moveTool, penTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = moveTool();
drawing.tool = shapeTool();
drawing.tool = shapeTool({ shape: "ellipse" });
drawing.tool = shapeTool({ shape: "roundRect" });
`,
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "five tools (penTool, eraserTool, moveTool, shapeTool, editTool)",
    entry: MAIN,
    warning: MOVING_TOOLS_WARNING,
    code: `
import { draw, editTool, eraserTool, moveTool, penTool, shapeTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = moveTool();
drawing.tool = shapeTool();
drawing.tool = editTool();
`,
    mustContain: [EDIT_TOOL],
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and eraserTool({ part: true })",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = eraserTool({ part: true });
`,
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and lineTool",
    entry: MAIN,
    code: `
import { draw, eraserTool, lineTool, penTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = lineTool();
`,
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and polylineTool",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool, polylineTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = polylineTool();
`,
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and textTool",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool, textTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.tool = textTool();
`,
    mustContain: [TEXT_FIELD],
    mustNotContain: [EDIT_TOOL, ...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and imageShape",
    entry: MAIN,
    code: `
import { draw, eraserTool, imageShape, penTool } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
document.querySelector("input").addEventListener("change", async (event) => {
  drawing.update([await imageShape(event.target.files[0], drawing)]);
});
`,
    mustContain: [IMAGE_SHAPE],
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "path2draw/ui (mountDrawingApp: every tool, every part, and the CSS)",
    entry: UI,
    code: `
import { mountDrawingApp } from ${JSON.stringify(distUi)};
mountDrawingApp(document.body, { storageKey: "drawing" });
`,
    mustContain: [EDIT_TOOL, APP_CSS, APP_CODE, ZOOM_GESTURES],
    mustNotContain: [DIALOG, ROOM, AGENT, CONVERT_PANEL, TRACE, ANIMATE],
    mustContainLater: [CONVERT_PANEL, TRACE],
  },
  {
    name: "path2draw/ui with animate (mountDrawingApp and path2draw/animate)",
    entry: UI,
    code: `
import { animate } from ${JSON.stringify(distAnimate)};
import { mountDrawingApp } from ${JSON.stringify(distUi)};
mountDrawingApp(document.body, { storageKey: "drawing", animate });
`,
    mustContain: [EDIT_TOOL, APP_CSS, APP_CODE, ZOOM_GESTURES, ANIMATE],
    mustNotContain: [DIALOG, ROOM, AGENT, CONVERT_PANEL, TRACE],
    mustContainLater: [CONVERT_PANEL, TRACE],
  },
  {
    name: "path2draw/ui openDrawingAppDialog (the whole app in a dialog, and the CSS of both)",
    entry: UI,
    code: `
import { openDrawingAppDialog } from ${JSON.stringify(distUi)};
document.querySelector("button").onclick = () => openDrawingAppDialog({ size: "small" });
`,
    mustContain: [EDIT_TOOL, ...NOT_THE_APP],
    mustNotContain: [ROOM, AGENT, CONVERT_PANEL, TRACE, ANIMATE],
    mustContainLater: [CONVERT_PANEL, TRACE],
  },
  {
    name: "quick start and zoomGestures",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool, zoomGestures } from ${JSON.stringify(dist)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
  zoom: zoomGestures(),
});
drawing.tool = eraserTool();
`,
    mustContain: [ZOOM_GESTURES],
    mustNotContain: [...NOT_THE_APP, ROOM, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and createRoom (path2draw/room)",
    entry: MAIN,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
import { createRoom } from ${JSON.stringify(distRoom)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
const channel = new BroadcastChannel("drawing");
const room = createRoom(drawing, { id: crypto.randomUUID(), send: (m) => channel.postMessage(m) });
channel.onmessage = (event) => room.receive(event.data);
room.join();
`,
    mustContain: [ROOM],
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ZOOM_GESTURES, ...NOT_THE_APP, AGENT, TRACE, ANIMATE],
  },
  {
    name: "quick start and registerDrawingTools (path2draw/agent)",
    entry: AGENT_ENTRY,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
import { registerDrawingTools } from ${JSON.stringify(distAgent)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
registerDrawingTools(drawing);
`,
    mustContain: [AGENT],
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ZOOM_GESTURES, ...NOT_THE_APP, ROOM, TRACE, ANIMATE],
  },
  {
    name: "quick start and traceImage (path2draw/trace)",
    entry: TRACE_ENTRY,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
import { traceImage } from ${JSON.stringify(distTrace)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
drawing.select(drawing.update(await traceImage(document.querySelector("img"))));
`,
    mustContain: [TRACE],
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ZOOM_GESTURES, ...NOT_THE_APP, ROOM, AGENT, ANIMATE],
  },
  {
    name: "quick start, animate and toAnimatedSVG (path2draw/animate)",
    entry: ANIMATE_ENTRY,
    code: `
import { draw, eraserTool, penTool } from ${JSON.stringify(dist)};
import { animate, toAnimatedSVG } from ${JSON.stringify(distAnimate)};
const drawing = draw(document.querySelector("canvas"), {
  width: 800,
  height: 600,
  tool: penTool(),
});
drawing.tool = eraserTool();
animate(drawing).play({ loop: true });
document.querySelector("img").src = "data:image/svg+xml," + encodeURIComponent(toAnimatedSVG(drawing));
`,
    mustContain: [ANIMATE],
    mustNotContain: [EDIT_TOOL, TEXT_FIELD, ZOOM_GESTURES, ...NOT_THE_APP, ROOM, AGENT, TRACE],
  },
];

for (const file of [dist, distUi, distRoom, distAgent, distTrace, distAnimate]) {
  if (!existsSync(file)) {
    console.error(
      `${file} is missing. Run \`bun run build\` first (\`bun run size\` does it for you).`,
    );
    process.exit(2);
  }
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;

async function measure(code) {
  const entry = "\0size-check-entry";
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "size-check-entry",
        resolveId: (id) => (id === entry ? id : null),
        load: (id) => (id === entry ? code : null),
      },
    ],
    build: {
      write: false,
      minify: true,
      reportCompressedSize: false,
      rollupOptions: { input: entry },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
  const chunks = new Map(outputs.filter((o) => o.type === "chunk").map((o) => [o.fileName, o]));
  const loadedFirst = new Set();
  const loadWithItsImports = (fileName) => {
    if (loadedFirst.has(fileName) || !chunks.has(fileName)) return;
    loadedFirst.add(fileName);
    for (const imported of chunks.get(fileName).imports) loadWithItsImports(imported);
  };
  for (const { fileName, isEntry } of chunks.values()) if (isEntry) loadWithItsImports(fileName);
  const css = outputs.filter((o) => o.fileName.endsWith(".css")).map((o) => String(o.source));
  const codeOf = (isFirst) =>
    [...chunks.values()].filter((o) => loadedFirst.has(o.fileName) === isFirst).map((o) => o.code);
  return { ...sizeOfFiles([...codeOf(true), ...css]), later: sizeOfFiles(codeOf(false)) };
}

function sizeOfFiles(files) {
  const min = files.map((text) => Buffer.from(text));
  return {
    minified: min.reduce((sum, b) => sum + b.length, 0),
    gzip: min.reduce((sum, b) => sum + gzipSync(b, { level: 9 }).length, 0),
    text: files.join("\n"),
  };
}

const annotate = (level, text) => {
  if (process.env.GITHUB_ACTIONS === "true") console.log(`::${level} title=Bundle size::${text}`);
};

let failed = false;
const warnings = [];
const sizes = new Map();
for (const c of CASES) {
  const size = await measure(c.code);
  sizes.set(c.name, size);
  const line = { ...GZIP_BYTES_LINES[c.entry], ...(c.warning && { warning: c.warning }) };
  const level = size.gzip > line.error ? "NG" : size.gzip > line.warning ? "WARN" : "ok";
  console.log(c.name);
  console.log(
    `  ${level.padEnd(4)} gzip     ${kb(size.gzip).padStart(8)} = ${String(size.gzip).padStart(6)} bytes  (${c.entry}: warning over ${kb(line.warning)}, error over ${kb(line.error)})`,
  );
  console.log(
    `       minified ${kb(size.minified).padStart(8)} = ${String(size.minified).padStart(6)} bytes`,
  );
  if (size.later.minified > 0) {
    console.log(
      `       and later, with import(): gzip ${kb(size.later.gzip)} = ${size.later.gzip} bytes, minified ${kb(size.later.minified)} = ${size.later.minified} bytes`,
    );
  }
  const text = `${c.name}: ${kb(size.gzip)} of gzip, over the ${level === "NG" ? "error" : "warning"} line of ${c.entry} (${kb(level === "NG" ? line.error : line.warning)})`;
  if (level === "NG") {
    failed = true;
    annotate("error", text);
  } else if (level === "WARN") {
    warnings.push(text);
    annotate("warning", text);
  }
  for (const [files, wanted, marks] of [
    [size, true, c.mustContain ?? []],
    [size, false, c.mustNotContain ?? []],
    [size.later, true, c.mustContainLater ?? []],
  ]) {
    for (const mark of marks) {
      const ok = files.text.includes(mark.text) === wanted;
      if (!ok) failed = true;
      console.log(
        `  ${ok ? "ok" : "NG"}   ${files === size ? "" : "later "}${wanted ? "has" : "has no"} ${JSON.stringify(mark.text)} (the mark of ${mark.of})`,
      );
    }
  }
}

const roundedForDocs = (bytes) =>
  bytes >= 10_000 ? `${Math.round(bytes / 1000)} kB` : `${(bytes / 1000).toFixed(1)} kB`;
const sizeOf = (start) => {
  const found = CASES.find((c) => c.name.startsWith(start));
  if (found === undefined) throw new Error(`No case starts with "${start}"`);
  return sizes.get(found.name);
};
const added = (start, base) => roundedForDocs(sizeOf(start).gzip - sizeOf(base).gzip);

const DOCS = {
  "docs/reference/README.md": {
    "size-pages": markdownTable([
      ["Page", "Minified", "Gzip"],
      ...[
        ["`draw`, `penTool`, `eraserTool`", "quick start"],
        ["All seven tools", "all tools"],
        ["`mountDrawingApp` of `path2draw/ui`, with its CSS", "path2draw/ui (mount"],
        ["`openDrawingAppDialog` of `path2draw/ui`, with its CSS", "path2draw/ui open"],
      ].map(([page, start]) => [
        page,
        roundedForDocs(sizeOf(start).minified),
        roundedForDocs(sizeOf(start).gzip),
      ]),
      [
        "**Convert to shapes** of the app, loaded when it is pressed",
        roundedForDocs(sizeOf("path2draw/ui (mount").later.minified),
        `+${roundedForDocs(sizeOf("path2draw/ui (mount").later.gzip)}`,
      ],
    ]),
    "size-tools": markdownTable([
      ["Tool", "Added to", "Gzip"],
      [
        "`lineTool`",
        "the pen and the eraser",
        `+${added("quick start and lineTool", "quick start")}`,
      ],
      [
        "`polylineTool`",
        "the pen and the eraser",
        `+${added("quick start and polylineTool", "quick start")}`,
      ],
      [
        "`textTool`",
        "the pen and the eraser",
        `+${added("quick start and textTool", "quick start")}`,
      ],
      [
        "`imageShape`",
        "the pen and the eraser",
        `+${added("quick start and imageShape", "quick start")}`,
      ],
      [
        "`zoomGestures`",
        "the pen and the eraser",
        `+${added("quick start and zoomGestures", "quick start")}`,
      ],
      [
        "`createRoom` of `path2draw/room`",
        "the pen and the eraser",
        `+${added("quick start and createRoom", "quick start")}`,
      ],
      [
        "`registerDrawingTools` of `path2draw/agent`",
        "the pen and the eraser",
        `+${added("quick start and registerDrawingTools", "quick start")}`,
      ],
      [
        "`traceImage` of `path2draw/trace`",
        "the pen and the eraser",
        `+${added("quick start and traceImage", "quick start")}`,
      ],
      [
        "`animate` and `toAnimatedSVG` of `path2draw/animate`",
        "the pen and the eraser",
        `+${added("quick start, animate", "quick start")}`,
      ],
      [
        "`editTool`",
        "the pen, the eraser, `moveTool` and `shapeTool`",
        `+${added("five tools", "four tools, without")}`,
      ],
    ]),
    "size-app-added": added("path2draw/ui (mount", "all tools"),
  },
  "docs/comparison.md": {
    "size-all-tools": roundedForDocs(sizeOf("all tools").gzip),
    "size-quick-start": roundedForDocs(sizeOf("quick start").gzip),
  },
};

if (writeDocs || checkDocs) {
  const problems = updateGenerated({
    parts: new Map(Object.entries(DOCS).map(([file, parts]) => [resolve(root, file), parts])),
    prefix: "size-",
    check: checkDocs,
    root,
    command: "bun run docs",
  });
  for (const problem of problems) console.error(`NG ${problem}`);
  if (problems.length > 0) failed = true;
}

if (warnings.length > 0) {
  console.log(
    `\n${warnings.length} page(s) over the warning line (CI passes). Make them smaller when there is time:\n${warnings.map((w) => `  ${w}`).join("\n")}`,
  );
}
if (failed) {
  console.error(
    "\nA page is over the error line, has code it does not use (a tool, or the app of path2draw/ui on a page without it), or the sizes in the docs are out of date (run `bun run docs`).",
  );
  process.exit(1);
}

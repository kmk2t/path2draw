// Times two checkouts of path2draw (both built) with many shapes, taking turns: first the calculations
// of src/core alone in Node, then what a user does, in a browser:
//   node scripts/bench-core.mjs --before <a checkout of main> [--shapes 1000,3000] [--rounds 3]
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus, loadavg } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium, webkit } from "playwright";

const { values: args } = parseArgs({
  options: {
    before: { type: "string" },
    after: { type: "string", default: resolve(import.meta.dirname, "../..") },
    "core-shapes": { type: "string", default: "1000,10000,50000" },
    shapes: { type: "string", default: "1000,3000" },
    rounds: { type: "string", default: "3" },
    browser: { type: "string", default: "chromium" },
  },
});
if (!args.before) throw new Error("--before: the checkout to compare with");
const packageOf = (checkout) => resolve(checkout, "packages/path2draw");
const folders = { before: packageOf(args.before), after: packageOf(args.after) };
const versions = Object.keys(folders);
const list = (text) => text.split(",").filter(Boolean).map(Number);

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const differences = new Set();

async function compare(title, rounds, run) {
  const samples = { before: {}, after: {} };
  for (let round = 0; round < rounds; round++) {
    const results = {};
    for (const version of round % 2 ? versions.toReversed() : versions) {
      const measured = await run(version);
      results[version] = measured.results;
      for (const [name, ms] of Object.entries(measured.times)) {
        samples[version][name] ??= [];
        samples[version][name].push(ms);
      }
    }
    for (const [name, result] of Object.entries(results.before)) {
      if (results.after[name] !== result) differences.add(`${title}: ${name}`);
    }
  }
  console.log(`\n| ${title}, ms | before | after | faster | range before | range after |`);
  console.log("| --- | --: | --: | --: | --: | --: |");
  for (const name of Object.keys(samples.before)) {
    const [before, after] = versions.map((version) => median(samples[version][name]));
    const ranges = versions.map((version) => {
      const values = samples[version][name];
      return `${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)}`;
    });
    console.log(
      `| ${name} | ${before.toFixed(1)} | ${after.toFixed(1)} | ${(before / after).toFixed(2)}× | ${ranges.join(" | ")} |`,
    );
  }
}

function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function shapesOf(count, random) {
  const n = (value) => value.toFixed(2);
  const penLine = () => {
    let [x, y, turn] = [random() * 1500, random() * 1100, random() * 6];
    let d = `M${n(x)} ${n(y)}`;
    for (let i = 0; i < 20; i++) {
      turn += random() - 0.5;
      const [dx, dy] = [Math.cos(turn) * 8, Math.sin(turn) * 8];
      d += `c${n(dx / 3)} ${n(dy / 3)} ${n(dx / 1.5)} ${n(dy / 1.4)} ${n(dx)} ${n(dy)}`;
      x += dx;
      y += dy;
    }
    return d;
  };
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    d: penLine(),
    style: { strokeStyle: "#000", lineWidth: 3, lineCap: "round", lineJoin: "round" },
  }));
}

async function coreOf(version) {
  const files = ["core/bezier.ts", "core/drawn-bounds.ts", "core/parse.ts", "pointer/shape-d.ts"];
  const modules = files.map((file) => import(resolve(folders[version], "src", file)));
  return Object.assign({}, ...(await Promise.all(modules)));
}

function measureCore(core, count) {
  const times = {};
  const results = {};
  const time = (name, run) => {
    const start = performance.now();
    const result = run();
    times[name] = performance.now() - start;
    results[name] = JSON.stringify(result);
  };
  const shapes = shapesOf(count, randomFrom(7)).map((shape) => ({
    type: "path",
    z: "a",
    ...shape,
  }));
  const moved = shapes.map((shape) => ({ ...shape, transform: [1.2, 0.3, -0.3, 1.2, 5, 9] }));
  time("Check the path data", () => shapes.filter(({ d }) => core.parsePathData(d).error).length);
  time("Box of each shape", () => shapes.map((shape) => core.drawnBounds(shape)));
  time("Transform, write the path data, box", () =>
    moved.map((shape) => core.shapeGeometry(shape)),
  );
  const random = randomFrom(9);
  const lines = Array.from({ length: 200 }, () => {
    let [x, y, turn] = [500, 500, 0];
    return Array.from({ length: 100 }, () => {
      turn += (random() - 0.5) / 2;
      x += Math.cos(turn) * 4;
      y += Math.sin(turn) * 4;
      return [x, y];
    }).flat();
  });
  time("Fit curves to 200 pen lines of 100 points", () =>
    lines.map((points) => core.fittedPathData(points, 0.75)),
  );
  return { times, results };
}

const server = createServer((request, response) => {
  const [, version, file] = /^\/(before|after)\/([\w.-]+)$/.exec(request.url) ?? [];
  // performance.now() in steps of 5 µs
  response.setHeader("cross-origin-opener-policy", "same-origin");
  response.setHeader("cross-origin-embedder-policy", "require-corp");
  response.setHeader("content-type", version ? "text/javascript" : "text/html");
  response.end(
    version
      ? readFileSync(resolve(folders[version], "dist", file))
      : "<!doctype html><meta charset=utf-8>",
  );
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/`;

async function measure([version, shapes]) {
  const lib = await import(`/${version}/index.js`);
  const times = {};
  const results = {};
  let waiting = new Map();
  let ids = 0;
  window.requestAnimationFrame = (draw) => {
    waiting.set(++ids, draw);
    return ids;
  };
  window.cancelAnimationFrame = (id) => void waiting.delete(id);
  const frame = () => {
    const now = waiting;
    waiting = new Map();
    for (const draw of now.values()) draw(performance.now());
  };
  const time = (name, run) => {
    const start = performance.now();
    const result = run();
    times[name] = performance.now() - start;
    if (result !== undefined) results[name] = JSON.stringify(result);
  };
  const boardOf = (tool, data) => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:0;top:0;width:1600px;height:1200px";
    document.body.append(canvas);
    const drawing = lib.draw(canvas, { width: 1600, height: 1200, tool, data });
    const pointer = (type, x, y) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: y,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          buttons: type === "pointerup" ? 0 : 1,
          bubbles: true,
          cancelable: true,
        }),
      );
    const drag = (points) => {
      pointer("pointerdown", ...points[0]);
      for (const point of points.slice(1)) {
        pointer("pointermove", ...point);
        frame();
      }
      pointer("pointerup", ...points.at(-1));
      frame();
    };
    const done = () => {
      drawing.destroy();
      canvas.remove();
    };
    return { drawing, drag, done };
  };
  const plain = ({ shapes }) => shapes.map(({ d, transform, style }) => [d, transform, style]);
  const press = (x, y) => [
    [x, y],
    [x, y],
  ];

  let saved;
  {
    const { drawing, drag, done } = boardOf(lib.moveTool());
    // The module is compiled here, so that "Load" is only the shapes
    drawing.update([{ id: "first", d: "M0 0L1 1" }]);
    drawing.remove(["first"]);
    time("Load the shapes and draw them", () => {
      drawing.update(shapes);
      frame();
    });
    time("First press on an empty place", () => drag(press(1599, 1199)));
    time("20 more presses", () => {
      for (let i = 0; i < 20; i++) drag(press((i * 337) % 1600, (i * 253) % 1200));
    });
    drawing.select(shapes.map(({ id }) => id));
    time("Box of the selection (all the shapes)", () => drawing.selection.bounds);
    const [, x, y] = /^M(\S+) (\S+?)c/.exec(shapes.at(-1).d).map(Number);
    time("Drag all the shapes, 2 moves", () => {
      drag(Array.from({ length: 3 }, (_, i) => [x + i, y + i / 2]));
      return plain(drawing);
    });
    time("toSVG", () => drawing.toSVG());
    saved = drawing.toJSON();
    done();
  }
  {
    let board;
    time("Open the saved drawing", () => {
      board = boardOf(lib.penTool(), saved);
      frame();
    });
    board.done();
  }
  {
    const { drawing, drag, done } = boardOf(lib.penTool());
    drawing.update(shapes);
    frame();
    time("Pen: a line of 300 points", () => {
      drag(Array.from({ length: 300 }, (_, i) => [50 + i * 5, 600 + Math.sin(i / 9) * 200]));
      return plain(drawing).at(-1);
    });
    done();
  }
  {
    const { drawing, drag, done } = boardOf(lib.eraserTool({ part: true, radius: 8 }));
    drawing.update(shapes);
    frame();
    time("Part eraser, 10 moves", () => {
      drag(Array.from({ length: 10 }, (_, i) => [100 + i * 35, 100 + i * 47]));
      return plain(drawing);
    });
    done();
  }
  return { times, results };
}

const load = () =>
  loadavg()
    .map((value) => value.toFixed(1))
    .join(" ");
const loadBefore = load();
console.log(`Node ${process.version}, ${cpus()[0]?.model}, ${cpus().length} cores`);

const cores = { before: await coreOf("before"), after: await coreOf("after") };
for (const core of Object.values(cores)) measureCore(core, 1000);
for (const count of list(args["core-shapes"])) {
  await compare(`src/core alone, ${count} shapes`, count > 10_000 ? 3 : 5, (version) =>
    measureCore(cores[version], count),
  );
}

const browser = await { chromium, webkit }[args.browser].launch();
console.log(`\n${args.browser} ${browser.version()}`);
for (const count of list(args.shapes)) {
  const shapes = shapesOf(count, randomFrom(7));
  await compare(`${count} shapes`, Number(args.rounds), async (version) => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    await page.goto(url);
    const measured = await page.evaluate(measure, [version, shapes]);
    await page.close();
    return measured;
  });
}
await browser.close();
server.close();
console.log(`\nLoad average: ${loadBefore} before, ${load()} after`);
console.log(
  differences.size
    ? `DIFFERENT RESULTS: ${[...differences].join(", ")}`
    : "The results are the same",
);
if (differences.size) process.exitCode = 1;

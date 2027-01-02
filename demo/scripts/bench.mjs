// Times what a drawing with very many shapes does often: opening it, a frame, what is hit, a drag
// and the eraser. It is for comparing two builds on one machine, and CI does not run it.
//   bun run --filter path2draw build && node demo/scripts/bench.mjs [dist ...] [--shapes=10000] [--only=name] [--own] [--profile [--last]]
// `--own` leaves out what the browser does to fill, stroke and copy pixels: then it times only what
// path2draw does. With several folders of builds their rounds take turns, so that a slow moment of the machine meets
// all of them.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const given = process.argv.slice(2);
const option = (name, without) =>
  given.find((one) => one.startsWith(`--${name}=`))?.split("=")[1] ?? without;
const SHAPES = Number(option("shapes", 10_000));
const ROUNDS = Number(option("rounds", 5));
const ONLY = option("only", "");
const isOwn = given.includes("--own");
const isProfile = given.includes("--profile");
const dists = given.filter((one) => !one.startsWith("--"));
if (!dists.length) dists.push(resolve(import.meta.dirname, "../../packages/path2draw/dist"));

const browser = await chromium.launch();

async function open(dist) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  page.on("pageerror", (error) => console.error(error));
  await page.route("http://bench.test/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<body>" });
    const body = readFileSync(resolve(dist, pathname.slice(1)));
    return route.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto("http://bench.test/");
  await page.evaluate(inPage, { count: SHAPES, isOwn });
  return page;
}

/** Runs in the page: puts the scenarios in `globalThis.scenarios` */
async function inPage({ count, isOwn }) {
  for (const kind of isOwn ? [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D] : []) {
    for (const name of ["fill", "stroke", "drawImage"]) kind.prototype[name] = () => {};
  }
  const { draw, moveTool, eraserTool, shapeAt } = await import("/index.js");
  const WIDTH = 4000;
  const HEIGHT = 3000;
  // The frames come when they are asked for
  const frames = new Map();
  let frameId = 0;
  globalThis.requestAnimationFrame = (call) => {
    frames.set(++frameId, call);
    return frameId;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  const frame = () => {
    const calls = [...frames.values()];
    frames.clear();
    for (const call of calls) call(performance.now());
  };
  let seed = 1;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const by = (most) => ((random() * 2 - 1) * most).toFixed(2);
  const columns = Math.ceil(Math.sqrt((count * 4) / 3));
  const shapes = {};
  for (let i = 0; i < count; i++) {
    const x = ((i % columns) + 0.5) * (WIDTH / columns);
    const y = (Math.floor(i / columns) + 0.5) * (WIDTH / columns);
    let d = `M${x.toFixed(2)} ${y.toFixed(2)}`;
    for (let k = 0; k < 8; k++) d += `c${[9, 9, 9, 9, 12, 12].map(by).join(" ")}`;
    const style = { strokeStyle: "#234", lineWidth: 4, lineCap: "round", lineJoin: "round" };
    const id = `shape-${((i * 7919) % 1e9).toString(36)}-${i}`;
    shapes[id] = { type: "path", id, z: `a${String(i).padStart(6, "0")}V`, d, style };
  }
  const data = JSON.parse(JSON.stringify({ schema: 2, width: WIDTH, height: HEIGHT, shapes }));
  const start = (tool, given = data) => {
    document.body.replaceChildren();
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:900px";
    document.body.append(canvas);
    const drawing = draw(canvas, { data: given, tool, maxPixelRatio: 1 });
    const fire = (type, x, y) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          // A mouse is at whole pixels
          ...{ clientX: Math.round(x * 0.3), clientY: Math.round(y * 0.3) },
          ...{ pointerId: 1, isPrimary: true },
          ...{ pointerType: "mouse", button: 0, bubbles: true, cancelable: true },
        }),
      );
    const painted = () => canvas.getContext("2d").getImageData(0, 0, 1, 1);
    return { drawing, fire, painted, canvas };
  };
  /** For the profile: when what was timed began and ended */
  globalThis.timed = [];
  const time = (work) => {
    const from = performance.now();
    work();
    const to = performance.now();
    globalThis.timed.push([from, to]);
    return to - from;
  };
  /** Something that the profile shows, to know its clock by */
  globalThis.clockOfProfile = function clockOfProfile() {
    const from = performance.now();
    while (performance.now() < from + 5);
    return from;
  };
  /** The times of a move with its frame, and of the painting that the browser puts off */
  const moves = (on, points, each = frame) => {
    const times = { work: [], paint: [] };
    for (const [x, y] of points) {
      times.work.push(
        time(() => {
          on.fire("pointermove", x, y);
          each();
        }),
      );
      times.paint.push(time(on.painted));
    }
    return times;
  };
  const along = (n, from, step) =>
    Array.from({ length: n }, (_, i) => [from[0] + step[0] * (i + 1), from[1] + step[1] * (i + 1)]);
  const at = (i) => [
    ((i % columns) + 0.5) * (WIDTH / columns),
    (Math.floor(i / columns) + 0.5) * (WIDTH / columns),
  ];
  const middle = Math.floor(count / 2 + columns / 2);
  const ids = Object.keys(shapes);
  const ended = ({ drawing }) => drawing.destroy();

  globalThis.scenarios = {
    /** Every shape, opened from JSON that is parsed, and drawn once */
    open() {
      let on;
      const work = time(() => {
        on = start(null);
      });
      const paint = time(on.painted);
      ended(on);
      return { work: [work], paint: [paint] };
    },
    /** Every shape is painted again, as after a zoom */
    repaint() {
      const on = start(null);
      const times = { work: [], paint: [] };
      on.painted();
      for (let i = 0; i < 4; i++) {
        on.canvas.ownerDocument.fonts.dispatchEvent(new Event("loadingdone"));
        times.work.push(time(frame));
        times.paint.push(time(on.painted));
      }
      ended(on);
      return times;
    },
    /** A frame where nothing changed */
    still() {
      const on = start(null);
      on.painted();
      const work = Array.from({ length: 40 }, () => time(() => on.drawing.redraw()));
      ended(on);
      return { work };
    },
    /** A press of the move tool where no shape is: every shape is asked */
    "hit nothing"() {
      const on = start(moveTool());
      on.painted();
      const work = Array.from({ length: 40 }, (_, i) => {
        const took = time(() => on.fire("pointerdown", 3999, 2900 + i));
        on.fire("pointerup", 3999, 2900 + i);
        return took;
      });
      ended(on);
      return { work };
    },
    /** `shapeAt` of the shapes of the drawing */
    shapeAt() {
      const on = start(null);
      const { shapes } = on.drawing;
      shapeAt(shapes, 1, 1);
      const work = Array.from({ length: 40 }, (_, i) => time(() => shapeAt(shapes, 3999, i)));
      ended(on);
      return { work };
    },
    "drag one"() {
      const on = start(moveTool());
      on.painted();
      const from = at(middle);
      on.fire("pointerdown", ...from);
      const first = moves(on, along(3, from, [15, 9]));
      const times = moves(on, along(40, from, [5, 3]));
      if (on.drawing.selection.ids.length !== 1) throw new Error("nothing is selected");
      times.start = [Math.max(...first.work)];
      times.end = [
        time(() => {
          on.fire("pointerup", ...from);
          frame();
        }),
      ];
      ended(on);
      return times;
    },
    "drag all"(hear = () => {}) {
      const on = start(moveTool());
      hear(on.drawing);
      on.drawing.select(ids);
      frame();
      on.painted();
      const from = at(middle);
      on.fire("pointerdown", ...from);
      moves(on, along(2, from, [15, 9]));
      const times = moves(on, along(8, from, [5, 3]));
      times.end = [
        time(() => {
          on.fire("pointerup", from[0] + 30, from[1]);
          frame();
        }),
      ];
      if (!on.drawing.shapes.every((shape) => shape.transform)) throw new Error("not all moved");
      ended(on);
      return times;
    },
    /** With a listener of `onChange`, which gets every shape of each frame */
    "heard drag all"() {
      let heard = 0;
      const times = this["drag all"]((drawing) => {
        drawing.onChange(({ shapes }) => {
          heard += Object.keys(shapes).length;
        });
      });
      if (heard < count * 10) throw new Error("not all are heard of");
      return times;
    },
    "select all"() {
      const on = start(moveTool());
      on.painted();
      const work = time(() => {
        on.drawing.select(ids);
        frame();
      });
      ended(on);
      return { work: [work] };
    },
    "erase whole"() {
      const on = start(eraserTool());
      on.painted();
      const from = at(columns * 20 + 5);
      on.fire("pointerdown", ...from);
      moves(on, along(3, from, [10, 2]));
      const times = moves(on, along(60, from, [30, 7]));
      times.end = [time(() => on.fire("pointerup", ...from))];
      if (on.drawing.shapes.length > count - 20) throw new Error("too few are erased");
      ended(on);
      return times;
    },
    "erase part"() {
      const on = start(eraserTool({ part: true }));
      on.painted();
      const from = at(columns * 20 + 5);
      on.fire("pointerdown", ...from);
      moves(on, along(3, from, [10, 2]));
      const times = moves(on, along(60, from, [30, 7]));
      times.end = [time(() => on.fire("pointerup", ...from))];
      ended(on);
      return times;
    },
  };
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const pages = [];
for (const dist of dists) pages.push(await open(resolve(dist)));
const names = await pages[0].evaluate(() => Object.keys(globalThis.scenarios));
for (const name of names.filter((name) => name.includes(ONLY))) {
  /** For each build the median of each round, by part */
  const rounds = pages.map(() => ({}));
  for (let round = 0; round <= ROUNDS; round++) {
    for (const [i, page] of pages.entries()) {
      const session =
        isProfile && round === ROUNDS ? await page.context().newCDPSession(page) : null;
      if (session) {
        await session.send("Profiler.enable");
        await session.send("Profiler.setSamplingInterval", { interval: 200 });
        await session.send("Profiler.start");
      }
      const { times, clock, timed } = await page.evaluate((name) => {
        const clock = globalThis.clockOfProfile();
        globalThis.timed.length = 0;
        const times = globalThis.scenarios[name]();
        return { times, clock, timed: globalThis.timed };
      }, name);
      if (session) printProfile((await session.send("Profiler.stop")).profile, clock, timed);
      // The first round warms up
      if (round === 0) continue;
      for (const [part, list] of Object.entries(times)) {
        rounds[i][part] ??= [];
        rounds[i][part].push(median(list));
      }
    }
  }
  for (const part of Object.keys(rounds[0])) {
    // The fastest round: what else the machine does only adds time
    const best = rounds.map((of) =>
      Math.min(...of[part])
        .toFixed(2)
        .padStart(9),
    );
    console.log(`${`${name}: ${part}`.padEnd(24)}${best.join("")} ms`);
  }
}
await browser.close();

/** The functions that took most of the time that was timed, or of its last part with `--last` */
function printProfile({ nodes, samples, timeDeltas, startTime }, clock, timed) {
  const own = new Map();
  const nameOf = new Map(
    nodes.map(({ id, callFrame: { functionName, url, lineNumber, columnNumber } }) => [
      id,
      `${functionName || "(anonymous)"} ${url.split("/").at(-1)}:${lineNumber}:${columnNumber}`,
    ]),
  );
  let now = startTime;
  const at = timeDeltas.map((delta) => {
    now += delta;
    return now / 1000;
  });
  const isClock = (id) => nameOf.get(id).startsWith("clockOfProfile");
  const ahead = at[samples.findIndex(isClock)] - clock;
  const spans = given.includes("--last") ? timed.slice(-1) : timed;
  samples.forEach((id, i) => {
    const moment = at[i] - ahead;
    if (!spans.some(([from, to]) => from <= moment && moment <= to)) return;
    const name = nameOf.get(id);
    own.set(name, (own.get(name) ?? 0) + timeDeltas[i] / 1000);
  });
  const most = [...own].sort((a, b) => b[1] - a[1]).slice(0, 28);
  for (const [name, ms] of most) console.log(`${ms.toFixed(1).padStart(9)} ms  ${name}`);
}

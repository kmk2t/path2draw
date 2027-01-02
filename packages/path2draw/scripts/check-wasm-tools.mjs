// Compares the tools of the module with those of JavaScript, which ask the canvas of Chromium: where a
// shape is hit, at random points of random shapes, what an eraser leaves of random drawings, what is selected and
// dragged in them, how paths change when their points do, and what an app writes:
// update, group, ungroup, duplicate, remove, and alignShapes. Run it by hand after a change of `crates/path2draw/src/tools`:
// node scripts/build-wasm.mjs && node scripts/check-wasm-tools.mjs [shapes] [seed]
// A difference within half a unit of an edge does not count. About 1 in 30,000 of the others is
// one too: where a wide line turns sharply, the canvas is not exact.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "vite";
import { wasmFile } from "./build-wasm.mjs";

const [shapes = 3000, seed = 1] = process.argv.slice(2).map(Number);
const MOST_DIFFERENT = 1 / 10_000;
const MOST_ERASED_DIFFERENT = 1 / 200;
const MOST_ARRANGED_DIFFERENT = 1 / 1000;
const MOST_PATHS_DIFFERENT = 1 / 1000;

const src = resolve(import.meta.dirname, "../src");
// There is no such file
const entry = resolve(src, "check-wasm-tools.ts");
const [{ output }] = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "check-hit",
      resolveId: (id) => (id === entry ? id : null),
      load: (id) =>
        id === entry
          ? `export { createHitTester } from "${src}/pointer/hit.ts";
             export { eraserTool } from "${src}/pointer/eraser.ts";
             export { arrangerIn, framesIn } from "${src}/pointer/arrange.ts";
             export { selectedShapesIn } from "${src}/pointer/frame.ts";
             export { handlesOf, nearestOf } from "${src}/pointer/edit.ts";
             export { linesData } from "${src}/pointer/points.ts";
             export { ellipseData, roundRectData } from "${src}/pointer/shapes.ts";
             export { fittedPathData } from "${src}/core/bezier.ts";
             export { attachDrawingToStore } from "${src}/pointer/attach.ts";
             export { alignShapes } from "${src}/pointer/align.ts";
             export { toolFunction } from "${src}/pointer/tool.ts";
             export { createSceneStore } from "${src}/core/memory-store.ts";
             export { editScene } from "${src}/core/patch.ts";
             export { unseenIds } from "${src}/core/morph-pairs.ts";
             export { createWasmStore } from "${src}/wasm/store.ts";
             export { DrawingModule } from "${src}/wasm/module.ts";`
          : null,
    },
  ],
  build: { write: false, minify: false, lib: { entry, formats: ["es"] } },
});

/** In the page */
async function compare({ code, wasm, shapes, seed }) {
  const blob = new Blob([code], { type: "text/javascript" });
  const path2draw = await import(URL.createObjectURL(blob));
  const { createHitTester, DrawingModule } = path2draw;
  const bytes = Uint8Array.from(atob(wasm), (char) => char.charCodeAt(0));
  const module = new WebAssembly.Module(bytes);
  const drawing = new DrawingModule(module);
  const canvas = createHitTester(new OffscreenCanvas(1, 1).getContext("2d"));

  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const one = (all) => all[Math.floor(random() * all.length)];
  const maybe = (chance, key, all) => (random() < chance ? { [key]: one(all) } : {});
  const number = () => (random() < 0.15 ? one([0, 50, 100]) : Math.round(random() * 10000) / 100);
  const numbers = (count) => Array.from({ length: count }, number).join(" ");
  const arc = () =>
    `A${1 + number()} ${1 + number()} ${number()} ${one([0, 1])} ${one([0, 1])} ${numbers(2)}`;
  const command = () =>
    one([
      () => `L${numbers(2)}`,
      () => `L${numbers(2)}`,
      () => `Q${numbers(4)}`,
      () => `C${numbers(6)}`,
      () => `C${numbers(6)}`,
      arc,
      () => "Z",
      () => `M${numbers(2)}`,
    ])();
  const few = (most, make) => Array.from({ length: 1 + Math.floor(random() * most) }, make);
  const shape = () => {
    const kind = random();
    const line = kind < 0.7 && {
      strokeStyle: "#000",
      lineWidth: one([0.5, 2, 8, 30]),
      ...maybe(0.6, "lineCap", ["butt", "round", "square"]),
      ...maybe(0.7, "lineJoin", ["miter", "round", "bevel"]),
      ...maybe(0.3, "miterLimit", [1, 2, 20]),
    };
    const fill = kind > 0.5 && { fillStyle: "#000", ...maybe(0.5, "fillRule", ["evenodd"]) };
    const path =
      random() < 0.15
        ? { type: "stroke", points: few(8, () => [number(), number()]).flat() }
        : { type: "path", d: `M${numbers(2)}${few(5, command).join("")}` };
    const transforms = [
      [2, 0, 0, 0.5, 3, 4],
      [0.7, 0.7, -0.7, 0.7, 0, 0],
      [1, 0.3, 0.9, 1, 0, 0],
      [-1, 0, 0, 3, 100, 0],
    ];
    const style = { ...line, ...fill };
    return { ...path, id: "a", z: "V", style, ...maybe(0.5, "transform", transforms) };
  };

  const counts = { points: 0, hit: 0, atAnEdge: 0 };
  const different = [];
  for (let i = 0; i < shapes; i++) {
    const made = shape();
    const [a, b, c, d, e, f] = made.transform ?? [1, 0, 0, 1, 0, 0];
    for (let k = 0; k < 20; k++) {
      const [inX, inY] = [number() * 1.4 - 20, number() * 1.4 - 20];
      const [x, y] = [a * inX + c * inY + e, b * inX + d * inY + f];
      const tolerance = one([0, 0, 4, 16]);
      const expected = canvas.test(made, x, y, tolerance);
      counts.points++;
      if (expected) counts.hit++;
      if (drawing.isHit(made, x, y, tolerance) === expected) continue;
      const isOther = (_, at) => {
        const [turn, far] = [(at * Math.PI) / 8, at % 2 ? 0.5 : 0.25];
        const beside = [x + far * Math.cos(turn), y + far * Math.sin(turn)];
        return canvas.test(made, ...beside, tolerance) !== expected;
      };
      if (Array.from({ length: 16 }).some(isOther)) counts.atAnEdge++;
      else different.push({ shape: made, x, y, tolerance, expected });
    }
  }

  const erased = { drags: 0, changed: 0 };
  const erasedDifferent = [];
  const scene = () => {
    const all = few(6, shape).map((made, at) => {
      const id = `shape${at}`;
      const isText = made.type === "path" && random() < 0.1;
      const text = isText && { text: { value: "a", size: 10, family: "serif" } };
      const isMorph = made.type === "path" && !isText && random() < 0.2;
      const pressures = made.type === "stroke" &&
        random() < 0.5 && { pressures: made.points.slice(made.points.length / 2).map(() => 0.5) };
      return {
        ...made,
        ...text,
        ...pressures,
        ...(isMorph && { motion: { type: "morph", d: "M0 0L9 9", duration: 1 } }),
        ...maybe(0.1, "locked", [true]),
        ...maybe(0.1, "hidden", [true]),
        id,
        z: `V${String.fromCharCode(97 + at)}`,
      };
    });
    return Object.fromEntries(all.map((one) => [one.id, one]));
  };
  /** What a drag of an eraser shows and leaves, without the ids that are new */
  const erase = (store, more, options, way) => {
    const { eraserTool, toolFunction } = path2draw;
    const known = new Set(Object.keys(store.getScene().shapes));
    const nameless = (value) =>
      JSON.stringify(value, (key, one) => (key === "id" && !known.has(one) ? "new" : one));
    const shown = [];
    const setDraft = (patches) => {
      let scene;
      if (patches === "shown") scene = store.inModule.shown();
      else {
        const edit = path2draw.editScene(store.getScene());
        for (const patch of patches) edit.apply(patch);
        scene = edit.done();
      }
      shown.push(Object.values(scene.shapes).map(nameless).sort());
    };
    const samples = way.map(([x, y]) => ({ x, y, event: { pointerType: "mouse" } }));
    const drag = toolFunction(eraserTool(options))(samples[0], { store, setDraft, ...more });
    drag.move(samples.slice(1, -1));
    drag.end(samples.at(-1));
    return { shown, left: Object.values(store.getScene().shapes).map(nameless).sort() };
  };
  /** Whether both are the same but for the last digit of a number */
  const isAlike = (a, b, by = 0.021) => {
    const number = /-?\d+(\.\d+)?(e-\d+)?/g;
    const [first, second] = [a, b].map((one) => JSON.stringify(one));
    if (first.replace(number, "") !== second.replace(number, "")) return false;
    const others = second.match(number) ?? [];
    return (first.match(number) ?? []).every((n, at) => Math.abs(n - others[at]) < by);
  };
  for (let i = 0; i < shapes; i++) {
    const shapesOfScene = scene();
    const data = { schema: 2, infinite: true, shapes: shapesOfScene };
    const js = path2draw.createSceneStore({
      schema: 2,
      width: Number.POSITIVE_INFINITY,
      height: Number.POSITIVE_INFINITY,
      shapes: shapesOfScene,
    });
    const store = path2draw.createWasmStore(new DrawingModule(module), data);
    const hit = createHitTester(new OffscreenCanvas(1, 1).getContext("2d"), {
      seen: (one) => (path2draw.unseenIds(js.getScene().shapes, []).has(one.id) ? undefined : one),
    });
    const options = { part: random() < 0.7, radius: one([2, 8, 20]) };
    const way = [0, ...few(6, number)].map(() => [number(), number()]);
    const expected = erase(js, { hit }, options, way);
    const made = erase(
      store,
      { erase: (radius, isPart) => store.inModule.erase(radius, isPart, []) },
      options,
      way,
    );
    erased.drags++;
    if (expected.shown.length > 1) erased.changed++;
    if (!isAlike(expected, made)) {
      erasedDifferent.push({ shapes: shapesOfScene, options, way, expected, made });
    }
  }

  const arranged = { drawings: 0, pressed: 0, touched: 0, grabbed: 0, dragged: 0, written: 0 };
  const arrangedDifferent = [];
  /** What is worked out of a drawing with groups, with the same numbers for both */
  const arrange = (store, arranger, framesOf, draft, plan) => {
    const { first, to, units, tolerance, isSecond, ids, handle, pinch, snaps, other } = plan;
    const sorted = (list) => [...(list ?? [])].sort();
    const inOrder = (patches) => patches.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    const { whole, further } = arranger.pressed(first, tolerance, isSecond);
    const has = { resize: true, rotate: true };
    const found = {
      frames: framesOf(units),
      pressed: [sorted(whole), sorted(further)],
      touched: arranger.touchedBy(first, to),
      grabbed: arranger.grabbed(first, 30 * units, units, has) ?? null,
    };
    const drag = pinch
      ? arranger.pinch(ids, [first, to], units)
      : arranger.drag(ids, first, units, handle);
    if (!drag) return found;
    const way = pinch ? [pinch, 0, false] : [to.x, to.y, snaps];
    draft.set(drag.to(...way));
    const shown = Object.values(draft.scene().shapes).map(({ id, transform }) => [id, transform]);
    const framesOfDraft = drag.turned ?? framesOf(units).all;
    draft.set([]);
    store.apply(other);
    const written = inOrder(drag.end(...way));
    return { ...found, shown, framesOfDraft, written };
  };
  for (let i = 0; i < shapes; i++) {
    const shapesOfScene = Object.fromEntries(
      Object.entries(scene()).map(([id, { motion, ...made }]) => {
        const most = made.type === "path" ? 4 : 1;
        const groups = ["g", "h", "i"].slice(0, Math.floor(random() * most));
        if (groups.length > 1 && random() < 0.5) groups[groups.length - 1] = "j";
        return [id, { ...made, ...(groups.length && { groups }) }];
      }),
    );
    const all = Object.keys(shapesOfScene);
    const ids = random() < 0.2 ? all : all.filter(() => random() < 0.5);
    const point = () => ({ x: number(), y: number() });
    const changed = one(all);
    const plan = {
      first: point(),
      to: point(),
      units: one([0.5, 1, 3]),
      tolerance: one([0, 4, 16]),
      isSecond: random() < 0.5,
      ids,
      handle: one([undefined, 0, 1, 2, 3, 4, 4]),
      pinch: random() < 0.2 && one([0, 0.5, 1, 2.5]),
      snaps: random() < 0.5,
      other: one([
        [],
        [],
        [{ op: "delete", id: changed }],
        [{ op: "update", id: changed, props: { z: "a" } }],
      ]),
    };
    const js = path2draw.createSceneStore({
      schema: 2,
      width: Number.POSITIVE_INFINITY,
      height: Number.POSITIVE_INFINITY,
      shapes: shapesOfScene,
    });
    const data = { schema: 2, infinite: true, shapes: shapesOfScene };
    const store = path2draw.createWasmStore(new DrawingModule(module), data);
    // Where a shape is hit is compared above
    const pick = (scene, x, y, tolerance) =>
      scene.shapes[store.inModule.pick(x, y, tolerance, ids)?.id];
    const env = { store: js, hit: { pick }, selection: () => ids };
    let drafted = [];
    const draft = {
      set(patches) {
        drafted = patches;
      },
      scene() {
        const shapes = { ...js.getScene().shapes };
        for (const { id, props } of drafted) shapes[id] = { ...shapes[id], ...props };
        return { ...js.getScene(), shapes };
      },
    };
    const framesOf = (units) => {
      const scene = draft.scene();
      return path2draw.framesIn(scene, path2draw.selectedShapesIn(scene, env), units);
    };
    const expected = arrange(js, path2draw.arrangerIn(env), framesOf, draft, plan);
    const { inModule } = store;
    const made = arrange(
      store,
      inModule.arranger(ids),
      (units) => inModule.frames(ids, units),
      {
        set: (patches) => patches !== "shown" && inModule.setDraft(patches, []),
        scene: () => inModule.shown(),
      },
      plan,
    );
    arranged.drawings++;
    if (expected.pressed[0].length) arranged.pressed++;
    if (expected.touched.length) arranged.touched++;
    if (expected.grabbed !== null) arranged.grabbed++;
    if (expected.shown) arranged.dragged++;
    if (expected.written?.length) arranged.written++;
    if (!isAlike(expected, made, 1e-5)) {
      arrangedDifferent.push({ shapes: shapesOfScene, plan, expected, made });
    }
  }

  const paths = { shapes: 0, withPoints: 0, boxes: 0 };
  const pathsDifferent = [];
  const inJs = {
    handlesOf: path2draw.handlesOf,
    nearest: path2draw.nearestOf,
    lines: (points, isClosed) => path2draw.linesData({}, points, isClosed),
    fitted: path2draw.fittedPathData,
    ellipse: path2draw.ellipseData,
    roundRect: path2draw.roundRectData,
  };
  const inModule = path2draw.createWasmStore(drawing, { schema: 2, infinite: true, shapes: {} })
    .inModule.paths;
  const ofPath = (all, { shape, units, by, t, place, corners, points, isClosed, size }) => {
    const handles = all.handlesOf(shape, units);
    const places = handles ? Array.from({ length: handles.spots.length / 2 }, (_, i) => i) : [];
    const { curve, addRemove } = handles ?? {};
    const segments = [...(curve?.segments.keys() ?? [])];
    return {
      spots: handles?.spots,
      places: [handles?.edgeFrom, handles?.radiusAt, addRemove?.closed],
      segments: curve?.segments.map((one) => [one.from, one.to, !!one.curved, one.cubic]),
      moved: places.map((i) => handles.move(i, ...by)),
      controls: segments.map((i) => [
        curve.moveControls(i, [...by, 0, 0]),
        curve.moveControls(i, [0, 0, ...by]),
        curve.bend(i, t)(...by),
      ]),
      // A point alone cannot be removed
      removed: addRemove && places.length > 1 && places.map((i) => addRemove.remove(i)),
      added: addRemove && segments.map((i) => addRemove.add(i, t)),
      nearest:
        curve &&
        all.nearest(
          curve.segments.map((one) => one.cubic),
          ...place,
        ),
      made: [
        all.lines(points, isClosed),
        all.fitted(points, size),
        all.ellipse(...corners),
        all.roundRect(...corners, size),
      ],
    };
  };
  for (let i = 0; i < shapes; i++) {
    const made = shape();
    const pair = () => [number(), number()];
    const corners = [...pair(), ...pair()];
    const size = one([0, 0.5, 3, 20]);
    const box = [
      () => inJs.ellipse(...corners),
      () => inJs.roundRect(...corners, size),
      () => inJs.lines([0, 0, corners[0], 0, corners[0], corners[1], 0, corners[1]], true),
    ];
    const simple = () =>
      `M${numbers(2)}${few(5, () => one([`L${numbers(2)}`, `C${numbers(6)}`, `Q${numbers(4)}`])).join("")}`;
    if (made.type === "path" && random() < 0.7) {
      made.d = one([...box, simple, simple, () => `${simple()}Z`])();
    }
    const plan = {
      shape: made,
      units: one([0.5, 1, 3]),
      by: random() < 0.2 ? [0, 9] : [number() - 50, number() - 50],
      t: random(),
      place: pair(),
      corners,
      points: few(12, pair).flat(),
      isClosed: random() < 0.5,
      size: size || 0.5,
    };
    const expected = ofPath(inJs, plan);
    const answer = ofPath(inModule, plan);
    paths.shapes++;
    if (expected.spots) paths.withPoints++;
    if (expected.places[0]) paths.boxes++;
    if (!isAlike(expected, answer)) pathsDifferent.push({ plan, expected, made: answer });
  }
  const written = { calls: 0, changed: 0, refused: 0 };
  const writtenDifferent = [];
  /** With names in the order of the drawing in the place of new ids */
  const withNames = (value, known) => {
    const names = new Map();
    const text = JSON.stringify(value);
    return JSON.parse(
      text.replace(/[0-9A-Za-z]{21}/g, (id) => {
        if (!known.has(id) && !names.has(id)) names.set(id, `new${names.size}`);
        return names.get(id) ?? id;
      }),
    );
  };
  const inOrder = (value) =>
    JSON.parse(
      JSON.stringify(value, (_, one) =>
        one && typeof one === "object" && !Array.isArray(one)
          ? Object.fromEntries(Object.entries(one).sort())
          : one,
      ),
    );
  const write = (drawing, { how, ids, items, by, alignment }) => {
    const calls = {
      alignShapes: () => path2draw.alignShapes(drawing, ids, alignment),
      update: () => drawing.update(items),
      undo: () => drawing.undo(),
      duplicate: () => drawing.duplicate(ids, by && { offset: by }),
      getByIds: () => drawing.getByIds(ids).map(({ id }) => id),
    };
    let gives;
    try {
      gives = calls[how] ? calls[how]() : drawing[how](ids);
    } catch (error) {
      gives = [error.name, error.message, error.issues];
    }
    return { shapes: drawing.shapes, gives: gives ?? null, selected: drawing.selection.ids };
  };
  for (let i = 0; i < shapes; i++) {
    const motion = () => ({ type: "fade", to: "in", duration: 1 + number() });
    const filter = () => [{ type: "glitch", amount: 1 + number(), duration: 1 }];
    const ofGroups = (groups, of) => Object.fromEntries(groups.map((id) => [id, of()]));
    const extras = (groups) => ({
      ...(random() < 0.2 && { motion: motion() }),
      ...(random() < 0.2 && { filter: filter() }),
      ...(groups.length && random() < 0.4 && { groupMotions: ofGroups(groups, motion) }),
      ...(groups.length && random() < 0.4 && { groupFilters: ofGroups(groups, filter) }),
    });
    const groupsOfOne = () => ["g", "h", "i", "j"].filter(() => random() < 0.4);
    const sameZ = random() < 0.3;
    const shapesOfScene = Object.fromEntries(
      Object.entries(scene()).map(([id, { motion: _, ...made }]) => {
        const groups = groupsOfOne();
        const more = made.type === "path" && {
          ...(groups.length && { groups }),
          ...extras(groups),
        };
        return [id, { ...made, ...more, ...(sameZ && { z: one(["V", "W"]) }) }];
      }),
    );
    const size = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    const js = path2draw.createSceneStore({ schema: 2, ...size, shapes: shapesOfScene });
    const data = { schema: 2, infinite: true, shapes: shapesOfScene };
    const store = path2draw.createWasmStore(new DrawingModule(module), data);
    const drawings = [js, store].map((one) =>
      path2draw.attachDrawingToStore(document.createElement("canvas"), one),
    );
    const names = [...Object.keys(shapesOfScene), "g", "h", "i", "j", "none"];
    const some = () => names.filter(() => random() < 0.4).sort(() => random() - 0.5);
    const item = () => {
      const groups = groupsOfOne();
      const places = ["Vz", "a", { above: one(names) }, { below: one(names) }];
      const matrices = [
        [1, 0, 0, 1, 0, 0],
        [2, 0, 0, 1, 3, 4],
      ];
      return {
        ...(random() < 0.8 && { id: one(names) }),
        ...(random() < 0.4 && { d: `M${numbers(2)}L${numbers(2)}` }),
        ...maybe(0.3, "hidden", [true, false]),
        ...maybe(0.3, "locked", [true, false]),
        ...maybe(0.3, "style", [{ lineWidth: 3 }, { fillStyle: undefined }, { lineWidth: -1 }]),
        ...maybe(0.2, random() < 0.5 ? "transform" : "transformBy", matrices),
        ...maybe(0.3, "z", places),
        ...(random() < 0.2 && { groups }),
        ...extras(groups),
        ...maybe(0.1, "motion", [null]),
        ...maybe(0.1, "filter", [null, []]),
      };
    };
    const known = new Set(names);
    const plans = [];
    for (let k = 0; k < 6; k++) {
      const plan = {
        how: one([
          ...["update", "update", "group", "group", "ungroup", "duplicate", "remove"],
          ...["alignShapes", "alignShapes", "undo", "select", "getByIds"],
        ]),
        ids: some(),
        items: few(4, item),
        by: one([undefined, { x: 1, y: -3 }]),
        alignment: one(["left", "center", "bottom", "spaceHorizontally", "spaceVertically"]),
      };
      plans.push(plan);
      const before = JSON.stringify(drawings[0].shapes);
      const [expected, made] = drawings.map((one) => inOrder(withNames(write(one, plan), known)));
      written.calls++;
      if (JSON.stringify(drawings[0].shapes) !== before) written.changed++;
      if (/Error/.test(expected.gives?.[0])) written.refused++;
      if (!isAlike(expected, made, 1e-6)) {
        writtenDifferent.push({ shapes: shapesOfScene, plans, expected, made });
        break;
      }
      // New ids are others in each of them, and so is the order of shapes with the same z
      if (drawings[0].shapes.some(({ id }) => !known.has(id))) break;
    }
    for (const drawing of drawings) drawing.destroy();
  }

  return {
    written,
    writtenDifferent,
    paths,
    pathsDifferent,
    counts,
    different,
    erased,
    erasedDifferent,
    arranged,
    arrangedDifferent,
  };
}

const demo = createRequire(resolve(import.meta.dirname, "../../../demo/package.json"));
const browser = await demo("playwright").chromium.launch();
try {
  const page = await browser.newPage();
  const wasm = readFileSync(wasmFile).toString("base64");
  const given = { code: output[0].code, wasm, shapes, seed };
  const {
    counts,
    different,
    erased,
    erasedDifferent,
    arranged,
    arrangedDifferent,
    paths,
    pathsDifferent,
    written,
    writtenDifferent,
  } = await page.evaluate(compare, given);
  for (const one of different) console.log(JSON.stringify(one));
  console.log(counts, `different: ${different.length}`);
  for (const one of erasedDifferent.slice(0, 5)) console.log(JSON.stringify(one));
  console.log(erased, `different: ${erasedDifferent.length}`);
  for (const one of arrangedDifferent.slice(0, 5)) console.log(JSON.stringify(one));
  console.log(arranged, `different: ${arrangedDifferent.length}`);
  for (const one of pathsDifferent.slice(0, 5)) console.log(JSON.stringify(one));
  console.log(paths, `different: ${pathsDifferent.length}`);
  for (const one of writtenDifferent.slice(0, 5)) console.log(JSON.stringify(one));
  console.log(written, `different: ${writtenDifferent.length}`);
  const isTooMuch =
    writtenDifferent.length > 0 ||
    pathsDifferent.length > paths.shapes * MOST_PATHS_DIFFERENT ||
    arrangedDifferent.length > arranged.drawings * MOST_ARRANGED_DIFFERENT ||
    different.length > counts.points * MOST_DIFFERENT ||
    erasedDifferent.length > erased.drags * MOST_ERASED_DIFFERENT;
  if (isTooMuch) process.exitCode = 1;
} finally {
  await browser.close();
}

// Shows the same drawings with the painter in JavaScript and with the one in the module, and
// compares all that is painted on the canvas and on the pictures, in its order.
import assert from "node:assert/strict";
import fc from "fast-check";
import { StillLayers } from "../src/canvas/still-layers.ts";
import { sceneToData } from "../src/core/data.ts";
import { createSceneStore } from "../src/core/memory-store.ts";
import { asSeen } from "../src/core/morph-pairs.ts";
import { editScene } from "../src/core/patch.ts";
import { DrawingModule } from "../src/wasm/module.ts";
import { WasmPainter } from "../src/wasm/painter.ts";
import { createWasmStore } from "../src/wasm/store.ts";
import { FakeCanvas, FakePath, painted } from "./check-wasm-canvas.mjs";

const IDS = Array.from({ length: 12 }, (_, i) => `s${i}`);
const images = { get: ({ src }) => src };

const record = (shape, requiredKeys) => fc.record(shape, { requiredKeys, noNullPrototype: true });
const id = fc.constantFrom(...IDS);
const ids = fc.uniqueArray(id, { maxLength: 3 });
const z = fc.constantFrom("1", "3", "5", "7", "V", "a", "z");
const length = fc.integer({ min: 0, max: 60 });
const place = fc.integer({ min: -40, max: 260 });
const offset = fc.integer({ min: -10, max: 10 });
const style = record(
  {
    fillStyle: fc.constantFrom("red", "green"),
    strokeStyle: fc.constantFrom("blue", "gray"),
    lineWidth: fc.constantFrom(0.5, 3, 12),
    lineCap: fc.constantFrom("butt", "round", "square"),
    lineJoin: fc.constantFrom("bevel", "round", "miter"),
    miterLimit: fc.constantFrom(1, 4),
    globalAlpha: fc.constantFrom(0, 0.5),
    shadowColor: fc.constant("black"),
    shadowBlur: length,
    shadowOffsetX: offset,
    shadowOffsetY: offset,
    blur: fc.constantFrom(0, 0.5, 4),
  },
  ["fillStyle"],
);
const transform = fc
  .tuple(fc.constantFrom(1, 1, 0.3, -2), fc.constantFrom(0, 0, 0.7), place, place)
  .map(([a, b, e, f]) => [a, b, -b, a, e, f]);
// Long enough that some of these drawings are kept in pictures, and some are not
const path = fc
  .tuple(fc.constantFrom("M0 0", "M3 4C60 5 9 80 30 30", "M0 0H30V20Z", ""), fc.boolean())
  .map(([d, isLong]) => (isLong && d ? d + "L9 9L1 2".repeat(1500) : d));
const morph = { type: "morph", duration: 1 };
const inGroups = fc.constantFrom(
  { groups: ["g"], groupMotions: { g: morph } },
  { groups: ["g", "h"], groupMotions: { h: morph } },
  { groups: ["g", "h"] },
  { groups: ["h"], groupMotions: { h: { type: "blink", duration: 1 } } },
);
const shape = fc
  .tuple(
    record({ id, z, style, transform, hidden: fc.constant(true) }, ["id", "z", "style"]),
    fc.oneof(
      { weight: 6, arbitrary: record({ type: fc.constant("path"), d: path }) },
      fc.record({
        type: fc.constant("path"),
        d: fc.constant("M0 0H40V12H0Z"),
        text: fc.constantFrom({ value: "a\nb", size: 12, family: "serif" }),
      }),
      fc.record({
        type: fc.constant("path"),
        d: fc.constant("M0 0H40V30H0Z"),
        image: fc.constant({ src: "data:image/png;base64,AAAA", width: 40, height: 30 }),
      }),
      fc.record({
        type: fc.constant("stroke"),
        points: fc.array(length, { minLength: 1, maxLength: 9 }).map((n) => [...n, ...n]),
      }),
      {
        weight: 4,
        arbitrary: fc.tuple(path, inGroups).map(([d, groups]) => ({ type: "path", d, ...groups })),
      },
    ),
  )
  .map(([base, own]) => ({ ...base, ...own }));

const put = shape.map((one) => ({ op: "put", shape: one }));
const change = fc
  .tuple(id, record({ z, style, transform, hidden: fc.constantFrom(true, null), d: path }, []))
  .map(([id, props]) => ({ op: "update", id, props }));
const move = fc
  .tuple(ids, transform)
  .map(([ids, transform]) => ids.map((id) => ({ op: "update", id, props: { transform } })));
const patches = fc.oneof(
  { weight: 3, arbitrary: move },
  fc.array(
    fc.oneof(
      put,
      change,
      id.map((id) => ({ op: "delete", id })),
    ),
    { maxLength: 3 },
  ),
  fc.constant(IDS.map((id) => ({ op: "update", id, props: { z: `${id}1` } }))),
);
const does = (name, given = fc.constant(undefined)) => fc.tuple(fc.constant(name), given);
const operation = fc.oneof(
  { weight: 3, arbitrary: does("apply", patches) },
  does("applyAsOwnStep", patches),
  does("writeOutsideHistory", fc.tuple(id, fc.option(shape))),
  does("beginStep"),
  does("commit"),
  does("cancel"),
  does("undo"),
  does("redo"),
  { weight: 2, arbitrary: does("press") },
  does("release"),
  { weight: 4, arbitrary: does("draft", fc.tuple(patches, ids)) },
  does("freeze", ids),
  does("select", ids),
  {
    weight: 3,
    arbitrary: does("pan", fc.tuple(offset, fc.double({ min: -60, max: 60, noNaN: true }))),
  },
  { weight: 2, arbitrary: does("zoom", fc.constantFrom(0.5, 0.9, 1.1, 1.3, 2)) },
  does("rest"),
  does("resize", fc.constantFrom(150, 200)),
  does("clear"),
);

/** What `attachDrawingToStore` does to show its drawing */
function inJavaScript(scene) {
  const store = createSceneStore(scene);
  const layers = new StillLayers();
  let pressedOn = null;
  let draft = [];
  let along = [];
  let frozen = [];
  let last = null;
  const mayChange = ({ shapes }, id) =>
    !frozen.includes(id) &&
    Object.hasOwn(shapes, id) &&
    (along.includes(id) || !(shapes[id].hidden || shapes[id].locked));
  const shown = () => {
    if (!draft.length) return store.getScene();
    if (last?.base === store.getScene()) return last.shown;
    const edit = editScene(store.getScene());
    for (const patch of draft) {
      if (patch.op === "put" || mayChange(edit.scene, patch.id)) edit.apply(patch);
    }
    last = { base: store.getScene(), shown: edit.done() };
    return last.shown;
  };
  return {
    store,
    press: () => {
      pressedOn = store.getScene();
    },
    release: () => {
      pressedOn = null;
    },
    applyAsOwnStep(patches) {
      store.applyAsOwnStep(patches);
      if (pressedOn) {
        const edit = editScene(pressedOn);
        for (const patch of patches) edit.apply(patch);
        pressedOn = edit.done();
      }
    },
    writeOutsideHistory(id, shape) {
      if (pressedOn) {
        const { [id]: _, ...shapes } = pressedOn.shapes;
        if (shape) shapes[id] = shape;
        pressedOn = { ...pressedOn, shapes };
      }
      store.writeOutsideHistory({ [id]: shape });
    },
    setDraft: (...next) => {
      [draft, along] = next;
      last = null;
    },
    freeze: (ids) => {
      frozen = ids;
      last = null;
    },
    clear: () => layers.clear(),
    draw(ctx, options, selected, isSharp) {
      const scene = shown();
      const base = pressedOn ?? store.getScene();
      const isLive = (shape) => scene !== base && base.shapes[shape.id] !== shape;
      return layers.draw(ctx, asSeen(scene, selected), options, isLive, isSharp);
    },
  };
}

function inTheModule(module, scene) {
  const drawing = new DrawingModule(module);
  const store = createWasmStore(drawing, sceneToData(scene));
  const painter = new WasmPainter(drawing);
  const { exports } = drawing;
  const texts = (to, ids) => {
    to.count(ids.length);
    for (const id of ids) to.text(id);
  };
  return {
    store,
    press: () => exports.press(true),
    release: () => exports.press(false),
    applyAsOwnStep: (patches) => store.applyAsOwnStep(patches),
    writeOutsideHistory: (id, shape) => store.writeOutsideHistory({ [id]: shape }),
    setDraft(draft, along) {
      const write = (to) => {
        to.values(draft);
        texts(to, along);
      };
      exports.set_draft(drawing.send(write));
    },
    freeze: (ids) => exports.freeze(drawing.send((to) => texts(to, ids))),
    clear: () => painter.clear(),
    draw(ctx, { view, ...options }, selected, isSharp) {
      const { a, d, e, f } = ctx.getTransform();
      return painter.draw(ctx, { at: [a, d, e, f], view, selected, isSharp }, options);
    },
  };
}

/** A canvas with a view, which the painter shows its drawing on */
function onACanvas(painter) {
  const canvas = new FakeCanvas(200, 120);
  const view = { scale: 1, x: 0, y: 0 };
  const steps = [];
  let selected = [];
  let isSharp = false;
  return {
    perform([name, given]) {
      const { store } = painter;
      if (name === "beginStep") steps.push(store.beginStep());
      else if (name === "commit" || name === "cancel") steps.pop()?.[name]();
      else if (["apply", "undo", "redo"].includes(name)) store[name](given);
      else if (name === "draft") painter.setDraft(...given);
      else if (name === "writeOutsideHistory") {
        const [id, shape] = given;
        painter.writeOutsideHistory(id, shape && { ...shape, id });
      } else if (name === "select") selected = given;
      else if (name === "pan") {
        view.x += given[0];
        view.y += given[1];
      } else if (name === "zoom") view.scale *= given;
      else if (name === "rest") isSharp = true;
      else if (name === "resize") canvas.width = given;
      else painter[name](given);
    },
    /** Shows the drawing, and gives all that was painted for it */
    shows() {
      const { scale, x, y } = view;
      const { width, height } = canvas;
      const ctx = canvas.getContext("2d");
      painted.length = 0;
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(scale, 0, 0, scale, x, y);
      const box = { x: -x / scale, y: -y / scale, width: width / scale, height: height / scale };
      const isScaled = painter.draw(ctx, { images, view: box }, selected, isSharp);
      isSharp = false;
      return { isScaled, painted: [...painted] };
    },
  };
}

export function checkPainters(module, numRuns) {
  const before = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D };
  Object.assign(globalThis, { OffscreenCanvas: FakeCanvas, Path2D: FakePath });
  const seen = {};
  try {
    fc.assert(
      fc.property(
        fc.array(shape, { maxLength: 14 }),
        fc.array(operation, { maxLength: 20 }),
        (shapes, operations) => {
          const scene = {
            schema: 2,
            width: 200,
            height: 120,
            shapes: Object.fromEntries(shapes.map((one) => [one.id, one])),
          };
          const boards = [inJavaScript(scene), inTheModule(module, scene)].map(onACanvas);
          for (const operation of [["first"], ...operations]) {
            if (operation[0] !== "first") {
              for (const board of boards) {
                try {
                  board.perform(operation);
                } catch {
                  // Both refuse it: `checkStores` compares that
                }
              }
            }
            const [js, wasm] = boards.map((board) => board.shows());
            assert.deepStrictEqual(wasm, js, `after ${JSON.stringify(operation).slice(0, 300)}`);
            for (const note of js.painted) {
              const [name] = JSON.parse(note);
              seen[name] = (seen[name] ?? 0) + 1;
            }
            seen.scaled = (seen.scaled ?? 0) + js.isScaled;
          }
        },
      ),
      { numRuns, seed: Number(process.env.PATH2DRAW_SEED ?? 275) },
    );
  } finally {
    Object.assign(globalThis, before);
  }
  if (process.env.PATH2DRAW_SEEN) console.log(seen);
}

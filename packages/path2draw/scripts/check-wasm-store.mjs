// Does the same to the store in JavaScript and to the one in the module, and compares after each
// operation: the drawing, what is told, what is thrown and what can be undone.
import assert from "node:assert/strict";
import fc from "fast-check";
import { sceneFromData, sceneToData, withPathsOnly } from "../src/core/data.ts";
import { createSceneStore } from "../src/core/memory-store.ts";
import { DrawingModule } from "../src/wasm/module.ts";
import { createWasmStore } from "../src/wasm/store.ts";

const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
const WEIRD = [
  undefined,
  null,
  true,
  false,
  0,
  -1,
  1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "",
  "a",
  "fade",
  "stroke",
  "\ud800é😀",
  "é".repeat(200),
  "é".repeat(201),
  [],
  [1, 2],
  [1, 2, 3],
  [1, -2],
  [1, Number.NaN],
  ["a", "a"],
  ["a", 1],
  {},
  { type: "fade" },
  { type: "mosaic", duration: 1 },
  { g1: 1 },
  new Date(0),
  () => 1,
  `${IMAGE}=`,
  `${IMAGE}==`,
  "data:image/svg+xml;base64,AAAA",
  Array.from({ length: 33 }, (_, i) => `g${i}`),
];

const number = fc.integer({ min: -50, max: 50 }).map((n) => n / 2);
const positive = fc.integer({ min: 1, max: 50 }).map((n) => n / 2);
const id = fc.constantFrom("a", "a", "b", "12", "3");
const z = fc.constantFrom("1", "V", "Vz", "a", "a1", "zzz");
const record = (shape, options) => fc.record(shape, { ...options, noNullPrototype: true });
const some = (shape) => record(shape, { requiredKeys: [] });
const way = fc.constantFrom("in", "out", "in-out");
const timing = {
  delay: positive,
  repeat: fc.constantFrom("once", "loop", "alternate"),
  easing: fc.constantFrom("linear", "ease-in", "ease-out", "ease-in-out"),
};
const style = some({
  fillStyle: fc.constantFrom("red", "", undefined),
  fillRule: fc.constantFrom("nonzero", "evenodd"),
  strokeStyle: fc.constant("#123456"),
  lineWidth: positive,
  lineCap: fc.constantFrom("butt", "round", "square"),
  lineJoin: fc.constantFrom("bevel", "round", "miter"),
  miterLimit: positive,
  lineDash: fc.array(positive, { maxLength: 3 }),
  globalAlpha: fc.constantFrom(0, 0.5, 1),
  shadowColor: fc.constant("blue"),
  shadowBlur: positive,
  shadowOffsetX: number,
  blur: positive,
});
const motion = (d) =>
  fc
    .tuple(
      fc.oneof(
        record({ type: fc.constant("move"), x: number, y: number }),
        record({ type: fc.constant("rotate"), turns: number }),
        record({ type: fc.constant("scale"), scale: positive }),
        record({ type: fc.constant("fade"), to: way, stay: positive }),
        record({ type: fc.constant("blink") }),
        record({ type: fc.constant("draw"), order: fc.constant("together") }),
        record({ type: fc.constant("morph"), ...d }),
      ),
      record({ duration: positive, ...timing }, { requiredKeys: ["duration"] }),
    )
    .map(([kind, rest]) => ({ ...kind, ...rest }));
const filter = record({ duration: positive, amount: positive, to: way, ...timing }).map((one) => [
  { type: "glitch", ...one },
]);
const ofGroups = (one) =>
  fc.dictionary(fc.constantFrom("g1", "g2"), one, { minKeys: 1, noNullPrototype: true });
const base = {
  id,
  z,
  style,
  transform: fc.constantFrom([1, 0, 0, 1, 5, 6], [2, 1, 0, 1, 0, 0]),
  hidden: fc.constant(true),
  locked: fc.constant(true),
};
const text = record({
  value: fc.constantFrom("hi", "日本\n語", "\udc00"),
  size: positive,
  family: fc.constantFrom("serif", "monospace"),
});
const image = record(
  { src: fc.constant(IMAGE), width: positive, height: positive, sepia: fc.constant(0.5) },
  { requiredKeys: ["src", "width", "height"] },
);
const needed = ["id", "z", "style", "type"];
const path = record(
  {
    ...base,
    type: fc.constant("path"),
    d: fc.constantFrom("M0 0L10 10", "", "M1 2C3 4 5 6 7 8x"),
    text,
    groups: fc.constant(["g1", "g2"]),
    motion: motion({ d: fc.constant("M0 0H9") }),
    groupMotions: ofGroups(motion({})),
    filter,
    groupFilters: ofGroups(filter),
  },
  { requiredKeys: [...needed, "d", "groups"] },
);
const points = fc
  .array(fc.tuple(number, number), { minLength: 1, maxLength: 8 })
  .map((list) => list.flat());
const stroke = fc
  .tuple(
    record(
      { ...base, type: fc.constant("stroke"), points },
      { requiredKeys: [...needed, "points"] },
    ),
    fc.boolean(),
  )
  .map(([shape, pressed]) =>
    pressed ? { ...shape, pressures: shape.points.filter((_, i) => i % 2).map(Math.abs) } : shape,
  );
const picture = record({ ...base, type: fc.constant("path"), d: fc.constant("M0 0"), image });

/** `value` with one thing in it changed to something that is seldom right */
function spoil(value, [where, weird, name]) {
  if (typeof value !== "object" || value === null) return weird;
  const keys = Object.keys(value);
  const [at, ...rest] = where;
  if (at === undefined || keys.length === 0 || Array.isArray(value)) return weird;
  if (at === 0) return { ...value, [name]: weird };
  const key = keys[at % keys.length];
  const next = { ...value, [key]: spoil(value[key], [rest, weird, name]) };
  if (at % 7 === 0) delete next[key];
  return next;
}
const fault = fc.tuple(
  fc.array(fc.nat(40), { minLength: 1, maxLength: 4 }),
  fc.constantFrom(...WEIRD),
  fc.constantFrom("x", "infinite", "d", "text", "image", "points", "groups", "é"),
);
const perhapsBad = (value) =>
  fc.oneof(
    { weight: 4, arbitrary: value },
    fc.tuple(value, fault).map((both) => spoil(...both)),
  );

const shape = fc.oneof({ weight: 3, arbitrary: path }, { weight: 3, arbitrary: stroke }, picture);
const props = some({
  z,
  style,
  transform: fc.constantFrom(null, undefined, [1, 0, 0, 1, 2, 3]),
  d: fc.constant("M5 5L6 6"),
  hidden: fc.constantFrom(true, null),
  locked: fc.constantFrom(true, null),
  text,
  pressures: fc.constant(null),
});
const patch = perhapsBad(
  fc.oneof(
    { weight: 4, arbitrary: record({ op: fc.constant("put"), shape }) },
    { weight: 3, arbitrary: record({ op: fc.constant("update"), id, props }) },
    record({ op: fc.constant("delete"), id }),
  ),
);
const numbers = fc.oneof(points, points, fc.constantFrom([], [1], [1, Number.NaN], [-1], [0.5]));
const patches = fc.array(patch, { maxLength: 4 });
const does = (name, given = fc.constant(undefined)) => fc.tuple(fc.constant(name), given);
const operation = fc.oneof(
  { weight: 5, arbitrary: does("apply", patches) },
  { weight: 3, arbitrary: does("applyAsOwnStep", patches) },
  {
    weight: 3,
    arbitrary: does("appendPoints", fc.tuple(id, numbers, fc.option(numbers, { nil: undefined }))),
  },
  { weight: 2, arbitrary: does("beginStep") },
  { weight: 2, arbitrary: does("commit") },
  does("cancel"),
  { weight: 2, arbitrary: does("undo") },
  { weight: 2, arbitrary: does("redo") },
  {
    weight: 3,
    arbitrary: does(
      "writeOutsideHistory",
      fc.array(fc.tuple(id, fc.oneof(fc.constant("remove"), fc.constant("same"), shape)), {
        maxLength: 3,
      }),
    ),
  },
);

const SIZES = [
  { width: 30, height: 20 },
  { width: 30, height: 20, background: "red" },
];
const drawing = fc
  .tuple(
    fc.constantFrom(...SIZES, { infinite: true }),
    fc.constantFrom(1, 2, 2, 2, 3, 2.5),
    fc.array(shape, { maxLength: 4 }),
  )
  .map(([size, schema, shapes]) => ({
    schema,
    ...size,
    shapes: Object.fromEntries(shapes.map((one) => [one.id, one])),
  }));

/** What the work gives, or what it throws */
function outcomeOf(work) {
  try {
    return { gives: work() };
  } catch (error) {
    return { throws: error.name, message: error.message, issues: error.issues };
  }
}

function perform(store, steps, [name, given]) {
  switch (name) {
    case "appendPoints":
      return store.appendPoints(...given);
    case "beginStep":
      steps.push(store.beginStep());
      return undefined;
    case "commit":
    case "cancel":
      // A step that is closed already is closed again now and then
      return steps.at(-1)?.[name]();
    case "writeOutsideHistory": {
      const { shapes } = store.getScene();
      const changes = given.map(([id, what]) => {
        if (what === "remove") return [id, null];
        return [id, what === "same" ? (shapes[id] ?? null) : { ...what, id }];
      });
      return store.writeOutsideHistory(Object.fromEntries(changes));
    }
    default:
      return store[name](given);
  }
}

function told(store) {
  let times = 0;
  store.onChange(() => times++);
  return () => times;
}

const stateOf = (store, times) => {
  const scene = store.getScene();
  const { width, height, background, shapes } = scene;
  const order = Object.keys(shapes);
  return { width, height, background, shapes, order, times: times(), ...canTravel(store) };
};
const canTravel = ({ canUndo, canRedo }) => ({ canUndo, canRedo });

export async function checkStores(module, numRuns) {
  const runs = { numRuns, seed: 275 };
  fc.assert(
    fc.property(perhapsBad(drawing), (data) => {
      const open = [
        () => createSceneStore(withPathsOnly(sceneFromData(data))),
        () => createWasmStore(new DrawingModule(module), data, {}, true),
      ];
      const [js, wasm] = open.map((create) => outcomeOf(() => stateOf(create(), () => 0)));
      assert.deepStrictEqual(wasm, js);
    }),
    runs,
  );
  fc.assert(
    fc.property(
      drawing.filter(({ schema }) => schema === 2),
      fc.constantFrom(0, 1, 3, 200),
      fc.array(operation, { maxLength: 25 }),
      (data, historyLimit, operations) => {
        const open = outcomeOf(() => sceneFromData(data));
        if (open.throws) return;
        const js = createSceneStore(open.gives, { historyLimit });
        const wasm = createWasmStore(new DrawingModule(module), sceneToData(open.gives), {
          historyLimit,
        });
        const times = [told(js), told(wasm)];
        const steps = [[], []];
        let isOrderSame = true;
        for (const operation of operations) {
          const before = wasm.getScene().shapes;
          const outcomes = [js, wasm].map((store, i) =>
            outcomeOf(() => perform(store, steps[i], operation)),
          );
          assert.deepStrictEqual(outcomes[1], outcomes[0], JSON.stringify(operation));
          // An id that is written into several versions of the history has one place in the order of
          // the ids here, and one for each version in JavaScript. No drawing shows that order
          isOrderSame &&= !["writeOutsideHistory", "applyAsOwnStep"].includes(operation[0]);
          const states = [stateOf(js, times[0]), stateOf(wasm, times[1])];
          if (!isOrderSame) for (const { order } of states) order.sort();
          assert.deepStrictEqual(states[1], states[0]);
          if (outcomes[1].throws) assert.equal(wasm.getScene().shapes, before);
        }
      },
    ),
    runs,
  );
  checkManyIds(module);
  for (const historyLimit of [-1, Number.NaN, 0.5]) {
    const open = () =>
      createWasmStore(
        new DrawingModule(module),
        { schema: 2, infinite: true, shapes: {} },
        { historyLimit },
      );
    assert.throws(open, RangeError);
  }
  await checkRestart(module);
}

/** A function that stops halfway: the drawing goes on in a new module */
async function checkRestart(module) {
  const drawing = new DrawingModule(module);
  const long = `data:image/png;base64,${"A".repeat(200_000)}`;
  const shape = (id, over) => ({ type: "path", id, z: "V", style: {}, d: "M0 0L9 9", ...over });
  const shapes = {
    b: shape("b"),
    a: shape("a", { image: { src: long, width: 1, height: 1 } }),
    c: shape("c", { text: { value: "é\ud800", size: 1, family: "serif" } }),
  };
  const data = { schema: 2, infinite: true, background: "red", shapes };
  const store = createWasmStore(drawing, data);
  store.apply({ op: "update", id: "b", props: { z: "W" } });
  const before = store.getScene();
  store.beginStep();
  store.apply({ op: "delete", id: "a" });
  const times = told(store);
  const stop = () =>
    drawing.exports.apply(
      drawing.send((to) => to.count(0xffffffff)),
      false,
    );
  assert.throws(stop, WebAssembly.RuntimeError);
  const after = store.getScene();
  assert.deepStrictEqual(after, before, "The drawing is as it was before the open step");
  assert.deepStrictEqual(Object.keys(after.shapes), ["b", "a", "c"]);
  await null;
  assert.equal(times(), 1);
  store.apply({ op: "delete", id: "a" });
  store.undo();
  assert.deepStrictEqual(store.getScene(), before);
}

/** Ids that come and go for long: the module uses their numbers again once no version has them */
function checkManyIds(module) {
  const store = createWasmStore(
    new DrawingModule(module),
    { schema: 2, ...SIZES[0], shapes: {} },
    { historyLimit: 3 },
  );
  const put = (id) => ({
    op: "put",
    shape: { type: "path", id, z: "V", style: {}, d: "M0 0L9 9" },
  });
  store.apply(put("first"));
  const ids = () => Object.keys(store.getScene().shapes);
  for (let i = 0; i < 3000; i++) {
    store.apply([put(`n${i}`), { op: "delete", id: `n${i - 2}` }]);
    // JavaScript sees some of the versions, and so some of the ids that lose their number
    if (i % 7 === 0) ids();
  }
  assert.deepStrictEqual(ids(), ["first", "n2998", "n2999"]);
  for (let i = 0; i < 4; i++) store.undo();
  assert.deepStrictEqual(ids(), ["first", "n2996", "n2995"].sort());
}

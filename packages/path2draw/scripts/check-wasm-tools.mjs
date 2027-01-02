// Uses the tools of the module on random drawings, and compares with what came out before: where a shape
// is hit, what an eraser leaves, what is selected and dragged, how paths change when their points do, and
// what an app writes with update, group, ungroup, duplicate, remove and alignShapes.
import fc from "fast-check";
import { DrawingModule } from "../src/wasm/module.ts";
import { createWasmStore } from "../src/wasm/store.ts";
import { checkAnswers } from "./check-wasm-answers.mjs";

/** Random numbers, shapes and drawings, which are the same for the same seed */
function randomFrom(seed) {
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
  return { random, one, maybe, number, numbers, few, shape, scene };
}
const given = (make) => fc.nat().map((seed) => make(randomFrom(seed)));
const pairOf = ({ number }) => [number(), number()];
const pointOf = ({ number }) => ({ x: number(), y: number() });
const openData = (shapes) => ({ schema: 2, infinite: true, shapes });

const hits = given((from) => {
  const { number, one } = from;
  const shape = from.shape();
  const [a, b, c, d, e, f] = shape.transform ?? [1, 0, 0, 1, 0, 0];
  const points = Array.from({ length: 20 }, () => {
    const [x, y] = [number() * 1.4 - 20, number() * 1.4 - 20];
    return [a * x + c * y + e, b * x + d * y + f, one([0, 0, 4, 16])];
  });
  return { shape, points };
});

const erased = given((from) => {
  const { random, one, few, number } = from;
  return {
    shapes: from.scene(),
    isPart: random() < 0.7,
    radius: one([2, 8, 20]),
    way: [0, ...few(6, number)].map(() => pairOf(from)),
  };
});

/** With names in their order in the place of ids that are new */
function withNames(value, known) {
  const names = new Map();
  const text = JSON.stringify(value).replace(/[0-9A-Za-z]{21}/g, (id) => {
    if (!known.has(id) && !names.has(id)) names.set(id, `new${names.size}`);
    return names.get(id) ?? id;
  });
  return JSON.parse(text);
}
/** From the lowest. New ids are others each time, and so is the order of shapes with the same z */
const sorted = (shapes, known) =>
  Object.values(shapes)
    .map((shape) =>
      JSON.stringify(shape, (key, one) => (key === "id" && !known.has(one) ? "" : one)),
    )
    .sort();

function erase(module, { shapes, isPart, radius, way }) {
  const store = createWasmStore(new DrawingModule(module), openData(shapes));
  const known = new Set(Object.keys(shapes));
  const erasing = store.inModule.erase(radius, isPart, []);
  const shown = way.map(
    (place) => erasing.to(...place) && sorted(store.inModule.shown().shapes, known),
  );
  erasing.end();
  return { shown, left: sorted(store.getScene().shapes, known) };
}

const arranged = given((from) => {
  const { random, one } = from;
  const shapes = Object.fromEntries(
    Object.entries(from.scene()).map(([id, { motion, ...made }]) => {
      const most = made.type === "path" ? 4 : 1;
      const groups = ["g", "h", "i"].slice(0, Math.floor(random() * most));
      if (groups.length > 1 && random() < 0.5) groups[groups.length - 1] = "j";
      return [id, { ...made, ...(groups.length && { groups }) }];
    }),
  );
  const all = Object.keys(shapes);
  const changed = one(all);
  return {
    shapes,
    ids: random() < 0.2 ? all : all.filter(() => random() < 0.5),
    first: pointOf(from),
    to: pointOf(from),
    units: one([0.5, 1, 3]),
    tolerance: one([0, 4, 16]),
    isSecond: random() < 0.5,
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
});

function arrange(module, plan) {
  const { ids, first, to, units, tolerance, isSecond, handle, pinch, snaps, other } = plan;
  const store = createWasmStore(new DrawingModule(module), openData(plan.shapes));
  const { inModule } = store;
  const arranger = inModule.arranger(ids);
  const has = { resize: true, rotate: true };
  const found = {
    frames: inModule.frames(ids, units),
    pressed: arranger.pressed(first, tolerance, isSecond),
    touched: arranger.touchedBy(first, to),
    grabbed: arranger.grabbed(first, 30 * units, units, has),
  };
  const drag = pinch
    ? arranger.pinch(ids, [first, to], units)
    : arranger.drag(ids, first, units, handle);
  if (!drag) return found;
  const way = pinch ? [pinch, 0, false] : [to.x, to.y, snaps];
  drag.to(...way);
  const shown = Object.values(inModule.shown().shapes).map(({ transform }) => transform ?? null);
  const framesOfDraft = inModule.frames(ids, units);
  store.apply(other);
  const before = store.getScene().shapes;
  drag.end(...way);
  const written = Object.values(store.getScene().shapes).filter((one) => before[one.id] !== one);
  return { ...found, shown, framesOfDraft, written };
}

const paths = given((from) => {
  const { random, one, few, number, numbers } = from;
  const simple = () =>
    `M${numbers(2)}${few(5, () => one([`L${numbers(2)}`, `C${numbers(6)}`, `Q${numbers(4)}`])).join("")}`;
  const shape = from.shape();
  const corners = [...pairOf(from), ...pairOf(from)];
  const size = one([0, 0.5, 3, 20]);
  return {
    shape,
    // In the place of the path: one that has points, or one with the handles of a box
    other: random() < 0.7 && one(["ellipse", "roundRect", "box", simple(), `${simple()}Z`]),
    units: one([0.5, 1, 3]),
    by: random() < 0.2 ? [0, 9] : [number() - 50, number() - 50],
    t: random(),
    place: pairOf(from),
    corners,
    points: few(12, () => pairOf(from)).flat(),
    isClosed: random() < 0.5,
    size,
  };
});

function changePath(all, { shape, other, units, by, t, place, corners, points, isClosed, size }) {
  const [x, y] = corners;
  const made = {
    ellipse: () => all.ellipse(...corners),
    roundRect: () => all.roundRect(...corners, size),
    box: () => all.lines([0, 0, x, 0, x, y, 0, y], true),
  };
  const d = other && shape.type === "path" ? (made[other]?.() ?? other) : shape.d;
  const handles = all.handlesOf({ ...shape, d }, units);
  const places = handles ? Array.from({ length: handles.spots.length / 2 }, (_, i) => i) : [];
  const { curve, addRemove } = handles ?? {};
  const segments = [...(curve?.segments.keys() ?? [])];
  return {
    spots: handles?.spots,
    places: [handles?.edgeFrom, handles?.radiusAt, addRemove?.closed],
    segments: curve?.segments,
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
      all.fitted(points, 0, 2 * (size || 0.5)),
      all.ellipse(...corners),
      all.roundRect(...corners, size),
    ],
  };
}

const written = given((from) => {
  const { random, one, maybe, few, number, numbers } = from;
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
  const shapes = Object.fromEntries(
    Object.entries(from.scene()).map(([id, { motion: _, ...made }]) => {
      const groups = groupsOfOne();
      const more = made.type === "path" && {
        ...(groups.length && { groups }),
        ...extras(groups),
      };
      return [id, { ...made, ...more, ...(sameZ && { z: one(["V", "W"]) }) }];
    }),
  );
  // Not with a random comparison: what that gives depends on the version of Node
  const shuffled = (all) =>
    all
      .map((value) => ({ value, at: random() }))
      .sort((a, b) => a.at - b.at)
      .map(({ value }) => value);
  const names = [...Object.keys(shapes), "g", "h", "i", "j", "none"];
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
  const plans = Array.from({ length: 6 }, () => ({
    how: one([
      ...["update", "update", "update", "group", "group", "ungroup", "duplicate", "remove"],
      ...["align", "align", "undo", "shapeIds"],
    ]),
    ids: shuffled(names.filter(() => random() < 0.4)),
    items: few(4, item),
    by: one([
      [0, 0],
      [1, -3],
    ]),
    // Of `align`: an axis, and a place along it or none
    along: one([
      [0, 0],
      [0, 0.5],
      [1, 1],
      [0, undefined],
      [1, undefined],
    ]),
  }));
  return { shapes, plans };
});

function write(module, { shapes, plans }) {
  const store = createWasmStore(new DrawingModule(module), openData(shapes));
  const { inModule } = store;
  const known = new Set(Object.keys(shapes));
  const answers = [];
  for (const { how, ids, items, by, along } of plans) {
    let gives;
    try {
      if (how === "undo") store.undo();
      else if (how === "update") gives = inModule.update(items, true);
      else if (how === "shapeIds") gives = inModule.shapeIds(ids, true);
      else gives = inModule.regroup(how, ids, ...(how === "align" ? along : by));
    } catch (error) {
      gives = [error.name, error.message, error.issues];
    }
    const { shapes: after } = store.getScene();
    answers.push(withNames({ gives: gives ?? null, shapes: Object.values(after) }, known));
    if (Object.keys(after).some((id) => !known.has(id))) break;
  }
  return answers;
}

export async function checkTools(module, runs) {
  const drawing = new DrawingModule(module);
  const answers = "path2draw/tests/answers";
  await checkAnswers(`${answers}/hits`, hits, runs, ({ shape, points }) =>
    points.map((point) => drawing.isHit(shape, ...point)),
  );
  await checkAnswers(`${answers}/erased`, erased, runs, (one) => erase(module, one));
  await checkAnswers(`${answers}/arranged`, arranged, runs, (one) => arrange(module, one));
  const { inModule } = createWasmStore(new DrawingModule(module), openData({}));
  await checkAnswers(`${answers}/points`, paths, runs, (one) => changePath(inModule.paths, one));
  await checkAnswers(`${answers}/written`, written, runs, (one) => write(module, one));
}

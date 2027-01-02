// Plays the same drawings with the motions in JavaScript and with those in the module, and compares
// what is drawn at a time, and what a box selects while the shapes move.
import assert from "node:assert/strict";
import fc from "fast-check";
import { frameOf, liveFrameOf, motionsIn, seenIn } from "../src/animate/frame.ts";
import { sceneToData } from "../src/core/data.ts";
import { asSeen, unseenIds } from "../src/core/morph-pairs.ts";
import { sortedShapes } from "../src/core/patch.ts";
import { arrangerIn } from "../src/pointer/arrange.ts";
import { DrawingModule } from "../src/wasm/module.ts";
import { createWasmStore } from "../src/wasm/store.ts";
import { FakeCanvas, FakePath } from "./check-wasm-canvas.mjs";

export const record = (shape, requiredKeys) =>
  fc.record(shape, { requiredKeys, noNullPrototype: true });
export const GROUPS = ["g", "h", "i"];
const seconds = fc.constantFrom(0.1, 0.5, 1, 1.3, 4);
const offset = fc.constantFrom(0, -30, 7.5, 120);
const path = fc.constantFrom(
  "M0 0H40V30H0Z",
  "M0 0L50 10",
  "M3 4C60 5 9 80 30 30Q50 60 70 10",
  "M0 50A50 50 0 0 1 100 50A50 50 0 0 1 0 50Z",
  "M0 0H60V60H0ZM10 10V50H50V10ZM80 0L90 30L70 20",
  "M5 5L5 5",
  "M1 1",
  "",
);
const motion = fc
  .tuple(
    record(
      {
        duration: seconds,
        delay: fc.constantFrom(0, 0.25, 2),
        repeat: fc.constantFrom("once", "loop", "alternate"),
        easing: fc.constantFrom("linear", "ease-in", "ease-out", "ease-in-out"),
      },
      ["duration"],
    ),
    fc.constantFrom(
      {},
      {},
      { to: "in" },
      { to: "out" },
      { to: "in-out" },
      { to: "in-out", stay: 2 },
    ),
    fc.oneof(
      fc.record({ type: fc.constant("move"), x: offset, y: offset }),
      fc.record({ type: fc.constant("rotate"), turns: fc.constantFrom(1, -0.25) }),
      fc.record({ type: fc.constant("scale"), scale: fc.constantFrom(0, 0.5, 3) }),
      fc.constant({ type: "blink" }),
      fc.constant({ type: "fade", to: "in" }),
      record({ type: fc.constant("draw"), order: fc.constant("together") }, ["type"]),
      fc.record({ type: fc.constant("morph"), d: path }),
    ),
  )
  .map(([times, to, own]) => {
    return { ...times, ...own, ...(["fade", "draw", "morph"].includes(own.type) && to) };
  });
const filter = record(
  {
    type: fc.constantFrom("glitch", "mosaic"),
    duration: seconds,
    amount: fc.constantFrom(3, 12, 40),
    delay: fc.constantFrom(0, 0.5),
    repeat: fc.constantFrom("once", "loop", "alternate"),
    to: fc.constantFrom("in", "out", "in-out"),
  },
  ["type", "duration"],
);
const filters = fc.uniqueArray(filter, {
  minLength: 1,
  maxLength: 2,
  selector: ({ type }) => type,
});
const ofGroup = (one) => (one.d === undefined ? one : { ...one, d: undefined });
const groups = fc
  .tuple(
    fc.shuffledSubarray(GROUPS, { minLength: 1 }),
    fc.option(fc.array(motion, { minLength: 3, maxLength: 3 })),
    fc.option(filters),
  )
  .map(([ids, motions, filters]) => ({
    groups: ids,
    ...(motions && {
      groupMotions: Object.fromEntries(
        ids.map((id, i) => [id, JSON.parse(JSON.stringify(ofGroup(motions[i])))]),
      ),
    }),
    ...(filters && { groupFilters: { [ids[0]]: filters } }),
  }));
export const shape = fc
  .tuple(
    record(
      {
        z: fc.constantFrom("1", "3", "5", "V", "a"),
        style: record({
          fillStyle: fc.constantFrom("red", "#12345678", "rgb(1, 2, 3)", "rgba(9,8,7,50%)"),
          strokeStyle: fc.constantFrom("blue", "#abc"),
          lineWidth: fc.constantFrom(0.5, 3, 12),
          lineCap: fc.constantFrom("butt", "round", "square"),
          globalAlpha: fc.constantFrom(0, 0.5),
          shadowColor: fc.constant("black"),
          shadowBlur: fc.constant(7),
          blur: fc.constantFrom(0, 4),
        }),
        transform: fc.constantFrom(
          [1, 0, 0, 1, 30.3, 40.7],
          [0.5, 1, -1, 0.5, 9.37, 0.21],
          [-1, 0, 0, 2, 50.1, 7.9],
        ),
        hidden: fc.constant(true),
        motion,
        filter: filters,
      },
      ["z", "style"],
    ),
    fc.oneof(
      { weight: 6, arbitrary: path.map((d) => ({ d })) },
      fc.constantFrom(
        { d: "M0 0H40V12H0Z", text: { value: "ab \r\nあい\n\n c", size: 12, family: "serif" } },
        {
          d: "M0 0H40V30H0Z",
          image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
        },
      ),
    ),
    fc.option(groups, { freq: 2 }),
  )
  .map(([base, own, groups]) => ({ type: "path", ...base, ...own, ...groups }))
  .filter(({ motion, text, image }) => motion?.type !== "morph" || !(text || image));

const time = fc.double({ min: 0, max: 12, noNaN: true });
const held = fc.uniqueArray(fc.constantFrom("s0", "s1", "s2", "s3"), { maxLength: 2 });
const moment = fc.record({ seconds: time, held });
const only = fc.option(fc.constantFrom("s0", "s1", ...GROUPS), { nil: undefined, freq: 2 });

const NUMBER = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
/** The same, but for the last digits of the numbers, also of those in texts */
export function isNear(a, b, by = 0) {
  if (typeof a === "number" && typeof b === "number") {
    return Object.is(a, b) || Math.abs(a - b) <= by + 1e-6 * Math.max(1, Math.abs(a));
  }
  if (typeof a === "string" && typeof b === "string") {
    const [one, other] = [a, b].map((text) => (text.match(NUMBER) ?? []).map(Number));
    const last = a.startsWith("rgb") ? 1 : 0.0011;
    return (
      a.replace(NUMBER, "0") === b.replace(NUMBER, "0") &&
      one.every((n, i) => Math.abs(n - other[i]) <= last)
    );
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return a === b;
  const keys = [a, b].map((one) => Object.keys(one).filter((key) => one[key] !== undefined));
  return (
    keys[0].length === keys[1].length &&
    keys[0].every(
      // A picture for a filter begins and ends at whole pixels, and has whole blocks
      (key) => key in b && isNear(a[key], b[key], key === "box" ? 1 + (a.stage?.blocks ?? 0) : by),
    )
  );
}
/** Only what is drawn of a shape: the morph of a group is in another place in JavaScript */
function drawn(node) {
  if (node.inside) {
    const { inside, stages, ...rest } = node;
    const own = stages?.map(({ stage, box }) => ({
      box,
      stage: stage.copies
        ? stage.copies.map(({ dx, color, opacity = 1, band }) => ({ dx, color, opacity, band }))
        : stage,
    }));
    return { ...rest, own, inside: inside.map(drawn) };
  }
  const { id, d, style, transform } = node.shape;
  const clip = node.part?.clip
    .filter(({ width }) => width > 1e-6)
    .map(({ x, y, width, height }) => ({ x, y, width, height }));
  return { matrix: node.matrix, line: node.part?.d, clip, id, d, style, transform };
}

export function checkMotions(wasm, numRuns) {
  const before = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D };
  Object.assign(globalThis, { OffscreenCanvas: FakeCanvas, Path2D: FakePath });
  const same = (what, ours, theirs) => {
    if (!isNear(ours, theirs)) assert.deepEqual(theirs, ours, what);
  };
  const nodes = (all) => all.map(drawn);
  const counts = { shapes: 0, moved: 0, parts: 0, layers: 0, selected: 0 };
  const count = (all) => {
    for (const node of all) {
      if (node.inside) {
        counts.layers++;
        count(node.inside);
      } else {
        counts.shapes++;
        counts.moved += node.matrix[4] || node.matrix[0] !== 1 ? 1 : 0;
        counts.parts += node.line === undefined ? 0 : 1;
      }
    }
  };
  try {
    fc.assert(
      fc.property(
        fc.array(shape, { minLength: 1, maxLength: 7 }),
        fc.array(
          fc.record({
            seconds: time,
            loop: fc.boolean(),
            only,
            live: fc.option(moment),
            before: fc.option(moment),
            box: fc.tuple(offset, offset, offset, offset),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (shapes, times) => {
          const ids = shapes.map((one, i) => [`s${i}`, { id: `s${i}`, ...one }]);
          const scene = { schema: 2, width: 200, height: 120, shapes: Object.fromEntries(ids) };
          const store = createWasmStore(new DrawingModule(wasm), sceneToData(scene));
          const { inModule } = store;
          const ours = motionsIn(() => scene);
          for (const { live: moment, before, box, ...playing } of times) {
            const live = moment ?? undefined;
            same("times", ours.times(playing.only), inModule.motions.times(playing.only));
            if (live) {
              const [a, b] = [ours, inModule.motions].map(
                (motions) => motions.times(undefined, live.held).isMoving,
              );
              assert.equal(b, a, "isMoving");
            }
            const beside = playing.only === undefined ? undefined : live;
            const frame = nodes(frameOf(scene, playing, beside));
            count(frame);
            same("frame", frame, nodes(inModule.motions.frame(playing, beside)));
            if (!live) continue;
            const moments = before ? [live, before] : [live];
            inModule.follow(() => moments);
            const seen = sortedShapes(asSeen(scene, live.held));
            const painted = liveFrameOf(scene, seen, live);
            const canvas = new FakeCanvas(200, 120);
            const view = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };
            const given = { at: [1, 1, 0, 0], view, selected: live.held, isSharp: false };
            let theirs;
            const images = { get: ({ src }) => src };
            inModule.draw(canvas.getContext("2d"), given, { images }, (_, all) => {
              theirs = all;
            });
            if (painted) same("live", nodes(painted), nodes(theirs));
            const [left, top, width, height] = box;
            const corners = [
              { x: left, y: top },
              { x: left + width, y: top + height },
            ];
            const unseen = unseenIds(scene.shapes, live.held);
            const env = {
              store: { getScene: () => scene },
              seen: (shape) => (unseen.has(shape.id) ? undefined : seenIn(scene, shape, moments)),
              selection: () => live.held,
            };
            const selected = arrangerIn(env).touchedBy(...corners);
            counts.selected += selected.length;
            same("touchedBy", selected, inModule.arranger(live.held).touchedBy(...corners));
            inModule.follow(() => []);
          }
        },
      ),
      { numRuns },
    );
  } finally {
    Object.assign(globalThis, before);
  }
  return counts;
}

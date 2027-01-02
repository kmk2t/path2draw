// Plays random drawings, and compares what is drawn at a time, and what a box selects while the shapes
// move, with what it was before.
import fc from "fast-check";
import { DrawingModule } from "../src/wasm/module.ts";
import { createWasmStore } from "../src/wasm/store.ts";
import { checkAnswers } from "./check-wasm-answers.mjs";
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

const played = fc.record({
  seconds: time,
  loop: fc.boolean(),
  only,
  live: fc.option(moment),
  before: fc.option(moment),
  box: fc.tuple(offset, offset, offset, offset),
});

export async function checkMotions(wasm, runs) {
  const before = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D };
  Object.assign(globalThis, { OffscreenCanvas: FakeCanvas, Path2D: FakePath });
  const given = fc.tuple(
    fc.array(shape, { minLength: 1, maxLength: 7 }),
    fc.array(played, { minLength: 1, maxLength: 4 }),
  );
  /** What is at each of the times */
  const answersOf = ([shapes, times]) => {
    const ids = shapes.map((one, i) => [`s${i}`, { id: `s${i}`, ...one }]);
    const data = { schema: 2, width: 200, height: 120, shapes: Object.fromEntries(ids) };
    const { inModule } = createWasmStore(new DrawingModule(wasm), data);
    return times.map(({ live, before, box, ...playing }) => {
      const beside = playing.only === undefined || !live ? undefined : live;
      const times = inModule.motions.times(playing.only);
      const frame = inModule.motions.frame(playing, beside);
      if (!live) return { times, frame };
      const { isMoving } = inModule.motions.times(undefined, live.held);
      inModule.follow(() => (before ? [live, before] : [live]));
      const canvas = new FakeCanvas(200, 120);
      const view = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };
      const given = { at: [1, 1, 0, 0], view, selected: live.held, isSharp: false };
      let painted;
      const images = { get: ({ src }) => src };
      inModule.draw(canvas.getContext("2d"), given, { images }, (_, all) => {
        painted = all;
      });
      const [left, top, width, height] = box;
      const corners = [
        { x: left, y: top },
        { x: left + width, y: top + height },
      ];
      const touched = inModule.arranger(live.held).touchedBy(...corners);
      inModule.follow(() => []);
      return { times, frame, isMoving, painted, touched };
    });
  };
  try {
    await checkAnswers("path2draw/tests/answers/frames", given, runs, answersOf);
  } finally {
    Object.assign(globalThis, before);
  }
}

// Makes the SVG of the same drawings in JavaScript and in the module, at rest and as it plays, and
// compares the texts. The elements are made by both with a document that is only what this needs.
import assert from "node:assert/strict";
import fc from "fast-check";
import { svgMotionsOf } from "../src/animate/animated-svg.ts";
import { inPlace } from "../src/animate/morph-pair.ts";
import { sceneToData } from "../src/core/data.ts";
import { exportBox } from "../src/core/drawn-bounds.ts";
import { asSeen } from "../src/core/morph-pairs.ts";
import { sortedShapes } from "../src/core/patch.ts";
import { renderToSVG } from "../src/svg/render-svg.ts";
import { DrawingModule } from "../src/wasm/module.ts";
import { createWasmStore } from "../src/wasm/store.ts";
import { GROUPS, record, shape } from "./check-wasm-motions.mjs";

class FakeElement {
  parentNode = null;
  #attributes = new Map();
  #content = [];
  constructor(name) {
    this.name = name;
  }
  getAttribute(name) {
    return this.#attributes.get(name) ?? null;
  }
  setAttribute(name, value) {
    this.#attributes.set(name, value);
  }
  setAttributeNS(_, name, value) {
    this.setAttribute(name, value);
  }
  removeAttribute(name) {
    this.#attributes.delete(name);
  }
  appendChild(one) {
    one.parentNode = this;
    this.#content.push(one);
  }
  set textContent(text) {
    this.#content = [text];
  }
  cloneNode() {
    const one = new FakeElement(this.name);
    for (const [name, value] of this.#attributes) one.setAttribute(name, value);
    for (const inside of this.#content) {
      if (typeof inside === "string") one.textContent = inside;
      else one.appendChild(inside.cloneNode());
    }
    return one;
  }
  isEqualNode(other) {
    return `${this}` === `${other}`;
  }
  toString() {
    const attributes = [...this.#attributes].map(([name, value]) => ` ${name}=${value}`);
    return `<${this.name}${attributes.join("")}>\n${this.#content.join("")}</>\n`;
  }
}

const inThePlaceOfABrowser = {
  DOMParser: class {
    parseFromString() {
      return { createElementNS: (_, name) => new FakeElement(name) };
    }
  },
  XMLSerializer: class {
    serializeToString(one) {
      return `${one}`;
    }
  },
  document: {
    // Every color that only a browser reads is this one
    createElement: () => ({
      getContext: () => ({
        clearRect() {},
        fillRect() {},
        getImageData: () => ({ data: [12, 200, 90, 255] }),
      }),
    }),
  },
  CSS: {
    escape: (name) =>
      name
        .replace(/^-$|[^-\w\u0080-\uffff]/g, "\\$&")
        .replace(/^(-?)(\d)/, (_, dash, digit) => `${dash}\\3${digit} `),
  },
};

const colors = fc.constantFrom(
  ...["black", "#fff", "gray", "#123", "#ff000080", "yellow", "navy", "rgb(250, 240, 10)"],
  ...["rgba(20, 20, 30, 0.5)", "rgb(9 99 9 / 40%)", "hsl(3 50% 50%)", "Orange", "#eee", "none"],
);
const number = fc.constantFrom(0, 1, 0.5, 2.25, 12.3456789);
const more = record({
  fillStyle: colors,
  fillRule: fc.constant("evenodd"),
  strokeStyle: colors,
  lineDash: fc.constantFrom([], [4, 2], [1.5, 0, 3, 1]),
  lineDashOffset: number,
  miterLimit: fc.constantFrom(1, 7.5),
  lineJoin: fc.constantFrom("round", "bevel"),
  lineWidth: fc.constantFrom(0.25, 4),
  shadowColor: colors,
  shadowOffsetX: fc.constantFrom(-3, 4.5),
  blur: number,
});
const image = record({
  grayscale: fc.constantFrom(0, 0.3, 1),
  sepia: fc.constantFrom(0.4, 1),
  brightness: fc.constantFrom(0, 1, 2.5),
  contrast: fc.constantFrom(0.2, 1, 3),
});
const stroke = fc
  .array(fc.integer({ min: 0, max: 500 }), { minLength: 1, maxLength: 9 })
  .map((all) => ({ type: "stroke", points: [...all, ...all].map((n) => n / 7) }));
const strokeOrNot = fc.oneof(
  { weight: 5, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: stroke },
);
const ids = fc.uniqueArray(fc.constantFrom("a", "0", "-1", "-", "--2", "B-3", "1e5", "_"), {
  minLength: 7,
  maxLength: 7,
});
const drawing = fc
  .tuple(
    ids,
    fc.array(fc.tuple(shape, fc.option(more), image, strokeOrNot, fc.boolean()), { maxLength: 7 }),
    fc.boolean(),
    fc.option(colors, { nil: undefined }),
  )
  .map(([ids, all, isInfinite, background]) => {
    const shapes = all.map(([one, style, colors, points, isStill], i) => {
      let made = { ...one, id: ids[i], style: { ...one.style, ...style } };
      if (made.image) made.image = { ...made.image, ...colors };
      // At rest some drawings have nothing that moves
      if (isStill || points) for (const key of ["motion", "filter"]) delete made[key];
      if (points) {
        for (const key of ["d", "text", "image", "groups", "groupMotions", "groupFilters"])
          delete made[key];
        made = { ...made, ...points };
      }
      return [ids[i], made];
    });
    const size = isInfinite ? Number.POSITIVE_INFINITY : 200;
    const sheet = { schema: 2, width: size, height: size, ...(background && { background }) };
    return { ...sheet, shapes: Object.fromEntries(shapes) };
  })
  .filter(({ shapes }) => !GROUPS.some((id) => Object.hasOwn(shapes, id)));
const options = record({
  precision: fc.constantFrom(0, 2, 6, 13),
  theme: fc.constantFrom("light", "dark", "auto"),
  background: fc.boolean(),
});

const NUMBER = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
/** The same, but for the last digits. A box begins at whole units, and that of a mosaic has whole squares */
function isSame(a, b, precision = 6) {
  if (a === b) return true;
  if (a?.replace(NUMBER, "0") !== b?.replace(NUMBER, "0")) return false;
  const others = b.match(NUMBER);
  const last = Math.max(2e-3, 1.5 * 10 ** -precision);
  const isNear = (n, other) => Math.abs(n - other) <= last + 1e-9 * Math.abs(n);
  // Some colors look like a number that is too big for one
  return a.match(NUMBER).every((n, i) => n === others[i] || isNear(n, others[i]));
}

export function checkSVGs(wasm, numRuns) {
  const before = Object.keys(inThePlaceOfABrowser).map((name) => [name, globalThis[name]]);
  Object.assign(globalThis, inThePlaceOfABrowser);
  const counts = { atRest: 0, plays: 0, characters: 0, near: 0 };
  const same = (what, ours, theirs, precision) => {
    if (ours !== theirs) counts.near++;
    if (!isSame(ours, theirs, precision)) {
      assert.deepEqual(theirs?.split("\n"), ours?.split("\n"), what);
    }
    counts.characters += ours?.length ?? 0;
  };
  try {
    fc.assert(
      fc.property(drawing, options, fc.boolean(), (scene, options, loop) => {
        const { inModule } = createWasmStore(new DrawingModule(wasm), sceneToData(scene));
        const { precision } = options;
        same("at rest", renderToSVG(scene, options), inModule.svg(options), precision);
        const { box, shapes } = inModule.painter.atRest();
        const shown = sortedShapes(asSeen(scene));
        assert.deepEqual(
          shapes.map(({ id }) => id),
          shown.map(({ id }) => id),
          "the shapes of a picture",
        );
        same("the part of a picture", JSON.stringify(exportBox(scene)), JSON.stringify(box), 0);
        counts.atRest++;
        const played = inPlace(scene);
        const motions = svgMotionsOf(played, loop);
        const ours = motions && renderToSVG(played, options, motions);
        if (motions) counts.plays++;
        same("as it plays", ours, inModule.svg(options, loop), precision);
      }),
      { numRuns },
    );
  } finally {
    Object.assign(globalThis, Object.fromEntries(before));
  }
  return counts;
}

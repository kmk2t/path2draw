// Compares where the module says that a shape is hit with what the canvas of Chromium says, at random
// points of random shapes. Run it by hand after a change of `crates/path2draw/src/tools`:
// node scripts/build-wasm.mjs && node scripts/check-wasm-hit.mjs [shapes] [seed]
// A difference within half a unit of an edge does not count. About 1 in 30,000 of the others is
// one too: where a wide line turns sharply, the canvas is not exact.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "vite";
import { wasmFile } from "./build-wasm.mjs";

const [shapes = 3000, seed = 1] = process.argv.slice(2).map(Number);
const MOST_DIFFERENT = 1 / 10_000;

const src = resolve(import.meta.dirname, "../src");
// There is no such file
const entry = resolve(src, "check-wasm-hit.ts");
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
             export { DrawingModule } from "${src}/wasm/module.ts";`
          : null,
    },
  ],
  build: { write: false, minify: false, lib: { entry, formats: ["es"] } },
});

/** In the page */
async function compare({ code, wasm, shapes, seed }) {
  const blob = new Blob([code], { type: "text/javascript" });
  const { createHitTester, DrawingModule } = await import(URL.createObjectURL(blob));
  const bytes = Uint8Array.from(atob(wasm), (char) => char.charCodeAt(0));
  const drawing = new DrawingModule(new WebAssembly.Module(bytes));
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
  return { counts, different };
}

const demo = createRequire(resolve(import.meta.dirname, "../../../demo/package.json"));
const browser = await demo("playwright").chromium.launch();
try {
  const page = await browser.newPage();
  const wasm = readFileSync(wasmFile).toString("base64");
  const given = { code: output[0].code, wasm, shapes, seed };
  const { counts, different } = await page.evaluate(compare, given);
  for (const one of different) console.log(JSON.stringify(one));
  console.log(counts, `different: ${different.length}`);
  if (different.length > counts.points * MOST_DIFFERENT) process.exitCode = 1;
} finally {
  await browser.close();
}

// Traces the same pictures in JavaScript and in the module, and compares the shapes: every command
// and every digit of their paths.
import assert from "node:assert/strict";
import fc from "fast-check";
import { cutOut, traceShapes } from "../src/trace/tracer.ts";
import { cutOutInModule, traceInModule } from "../src/wasm/trace-module.ts";

const color = fc.tuple(...Array.from({ length: 3 }, () => fc.integer({ min: 0, max: 255 })));
const spot = fc.record({
  kind: fc.constantFrom("box", "disc", "ring", "line"),
  x: fc.double({ min: 0, max: 1, noNaN: true }),
  y: fc.double({ min: 0, max: 1, noNaN: true }),
  across: fc.double({ min: 0.01, max: 0.5, noNaN: true }),
  down: fc.double({ min: 0.01, max: 0.5, noNaN: true }),
  color,
});
const drawn = fc.record({
  width: fc.integer({ min: 1, max: 160 }),
  height: fc.integer({ min: 1, max: 160 }),
  paper: fc.record({
    color: fc.oneof(color, fc.constantFrom([255, 255, 255], [235, 230, 220], [20, 20, 30])),
    alpha: fc.constantFrom(255, 255, 255, 0, 120),
    shade: fc.constantFrom(0, 0, 0.3, 0.7),
    grain: fc.constantFrom(0, 0, 3, 12, 200),
  }),
  ink: fc.option(color),
  spots: fc.array(spot, { maxLength: 12 }),
  seed: fc.nat(),
  method: fc.constantFrom("areas", "photo", "lineart", "lineart", "cutout"),
  colors: fc.constantFrom(2, 2, 3, 5, 8, 16),
  detail: fc.constantFrom(0, 0.3, 0.5, 1),
  scale: fc.constantFrom(1, 1, 1.37),
});

/** How much of the pixel at (x, y) the spot covers */
function coverOf({ kind, x, y, across, down }, atX, atY, width, height) {
  const long = Math.max(width, height);
  const [dx, dy] = [atX - x * width, atY - y * height];
  const soft = (inside) => Math.max(0, Math.min(1, inside + 0.5));
  if (kind === "box") {
    return soft((across * long) / 2 - Math.abs(dx)) * soft((down * long) / 2 - Math.abs(dy));
  }
  if (kind === "line") {
    const turn = across * 12;
    const away = Math.abs(dx * Math.sin(turn) - dy * Math.cos(turn));
    return soft(1 + across * 3 - away) * soft(down * long - Math.hypot(dx, dy));
  }
  const inside = (across * long) / 2 - Math.hypot(dx, dy * (1 + down));
  return kind === "disc" ? soft(inside) : soft(Math.min(inside, 2 + down * 8 - inside));
}

export function pixelsOf({ width, height, paper, ink, spots, seed }) {
  const data = new Uint8ClampedArray(width * height * 4);
  let state = (seed % 2147483646) + 1;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647 - 0.5;
  };
  for (let at = 0; at < width * height; at++) {
    const [x, y] = [at % width, Math.floor(at / width)];
    const light = 1 - (paper.shade * (x + y)) / (width + height);
    const own = paper.color.map((c) => c * light);
    let alpha = paper.alpha;
    for (const spot of spots) {
      const cover = coverOf(spot, x + 0.5, y + 0.5, width, height);
      const of = ink ?? spot.color;
      for (let c = 0; c < 3; c++) own[c] += (of[c] - own[c]) * cover;
      alpha += (255 - alpha) * cover;
    }
    for (let c = 0; c < 3; c++) data[at * 4 + c] = own[c] + random() * paper.grain;
    data[at * 4 + 3] = alpha;
  }
  return { data, width, height };
}

export async function checkTraces(module, numRuns) {
  const made = { areas: 0, photo: 0, lineart: 0, cutout: 0 };
  await fc.assert(
    fc.asyncProperty(drawn, async (of) => {
      const { method, ...options } = of;
      const pictures = [pixelsOf(of), pixelsOf(of)];
      const [ours, theirs] =
        method === "cutout"
          ? [await cutOutInModule(module, pictures[0]), await cutOut(pictures[1])]
          : [
              await traceInModule(module, pictures[0], { method, ...options }),
              await traceShapes(pictures[1], { method, ...options }),
            ];
      assert.deepEqual(ours, theirs);
      made[method] += ours.length;
    }),
    { numRuns },
  );
  assert.ok(
    Object.values(made).every((count) => count > numRuns / 20),
    JSON.stringify(made),
  );
}

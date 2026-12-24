import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fittedPathData, penTolerance } from "../src/core/bezier.ts";

const HELLO =
  "M0 92C16 86 37 46 39 22C40 5 26 3 26 22C26 50 26 80 26 100C26 80 36 58 47 58C58 58 58 75 58 88" +
  "C58 97 64 101 72 97C84 91 98 76 96 66C94 54 78 56 78 76C78 94 92 102 106 96" +
  "C122 88 136 45 137 22C138 4 123 2 123 24C123 50 123 80 127 92C130 100 138 100 146 95" +
  "C162 87 176 45 177 22C178 4 163 2 163 24C163 50 163 80 167 92C170 100 178 100 186 95" +
  "C196 90 204 62 216 60C200 58 194 76 198 90C202 102 222 102 228 86C234 70 226 60 216 60" +
  "C226 68 240 66 252 58";
const HELLO_BOX = { x: 0, y: 2, width: 252, height: 100 };
const INK = "#1f2328";
const POINTS_APART = 4;

type Point = readonly [number, number];

function cubicBezierPoints(path: string, scale: number): Point[] {
  const numbers = (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  if (numbers[0] === undefined || numbers[1] === undefined) {
    throw new Error("make-demo-sample: expected at least one point in path");
  }
  let at: Point = [numbers[0], numbers[1]];
  const points: Point[] = [at];
  for (let i = 2; i < numbers.length; i += 6) {
    const [x1, y1, x2, y2, x, y] = numbers.slice(i, i + 6) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const steps = Math.max(4, Math.ceil((Math.hypot(x - at[0], y - at[1]) * scale) / POINTS_APART));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      points.push([
        u ** 3 * at[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x,
        u ** 3 * at[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y,
      ]);
    }
    at = [x, y];
  }
  return points;
}

function makeDoodle(width: number, height: number, helloWidth: number, lineWidth: number) {
  const scale = helloWidth / HELLO_BOX.width;
  const left = (width - helloWidth) / 2;
  const top = (height - HELLO_BOX.height * scale) / 2;
  const points = cubicBezierPoints(HELLO, scale).flatMap(([x, y]) => [
    Math.round((left + (x - HELLO_BOX.x) * scale) * 10) / 10,
    Math.round((top + (y - HELLO_BOX.y) * scale) * 10) / 10,
  ]);
  const hello = {
    type: "path",
    id: "hello",
    z: "1",
    style: { strokeStyle: INK, lineWidth, lineCap: "round", lineJoin: "round" },
    d: fittedPathData(points, penTolerance(lineWidth)),
    motion: { type: "move", x: 0, y: -12, duration: 1.2, repeat: "alternate" },
  };
  return { schema: 1, width, height, background: "#fff", shapes: { hello } };
}

const doodles = {
  "doodle-wide.json": makeDoodle(800, 600, 690, 9),
  "doodle-tall.json": makeDoodle(450, 600, 390, 7),
};

for (const [name, doodle] of Object.entries(doodles)) {
  const json = `${JSON.stringify(doodle)}\n`;
  writeFileSync(fileURLToPath(new URL(`../../../demo/sample/${name}`, import.meta.url)), json);
  const curves = doodle.shapes.hello.d.split("c").length - 1;
  console.log(`${name}: ${curves} curves, ${json.length} bytes`);
}

// Writes the answers that the crate path2draw has to give (crates/path2draw/tests/cases/), from the
// JavaScript of a version that does not change any more:
//
//   git worktree add /tmp/v0.0.40 v0.0.40
//   node packages/path2draw/scripts/rust-cases.mjs /tmp/v0.0.40 [folder] [times as many cases]
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../../..");
const [checkout, folder = join(root, "crates/path2draw/tests/cases"), times = "1"] =
  process.argv.slice(2);
if (!checkout) throw new Error("Give the folder of a checkout of v0.0.40");
const core = (name) =>
  import(pathToFileURL(resolve(checkout, `packages/path2draw/src/core/${name}.ts`)).href);
const [{ parsePathData }, commands, { commandsBounds }, { fittedPathData }, stroke] =
  await Promise.all(["parse", "commands", "bounds", "bezier", "stroke"].map(core));
const { formatNumber, serializeCommands, transformCommands } = commands;

const FAULTS = ["path data must", "not a command", "A flags", "a number is required"];
const AFTER_COMMA = 5;

// mulberry32, so that every run writes the same files
let seed = 275;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}
const below = (n) => Math.floor(random() * n);
const pick = (list) => list[below(list.length)];
const between = (from, to) => from + random() * (to - from);

const view = new DataView(new ArrayBuffer(8));
function bits(n) {
  view.setFloat64(0, n);
  return view.getBigUint64(0).toString(16);
}
function anyNumber() {
  view.setUint32(0, random() * 2 ** 32);
  view.setUint32(4, random() * 2 ** 32);
  return view.getFloat64(0);
}

const argument = () => between(-200, 200).toFixed(below(5));
const COUNTS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, Z: 0 };
function numbersOf(letter) {
  if (letter.toUpperCase() !== "A") {
    return Array.from({ length: COUNTS[letter.toUpperCase()] }, argument);
  }
  const radii = [between(1, 150).toFixed(2), between(1, 150).toFixed(2)];
  return [...radii, argument(), below(2), below(2), argument(), argument()];
}
function pathData(letters) {
  let d = `M${argument()} ${argument()}`;
  for (let i = below(12) + 1; i > 0; i--) {
    const letter = pick(letters);
    d += letter + numbersOf(letter).join(pick([" ", ",", " , "]));
    if (random() < 0.2) d += ` ${numbersOf(letter).join(" ")}`;
  }
  return d;
}

function pathCase(letters) {
  const d = pathData(letters);
  const { commands: read } = parsePathData(d);
  const matrix = Array.from({ length: 6 }, (_, i) => (i < 4 ? between(-2, 2) : between(-99, 99)));
  const precision = below(4);
  const moved = transformCommands(read, matrix);
  const box = commandsBounds(moved);
  return [
    d,
    matrix.join(" "),
    precision,
    serializeCommands(moved, 2),
    box ? [box.x, box.y, box.width, box.height].join(" ") : "",
    serializeCommands(read, precision),
  ];
}

const PIECES = [..."MmLlHVCcsQTtAaZz0123456789.+-,eE #x", "é", "1e999", "-.5", "1e3", "a1 1 0 01"];
function faultCase() {
  let d = random() < 0.9 ? pathData([..."LlCcQqSsTtHhVvZzAa"]) : "";
  for (let i = below(3) + 1; i > 0; i--) {
    const at = below(d.length + 1);
    d = d.slice(0, at) + pick(PIECES) + d.slice(at + below(3));
  }
  const { commands: read, error } = parsePathData(d);
  const code = !error
    ? 0
    : error.message.includes("after the comma")
      ? AFTER_COMMA
      : FAULTS.findIndex((text) => error.message.startsWith(text)) + 1;
  return [d, code, error?.index ?? 0, serializeCommands(read, 3)];
}

function penCase() {
  let [x, y, turn] = [between(0, 800), between(0, 600), between(0, 7)];
  const points = [];
  const digits = pick([0, 1, 2, 9]);
  for (let i = pick([1, 2, 3, 20, 60, 120]); i > 0; i--) {
    points.push(Number(x.toFixed(digits)), Number(y.toFixed(digits)));
    if (random() < 0.05) continue;
    turn += random() < 0.05 ? between(-3, 3) : between(-0.4, 0.4);
    const step = between(0, 12);
    x += Math.cos(turn) * step;
    y += Math.sin(turn) * step;
  }
  const tolerance = pick([0.1, 0.25, 0.5, 1, 3]);
  return [
    tolerance,
    points.join(" "),
    fittedPathData(points, tolerance),
    stroke.strokeToPathData({ points }),
  ];
}

const KINDS = [
  anyNumber,
  () => between(-2000, 2000),
  () => between(-1, 1) * 10 ** between(-12, 25),
  () => Number(between(-999, 999).toFixed(3)) + 0.0005,
  () => below(2 ** 31) * 2 ** (below(80) - 40),
  () => pick([-1, 1]) * (below(99999) + 0.5) * 10 ** -below(8),
  () => anyNumber() * 0 + pick([0, -0, 1e21, 1e20, 2 ** 53, 5e-324, Number.MAX_VALUE, 1e-7]),
];
function writtenCase() {
  const n = pick(KINDS)();
  const precision = pick([0, 1, 2, 2, 2, 3, 3, 6, 7, 12, 20]);
  return [bits(n), precision, formatNumber(n, precision)];
}

/** The text of a number, the bits it is read as, and how many characters it takes */
function readCase() {
  const digits = (most) => Array.from({ length: below(most) + 1 }, () => below(10)).join("");
  const n = pick(KINDS)();
  let text = pick([
    () => String(n),
    () => `${digits(25)}.${digits(25)}`,
    () => `${digits(4)}.${digits(20)}e${below(700) - 350}`,
    () => `.${digits(17)}`,
    () => (BigInt(2 ** 53) * BigInt(2 * below(2 ** 30) + 1)).toString().concat(pick(["", ".5"])),
    () => `0.${"0".repeat(below(330))}${digits(900)}`,
    () => `${digits(30)}E+${below(300)}`,
  ])();
  if (/[a-d-z]/i.test(text.replace(/e/gi, ""))) text = "1";
  const after = pick(["", " ", ",", "-", "e", "z", "."]);
  const whole = text + after;
  const length = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(whole)[0].length;
  return [whole, bits(Number(whole.slice(0, length))), length];
}

function write(name, count, make) {
  const lines = Array.from({ length: count * Number(times) }, () => make().join("\t"));
  writeFileSync(join(folder, name), `${lines.join("\n")}\n`);
}

mkdirSync(folder, { recursive: true });
write("paths.txt", 150, () => pathCase([..."MmLlHhVvCcSsQqTtZz"]));
write("arcs.txt", 80, () => pathCase([..."LlAaAaAaZz"]));
write("faults.txt", 300, faultCase);
write("pens.txt", 40, penCase);
write("written.txt", 1000, writtenCase);
write("read.txt", 400, readCase);

const SPACES = ["", "", "", " ", "\r", "  "];
const spaced = (text) => pick(SPACES) + text + pick(SPACES);
const LETTERS = [
  "a",
  "é",
  "😀",
  "\u2028",
  "\x7f",
  "/",
  "\\\\",
  '\\"',
  "\\/",
  "\\n",
  "\\b",
  "\\u001f",
];
const UNITS = ["\\u0000", "\\ud83d", "\\uDe00", "\\ud83d\\ude00", "\\u00e9", "\\uffff", "\\u12"];
const jsonText = () =>
  `"${Array.from({ length: below(5) }, () => pick(random() < 0.3 ? UNITS : LETTERS)).join("")}"`;
const jsonNumber = () =>
  pick([
    String(anyNumber()),
    between(-500, 500).toFixed(below(4)),
    `${below(100)}${pick(["e", "E"])}${pick(["", "+", "-"])}${below(400)}`,
    pick(["-0", "0", "01", "1.", ".5", "+1", "-", "1e", "0x1", "1e999", "5e-324"]),
  ]);
function json(depth) {
  const items = (make) => Array.from({ length: below(4) }, () => spaced(make())).join(",");
  const kind = below(depth > 0 ? 7 : 4);
  if (kind === 0) return pick(["null", "true", "false"]);
  if (kind === 1) return jsonText();
  if (kind < 4) return jsonNumber();
  if (kind === 4) return `[${items(jsonNumber)}]`;
  if (kind === 5) return `[${items(() => json(depth - 1))}]`;
  const name = () => pick(['"d"', '"style"', '"x"', jsonText()]);
  return `{${items(() => `${name()}${spaced(":")}${json(depth - 1)}`)}}`;
}
function jsonCase() {
  let text = spaced(json(3));
  if (random() < 0.2) {
    const at = below(text.length);
    text = text.slice(0, at) + pick(["", ",", "]", "}", '"', "0", "nul"]) + text.slice(at + 1);
  }
  // JavaScript puts names that are whole numbers first, and the crate leaves them where they are
  if (/"\d+"\s*:/.test(text)) return jsonCase();
  // Half of a pair cannot be in a file
  text = text.toWellFormed();
  try {
    return [text, JSON.stringify(JSON.parse(text))];
  } catch {
    return [text, ""];
  }
}
write("json.txt", 400, jsonCase);

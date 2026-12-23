import { appendCommand, type Command } from "./commands.ts";

export interface PathParseError {
  /** Position within `d` (0-based) */
  index: number;
  message: string;
}

export interface PathParseResult {
  /** The normalized command list. If there is an error, only the complete commands before it */
  commands: Command[];
  error: PathParseError | null;
}

// SVG 1.1 §8.3.9 number: sign, decimals, exponent. `1.5.5` (→ 1.5 and .5) and `-1-2` (→ -1 and -2) are split naturally by the regex
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const [PLUS, MINUS, POINT, ZERO, NINE, LETTER_E] = [43, 45, 46, 48, 57, 101] as const;
// Up to here the digits as an integer, and the power of 10 that divides them, are exact doubles
const MAX_EXACT_DIGITS = 15;
const ARITY: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

const isWs = (c: string | undefined) =>
  c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
const isNumStart = (c: string | undefined) => c !== undefined && /[+\-.\d]/.test(c);

/**
 * Reads SVG 1.1 path data and normalizes it to a list of absolute commands (M L Q C A Z).
 *
 * - Relative commands become absolute, `H` `V` become `L`, and `S` `T` become `C` `Q` (with the reflected control point)
 * - Reads implicit repetition of the same command (`L 1 2 3 4`), pairs after `M` (treated as `L`), packed flags (`a1 1 0 00.5.5`),
 *   comma separators, and multiple subpaths
 * - `A` becomes `L` if its radius is 0 and is omitted if its endpoint equals the current point (per the SVG spec). Radii are made absolute values
 * - On a grammar error, keeps everything up to that point and stops, same as browser Path2D / SVG rendering (returns the position in `error`)
 */
export function parsePathData(d: string): PathParseResult {
  const commands: Command[] = [];
  const n = d.length;
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  // The second control point of the previous C/S, and the control point of the previous Q/T (used for the reflection in S and T)
  let prevC: [number, number] | null = null;
  let prevQ: [number, number] | null = null;

  const fail = (message: string): PathParseResult => ({ commands, error: { index: i, message } });
  const skipWs = () => {
    while (i < n && isWs(d[i])) i++;
  };
  const readNumber = (): number | null => {
    let at = i;
    const sign = d.charCodeAt(at);
    if (sign === MINUS || sign === PLUS) at++;
    const start = at;
    let whole = 0;
    let point = -1;
    let code = d.charCodeAt(at);
    for (; ; code = d.charCodeAt(++at)) {
      if (code >= ZERO && code <= NINE) whole = whole * 10 + code - ZERO;
      else if (code === POINT && point < 0) point = at;
      else break;
    }
    const digits = at - start - (point < 0 ? 0 : 1);
    if (digits > 0 && digits <= MAX_EXACT_DIGITS && (code | 32) !== LETTER_E) {
      if (point >= 0) whole /= 10 ** (at - point - 1);
      i = at;
      return sign === MINUS ? -whole : whole;
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(d);
    if (!m) return null;
    const v = Number(m[0]);
    if (!Number.isFinite(v)) return null;
    i += m[0].length;
    return v;
  };

  skipWs();
  if (i < n && d[i] !== "M" && d[i] !== "m") return fail("path data must start with M or m");

  while (i < n) {
    const letter = d[i] as string;
    const upper = letter.toUpperCase();
    const arity = ARITY[upper];
    if (arity === undefined) return fail(`not a command letter: ${letter}`);
    const rel = letter !== upper;
    i++;

    if (arity === 0) {
      appendCommand(commands, ["Z"]);
      cx = sx;
      cy = sy;
      prevC = prevQ = null;
      skipWs();
      continue;
    }

    for (let group = 0; ; group++) {
      // Read one set of arguments. If there are not enough, discard that set and stop
      const a: number[] = [];
      skipWs();
      for (let k = 0; k < arity; k++) {
        if (k > 0) {
          skipWs();
          if (d[i] === ",") i++;
          skipWs();
        }
        if (upper === "A" && (k === 3 || k === 4)) {
          const f = d[i];
          if (f !== "0" && f !== "1") return fail("A flags must be 0 or 1");
          a.push(Number(f));
          i++;
          continue;
        }
        const v = readNumber();
        if (v === null) return fail("a number is required");
        a.push(v);
      }

      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      const g = (k: number) => a[k] as number;
      switch (upper) {
        case "M": {
          const x = ox + g(0);
          const y = oy + g(1);
          if (group === 0) {
            appendCommand(commands, ["M", x, y]);
            sx = x;
            sy = y;
          } else {
            appendCommand(commands, ["L", x, y]); // A set after M is an implicit L
          }
          cx = x;
          cy = y;
          prevC = prevQ = null;
          break;
        }
        case "L":
        case "H":
        case "V": {
          const x = upper === "V" ? cx : ox + g(0);
          const y = upper === "H" ? cy : oy + g(upper === "V" ? 0 : 1);
          appendCommand(commands, ["L", x, y]);
          cx = x;
          cy = y;
          prevC = prevQ = null;
          break;
        }
        case "C":
        case "S": {
          let c1x: number;
          let c1y: number;
          let k = 0;
          if (upper === "C") {
            c1x = ox + g(0);
            c1y = oy + g(1);
            k = 2;
          } else {
            // S: the first control point is the reflection of the second control point of the previous C/S (the current point if there is none)
            [c1x, c1y] = prevC ? [2 * cx - prevC[0], 2 * cy - prevC[1]] : [cx, cy];
          }
          const c2x = ox + g(k);
          const c2y = oy + g(k + 1);
          const x = ox + g(k + 2);
          const y = oy + g(k + 3);
          appendCommand(commands, ["C", c1x, c1y, c2x, c2y, x, y]);
          prevC = [c2x, c2y];
          prevQ = null;
          cx = x;
          cy = y;
          break;
        }
        case "Q":
        case "T": {
          let qx: number;
          let qy: number;
          let k = 0;
          if (upper === "Q") {
            qx = ox + g(0);
            qy = oy + g(1);
            k = 2;
          } else {
            [qx, qy] = prevQ ? [2 * cx - prevQ[0], 2 * cy - prevQ[1]] : [cx, cy];
          }
          const x = ox + g(k);
          const y = oy + g(k + 1);
          appendCommand(commands, ["Q", qx, qy, x, y]);
          prevQ = [qx, qy];
          prevC = null;
          cx = x;
          cy = y;
          break;
        }
        case "A": {
          const x = ox + g(5);
          const y = oy + g(6);
          const rx = Math.abs(g(0));
          const ry = Math.abs(g(1));
          if (x !== cx || y !== cy) {
            if (rx === 0 || ry === 0) appendCommand(commands, ["L", x, y]);
            else appendCommand(commands, ["A", rx, ry, g(2), g(3) as 0 | 1, g(4) as 0 | 1, x, y]);
          }
          cx = x;
          cy = y;
          prevC = prevQ = null;
          break;
        }
      }

      // The next set (command omitted), the next command, or the end
      skipWs();
      if (d[i] === ",") {
        i++;
        skipWs();
        if (!isNumStart(d[i])) return fail("a number is required after the comma");
        continue;
      }
      if (isNumStart(d[i])) continue;
      break;
    }
  }
  return { commands, error: null };
}

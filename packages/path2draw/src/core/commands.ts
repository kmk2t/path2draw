import type { Matrix } from "./matrix.ts";
import { roundTo } from "./round.ts";

/**
 * A normalized path command. All commands use absolute coordinates, and there are only six kinds (no `H`, `V`, `S`, `T`, or relative commands).
 * The rotation of `A` is in degrees, and the two flags are 0 or 1 (same as SVG).
 */
export type Command =
  | readonly ["M", x: number, y: number]
  | readonly ["L", x: number, y: number]
  | readonly ["Q", cx: number, cy: number, x: number, y: number]
  | readonly ["C", c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number]
  | readonly [
      "A",
      rx: number,
      ry: number,
      rotation: number,
      largeArc: 0 | 1,
      sweep: 0 | 1,
      x: number,
      y: number,
    ]
  | readonly ["Z"];

/**
 * Appends a command. Of consecutive `M` commands the later one replaces the earlier one, and consecutive `Z` commands collapse into one
 * (same as the browser's Path2D. Both recording and parsing go through this, so they end up with the same shape).
 */
export function appendCommand(list: Command[], cmd: Command): void {
  const last = list[list.length - 1];
  if (cmd[0] === "M" && last?.[0] === "M") {
    list[list.length - 1] = cmd;
    return;
  }
  if (cmd[0] === "Z" && (last === undefined || last[0] === "Z")) return;
  list.push(cmd);
}

/** Rounds a number to the given precision (number of decimal places) and converts it to a string. `-0` becomes `0`, and no trailing zeros are added. */
export function formatNumber(n: number, precision: number): string {
  const r = roundTo(n, precision);
  return r === 0 ? "0" : String(r);
}

/** Converts a command list to `d`. A number follows its command letter directly, and numbers are separated by a single space. Example: `M0 0L10 10Z` */
export function serializeCommands(commands: readonly Command[], precision: number): string {
  let out = "";
  for (const cmd of commands) {
    out += cmd[0];
    for (let i = 1; i < cmd.length; i++) {
      out += (i > 1 ? " " : "") + formatNumber(cmd[i] as number, precision);
    }
  }
  return out;
}

/** Applies an affine transform to a command list. `A` is converted to the transformed ellipse (rx, ry, rotation). */
export function transformCommands(commands: readonly Command[], m: Matrix): Command[] {
  const [a, b, c, d, e, f] = m;
  const px = (x: number, y: number) => a * x + c * y + e;
  const py = (x: number, y: number) => b * x + d * y + f;
  const flip = a * d - b * c < 0;
  return commands.map((cmd): Command => {
    switch (cmd[0]) {
      case "M":
      case "L":
        return [cmd[0], px(cmd[1], cmd[2]), py(cmd[1], cmd[2])];
      case "Q":
        return [
          "Q",
          px(cmd[1], cmd[2]),
          py(cmd[1], cmd[2]),
          px(cmd[3], cmd[4]),
          py(cmd[3], cmd[4]),
        ];
      case "C":
        return [
          "C",
          px(cmd[1], cmd[2]),
          py(cmd[1], cmd[2]),
          px(cmd[3], cmd[4]),
          py(cmd[3], cmd[4]),
          px(cmd[5], cmd[6]),
          py(cmd[5], cmd[6]),
        ];
      case "A": {
        const [, rx, ry, rot, large, sweep, x, y] = cmd;
        const ex = px(x, y);
        const ey = py(x, y);
        // Take the image L·E of the ellipse E = R(rot)·diag(rx, ry) as a 2×2 matrix [[p,q],[r,s]] and get the new ellipse via singular value decomposition
        const cos = Math.cos((rot * Math.PI) / 180);
        const sin = Math.sin((rot * Math.PI) / 180);
        const p = a * rx * cos + c * rx * sin;
        const r = b * rx * cos + d * rx * sin;
        const q = -a * ry * sin + c * ry * cos;
        const s = -b * ry * sin + d * ry * cos;
        const A = p * p + q * q;
        const B = p * r + q * s;
        const C = r * r + s * s;
        const root = Math.sqrt((A - C) * (A - C) + 4 * B * B);
        const l1 = (A + C + root) / 2;
        const l2 = Math.max((A + C - root) / 2, 0);
        if (l2 <= l1 * 1e-24) return ["L", ex, ey]; // A degenerate (collapsed) ellipse becomes a straight line
        const phi = (0.5 * Math.atan2(2 * B, A - C) * 180) / Math.PI;
        return [
          "A",
          Math.sqrt(l1),
          Math.sqrt(l2),
          phi,
          large,
          flip ? (sweep ? 0 : 1) : sweep,
          ex,
          ey,
        ];
      }
      default:
        return cmd; // Z
    }
  });
}

/** The endpoint of a command. `Z` has none (the caller uses the start point). */
export function endPoint(cmd: Command): [number, number] | null {
  if (cmd[0] === "Z") return null;
  return [cmd[cmd.length - 2] as number, cmd[cmd.length - 1] as number];
}

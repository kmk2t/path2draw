import type { Matrix } from "./matrix.ts";
import { roundTo } from "./round.ts";
import { core, flatten, unflatten } from "./wasm/core.ts";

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
  const { run, putNumbers, text } = core();
  run.serialize(...putNumbers(flatten(commands)), precision);
  return text();
}

/** Applies an affine transform to a command list. `A` is converted to the transformed ellipse (rx, ry, rotation). */
export function transformCommands(commands: readonly Command[], m: Matrix): Command[] {
  const { run, putNumbers, numbers } = core();
  run.transform(...putNumbers(flatten(commands), m));
  return unflatten(numbers());
}

/** The endpoint of a command. `Z` has none (the caller uses the start point). */
export function endPoint(cmd: Command): [number, number] | null {
  if (cmd[0] === "Z") return null;
  return [cmd[cmd.length - 2] as number, cmd[cmd.length - 1] as number];
}

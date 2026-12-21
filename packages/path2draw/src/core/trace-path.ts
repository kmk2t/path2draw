import { arcToCubics } from "./bezier.ts";
import { parsePathData } from "./parse.ts";
import type { StrokeTarget } from "./stroke.ts";

export interface PathTarget extends StrokeTarget {
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
}

const QUARTER_TURN = Math.PI / 2;

/**
 * Parses `d` and calls the standard path methods (`moveTo`, `lineTo`, `quadraticCurveTo`, `bezierCurveTo`, `closePath`).
 * `A` (arc) is converted to cubic Bézier curves of at most 90° each (the receiver is not required to have `ellipse`). Numbers are not rounded.
 * On a grammar error, draws everything before it, same as `new Path2D(d)`. Pairs with `traceStroke`.
 */
export function tracePath(target: PathTarget, d: string): void {
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const cmd of parsePathData(d).commands) {
    switch (cmd[0]) {
      case "M":
        target.moveTo(cmd[1], cmd[2]);
        cx = sx = cmd[1];
        cy = sy = cmd[2];
        break;
      case "L":
        target.lineTo(cmd[1], cmd[2]);
        cx = cmd[1];
        cy = cmd[2];
        break;
      case "Q":
        target.quadraticCurveTo(cmd[1], cmd[2], cmd[3], cmd[4]);
        cx = cmd[3];
        cy = cmd[4];
        break;
      case "C":
        target.bezierCurveTo(cmd[1], cmd[2], cmd[3], cmd[4], cmd[5], cmd[6]);
        cx = cmd[5];
        cy = cmd[6];
        break;
      case "A": {
        const [, rx, ry, rotation, largeArc, sweep, x, y] = cmd;
        const cubics = arcToCubics(cx, cy, rx, ry, rotation, largeArc, sweep, x, y, QUARTER_TURN);
        const endsTooCloseToConvert = (cx - x) ** 2 + (cy - y) ** 2 === 0 || cubics.length === 0;
        if (endsTooCloseToConvert) target.lineTo(x, y);
        else for (const [, , ...rest] of cubics) target.bezierCurveTo(...rest);
        cx = x;
        cy = y;
        break;
      }
      case "Z":
        target.closePath();
        cx = sx;
        cy = sy;
        break;
    }
  }
}

import type { Command } from "./commands.ts";
import { parsePathData } from "./parse.ts";
import type { StrokeTarget } from "./stroke.ts";

export interface PathTarget extends StrokeTarget {
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
}

type ArcCommand = Extract<Command, readonly ["A", ...unknown[]]>;

const QUARTER = Math.PI / 2;
// Margin so that an exactly 90° arc is not split in two by floating-point error
const SPLIT_EPS = 1e-9;

/**
 * Converts from endpoint parameterization to center parameterization (SVG 1.1 Implementation Notes F.6.5) and calls `bezierCurveTo` with cubic Bézier curves of at most 90° each.
 * Radii that are too small are enlarged, a radius of 0 becomes a straight line, and nothing is drawn if the start and end points are the same.
 */
function traceArc(t: PathTarget, x1: number, y1: number, cmd: ArcCommand): void {
  const [, rx0, ry0, rotation, largeArc, sweep, x2, y2] = cmd;
  if (x1 === x2 && y1 === y2) return;
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (rx === 0 || ry === 0) {
    t.lineTo(x2, y2);
    return;
  }
  const phi = (rotation * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p;
  const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
  // If the difference between the start and end points is so small that den collapses to 0 or a subnormal number, num / den becomes NaN or Infinity and everything after becomes NaN. Never drop the endpoint; connect to it with a straight line
  const ratio = num / den;
  if (!(ratio < Infinity)) {
    t.lineTo(x2, y2);
    return;
  }
  // Right after enlarging, num can be a tiny negative value
  const k = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ratio));
  const cxp = (k * rx * y1p) / ry;
  const cyp = (-k * ry * x1p) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const theta1 = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
  const theta2 = Math.atan2((-y1p - cyp) / ry, (-x1p - cxp) / rx);
  let delta = theta2 - theta1;
  if (sweep === 0 && delta > 0) delta -= 2 * Math.PI;
  else if (sweep === 1 && delta < 0) delta += 2 * Math.PI;

  const n = Math.max(1, Math.ceil(Math.abs(delta) / QUARTER - SPLIT_EPS));
  const step = delta / n;
  const h = (4 / 3) * Math.tan(step / 4);
  // Map the point and tangent at angle a on the unit circle onto the ellipse (rx, ry, phi, center)
  const point = (a: number): [number, number] => [
    cx + rx * Math.cos(a) * cosPhi - ry * Math.sin(a) * sinPhi,
    cy + rx * Math.cos(a) * sinPhi + ry * Math.sin(a) * cosPhi,
  ];
  const tangent = (a: number): [number, number] => [
    -rx * Math.sin(a) * cosPhi - ry * Math.cos(a) * sinPhi,
    -rx * Math.sin(a) * sinPhi + ry * Math.cos(a) * cosPhi,
  ];
  for (let i = 0; i < n; i++) {
    const a0 = theta1 + i * step;
    const a1 = a0 + step;
    const [p0x, p0y] = point(a0);
    const [t0x, t0y] = tangent(a0);
    const [t1x, t1y] = tangent(a1);
    // Make the last endpoint exactly the specified endpoint, without leftover rounding error
    const [p1x, p1y] = i === n - 1 ? [x2, y2] : point(a1);
    t.bezierCurveTo(p0x + h * t0x, p0y + h * t0y, p1x - h * t1x, p1y - h * t1y, p1x, p1y);
  }
}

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
      case "A":
        traceArc(target, cx, cy, cmd);
        cx = cmd[6];
        cy = cmd[7];
        break;
      case "Z":
        target.closePath();
        cx = sx;
        cy = sy;
        break;
    }
  }
}

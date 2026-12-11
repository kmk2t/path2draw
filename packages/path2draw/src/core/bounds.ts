import { type Command, endPoint } from "./commands.ts";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const TAU = Math.PI * 2;

/** Converts SVG `A` (endpoint parameterization) to center parameterization (SVG 1.1 Appendix F.6.5). Enlarges the radii if they are too small. */
export function arcToCenter(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotation: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number,
): { cx: number; cy: number; rx: number; ry: number; phi: number; theta: number; delta: number } {
  const phi = (rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  let rx = rxIn;
  let ry = ryIn;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const num = rx * rx * ry * ry - den;
  const coef = (den === 0 ? 0 : Math.sqrt(Math.max(0, num / den))) * (largeArc === sweep ? -1 : 1);
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta = Math.atan2(uy, ux);
  let delta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  if (!sweep && delta > 0) delta -= TAU;
  if (sweep && delta < 0) delta += TAU;
  return { cx, cy, rx, ry, phi, theta, delta };
}

/** The values of t (between 0 and 1) where the derivative of a 1-D cubic Bézier curve is 0 */
function cubicRoots(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const roots: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) roots.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      roots.push((-b + sq) / (2 * a), (-b - sq) / (2 * a));
    }
  }
  return roots.filter((t) => t > 0 && t < 1);
}

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};
const quadAt = (p0: number, p1: number, p2: number, t: number) => {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
};

/** The bounding box of a command list (the curve itself, not the control points). null if there are no drawing commands. */
export function commandsBounds(commands: readonly Command[]): Bounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const add = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const cmd of commands) {
    switch (cmd[0]) {
      case "M":
        [cx, cy] = [cmd[1], cmd[2]];
        [sx, sy] = [cx, cy];
        continue; // M alone does not make a shape. The next drawing command adds the start point
      case "Z":
        cx = sx;
        cy = sy;
        continue;
      case "L":
        add(cx, cy);
        add(cmd[1], cmd[2]);
        break;
      case "Q": {
        add(cx, cy);
        add(cmd[3], cmd[4]);
        // The t where the derivative = 0 is the root of a linear equation: t = (p0 - p1) / (p0 - 2·p1 + p2)
        for (const [p0, p1, p2] of [
          [cx, cmd[1], cmd[3]],
          [cy, cmd[2], cmd[4]],
        ] as const) {
          const den = p0 - 2 * p1 + p2;
          if (den === 0) continue;
          const t = (p0 - p1) / den;
          if (t > 0 && t < 1) add(quadAt(cx, cmd[1], cmd[3], t), quadAt(cy, cmd[2], cmd[4], t));
        }
        break;
      }
      case "C": {
        add(cx, cy);
        add(cmd[5], cmd[6]);
        const ts = [
          ...cubicRoots(cx, cmd[1], cmd[3], cmd[5]),
          ...cubicRoots(cy, cmd[2], cmd[4], cmd[6]),
        ];
        for (const t of ts) {
          add(cubicAt(cx, cmd[1], cmd[3], cmd[5], t), cubicAt(cy, cmd[2], cmd[4], cmd[6], t));
        }
        break;
      }
      case "A": {
        add(cx, cy);
        add(cmd[6], cmd[7]);
        const {
          cx: ox,
          cy: oy,
          rx,
          ry,
          phi,
          theta,
          delta,
        } = arcToCenter(cx, cy, cmd[1], cmd[2], cmd[3], cmd[4], cmd[5], cmd[6], cmd[7]);
        const cos = Math.cos(phi);
        const sin = Math.sin(phi);
        const tx = Math.atan2(-ry * sin, rx * cos);
        const ty = Math.atan2(ry * cos, rx * sin);
        for (const t of [tx, tx + Math.PI, ty, ty + Math.PI]) {
          const along = delta >= 0 ? mod(t - theta, TAU) : mod(theta - t, TAU);
          if (along <= Math.abs(delta)) {
            add(
              ox + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
              oy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
            );
          }
        }
        break;
      }
    }
    const e = endPoint(cmd);
    if (e) [cx, cy] = e;
  }
  if (minX > maxX) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

import { readD } from "./path-d.ts";
import { newCanvas } from "./pixels.ts";

export type Xy = [number, number];

export function cubicPointAt(cubic: readonly number[], t: number): Xy {
  const u = 1 - t;
  const [a, b, d, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const n = (i: number) => cubic[i] as number;
  return [a * n(0) + b * n(2) + d * n(4) + e * n(6), a * n(1) + b * n(3) + d * n(5) + e * n(7)];
}

export function sampledLines(d: string, perCurve: number): Xy[][] {
  const lines: Xy[][] = [];
  let at: Xy = [0, 0];
  for (const [letter, ...n] of readD(d)) {
    if (letter === "M") {
      at = [n[0] as number, n[1] as number];
      lines.push([at]);
    } else if (letter === "L") {
      at = [n[0] as number, n[1] as number];
      lines.at(-1)?.push(at);
    } else if (letter === "C") {
      const curve = [...at, ...n];
      for (let i = 1; i <= perCurve; i++) lines.at(-1)?.push(cubicPointAt(curve, i / perCurve));
      at = [n[4] as number, n[5] as number];
    }
  }
  return lines;
}

export function distanceToSegment([x, y]: Xy, [ax, ay]: Xy, [bx, by]: Xy): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t =
    dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

export function distanceToLines(p: Xy, lines: Xy[][]): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      nearest = Math.min(nearest, distanceToSegment(p, line[i] as Xy, line[i + 1] as Xy));
    }
  }
  return nearest;
}

const HIT_TEST_OF_A_CURVE_IS_OFF_BY_UP_TO = 0.5;

export function pointsOnTheOutline(
  d: string,
  ds: readonly string[],
  eraser: Xy[],
  clearance: number,
): { notOnOutline: string[]; tooCloseToEraser: string[] } {
  const ctx = newCanvas(1, 1).ctx;
  const outline = new Path2D(d);
  ctx.lineWidth = HIT_TEST_OF_A_CURVE_IS_OFF_BY_UP_TO * 2;
  // The end of an open line is on the edge of a butt cap, inside or not by the browser
  ctx.lineCap = "round";
  const notOnOutline: string[] = [];
  const tooCloseToEraser: string[] = [];
  for (const part of ds) {
    for (const line of sampledLines(part, 64)) {
      for (const p of line) {
        if (!ctx.isPointInStroke(outline, ...p)) notOnOutline.push(`${p} of ${part}`);
        if (distanceToLines(p, [eraser]) < clearance - 0.5)
          tooCloseToEraser.push(`${p} of ${part}`);
      }
    }
  }
  return { notOnOutline, tooCloseToEraser };
}

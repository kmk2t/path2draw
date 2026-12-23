import type { Pause } from "./ink.ts";

const THIRDS_OF_PIXEL = 3;
const FAR = 65535;
const STEPS_AT_ONCE = 65536;

async function distanceTo(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  pause: Pause,
): Promise<Uint16Array> {
  const d = new Uint16Array(width * height);
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at++) {
      if (mask[at]) continue;
      let best = FAR;
      if (x) best = Math.min(best, (d[at - 1] as number) + 3);
      if (y) {
        best = Math.min(best, (d[at - width] as number) + 3);
        if (x) best = Math.min(best, (d[at - width - 1] as number) + 4);
        if (x < width - 1) best = Math.min(best, (d[at - width + 1] as number) + 4);
      }
      d[at] = best;
    }
    await pause();
  }
  for (let y = height - 1, at = width * height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--, at--) {
      let best = d[at] as number;
      if (!best) continue;
      if (x < width - 1) best = Math.min(best, (d[at + 1] as number) + 3);
      if (y < height - 1) {
        best = Math.min(best, (d[at + width] as number) + 3);
        if (x < width - 1) best = Math.min(best, (d[at + width + 1] as number) + 4);
        if (x) best = Math.min(best, (d[at + width - 1] as number) + 4);
      }
      d[at] = best;
    }
    await pause();
  }
  return d;
}

export async function dilated(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  radius: number,
  pause: Pause,
): Promise<Uint8Array> {
  const d = await distanceTo(mask, width, height, pause);
  const out = new Uint8Array(d.length);
  const reach = radius * THIRDS_OF_PIXEL;
  for (let at = 0; at < out.length; at++) out[at] = (d[at] as number) <= reach ? 1 : 0;
  return out;
}

export interface Parts {
  readonly label: Int32Array;
  readonly sizes: number[];
  readonly touchesBorder: boolean[];
}

export async function partsOf(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  pause: Pause,
  diagonal = true,
): Promise<Parts> {
  const label = new Int32Array(width * height);
  const sizes = [0];
  const touchesBorder = [false];
  const stack = new Int32Array(width * height);
  let steps = 0;
  for (let start = 0; start < label.length; start++) {
    if (start % width === 0) await pause();
    if (!mask[start] || label[start]) continue;
    const own = sizes.length;
    let size = 0;
    let touches = false;
    let top = 0;
    stack[top++] = start;
    label[start] = own;
    while (top) {
      if (++steps % STEPS_AT_ONCE === 0) await pause();
      const at = stack[--top] as number;
      size++;
      const x = at % width;
      const y = (at - x) / width;
      if (!x || !y || x === width - 1 || y === height - 1) touches = true;
      for (let dy = -1; dy <= 1; dy++) {
        const down = y + dy;
        if (down < 0 || down >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!diagonal && dx && dy) continue;
          const across = x + dx;
          if (across < 0 || across >= width) continue;
          const next = down * width + across;
          if (!mask[next] || label[next]) continue;
          label[next] = own;
          stack[top++] = next;
        }
      }
    }
    sizes.push(size);
    touchesBorder.push(touches);
  }
  return { label, sizes, touchesBorder };
}

export type Dot = readonly [x: number, y: number];

export function convexHull(points: readonly Dot[]): Dot[] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: Dot, a: Dot, b: Dot) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly Dot[]) => {
    const out: Dot[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out.at(-2) as Dot, out.at(-1) as Dot, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function isInsideHull(hull: readonly Dot[], x: number, y: number): boolean {
  if (hull.length < 3) return false;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i] as Dot;
    const b = hull[(i + 1) % hull.length] as Dot;
    if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}

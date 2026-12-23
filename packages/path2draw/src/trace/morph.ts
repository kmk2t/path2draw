import type { Pause } from "./ink.ts";

export const THIRDS_OF_PIXEL = 3;
const FAR = 65535;
const STEPS_AT_ONCE = 65536;

function sweepRow(
  d: Uint16Array,
  from: number,
  width: number,
  step: number,
  toNextRow: number,
): void {
  let before = FAR;
  let asideBefore = FAR;
  let aside = d[from + toNextRow] as number;
  for (let n = 1, at = from; n <= width; n++, at += step) {
    const asideAfter = n < width ? (d[at + toNextRow + step] as number) : FAR;
    let best = d[at] as number;
    if (best) {
      const straight = Math.min(before, aside) + 3;
      const slanted = Math.min(asideBefore, asideAfter) + 4;
      if (straight < best) best = straight;
      if (slanted < best) best = slanted;
      d[at] = best;
    }
    before = best;
    asideBefore = aside;
    aside = asideAfter;
  }
}

export async function distanceTo(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  pause: Pause,
): Promise<Uint16Array> {
  const d = new Uint16Array(width * height);
  for (let at = 0; at < d.length; at++) d[at] = mask[at] ? 0 : FAR;
  for (let y = 0; y < height; y++) {
    sweepRow(d, y * width, width, 1, y ? -width : 0);
    await pause();
  }
  for (let y = height - 1; y >= 0; y--) {
    sweepRow(d, (y + 1) * width - 1, width, -1, y < height - 1 ? width : 0);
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

export function inverted(mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let at = 0; at < out.length; at++) out[at] = mask[at] ? 0 : 1;
  return out;
}

export async function eroded(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
  pause: Pause,
): Promise<Uint8Array> {
  return inverted(await dilated(inverted(mask), width, height, radius, pause));
}

export async function closed(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
  pause: Pause,
): Promise<Uint8Array> {
  const wider = await dilated(mask, width, height, radius, pause);
  return eroded(wider, width, height, radius, pause);
}

export async function opened(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
  pause: Pause,
): Promise<Uint8Array> {
  const narrower = await eroded(mask, width, height, radius, pause);
  return dilated(narrower, width, height, radius, pause);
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

export async function withHolesFilled(
  mask: Uint8Array,
  width: number,
  height: number,
  pause: Pause,
  staysOpen?: (holes: Parts) => (hole: number) => boolean,
): Promise<Uint8Array> {
  const holes = await partsOf(inverted(mask), width, height, pause, false);
  const isOpen = staysOpen?.(holes);
  const isFilled = holes.sizes.map(
    (_, hole) => hole > 0 && !holes.touchesBorder[hole] && !isOpen?.(hole),
  );
  return mask.map((own, at) => (own || isFilled[holes.label[at] as number] ? 1 : 0));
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

import type { Ink, Pause } from "./ink.ts";

/** The connected areas of ink, numbered from 1. Pixels that touch only at a corner are connected. */
export interface Areas {
  /** The number of the area of each pixel; 0 for the background */
  readonly label: Int32Array;
  /** How many pixels each area has, by its number */
  readonly pixels: readonly number[];
}

/** Leaves out the areas smaller than `smallest` pixels, and those that are hardly darker than the paper. */
export async function findAreas(
  { level, threshold }: Ink,
  width: number,
  height: number,
  smallest: number,
  pause: Pause,
): Promise<Areas> {
  const CLEARLY_INK = 1.2;
  const label = new Int32Array(width * height);
  const parent = [0];
  const count = [0];
  const peak = [0];
  const rootOf = (n: number): number => {
    let root = n;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root] as number] as number;
      root = parent[root] as number;
    }
    return root;
  };
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if ((level[row + x] as number) < threshold) continue;
      const start = x;
      let highest = 0;
      for (; x < width && (level[row + x] as number) >= threshold; x++) {
        highest = Math.max(highest, level[row + x] as number);
      }
      let own = 0;
      if (y) {
        const last = Math.min(width - 1, x);
        for (let above = Math.max(0, start - 1); above <= last; above++) {
          const touching = label[row - width + above] as number;
          if (!touching) continue;
          const root = rootOf(touching);
          if (!own) own = root;
          else if (root !== own) {
            parent[root] = own;
            (count[own] as number) += count[root] as number;
            peak[own] = Math.max(peak[own] as number, peak[root] as number);
          }
        }
      }
      if (!own) {
        own = parent.length;
        parent.push(own);
        count.push(0);
        peak.push(0);
      }
      (count[own] as number) += x - start;
      peak[own] = Math.max(peak[own] as number, highest);
      label.fill(own, row + start, row + x);
    }
    await pause();
  }

  const clear = Math.min(255, threshold * CLEARLY_INK);
  const pixels = [0];
  const number = new Int32Array(parent.length);
  for (let n = 1; n < parent.length; n++) {
    if (parent[n] !== n) continue;
    if ((count[n] as number) < smallest || (peak[n] as number) < clear) continue;
    number[n] = pixels.length;
    pixels.push(count[n] as number);
  }
  for (let y = 0; y < height; y++) {
    for (let at = y * width; at < (y + 1) * width; at++) {
      if (label[at]) label[at] = number[rootOf(label[at] as number)] as number;
    }
    await pause();
  }
  return { label, pixels };
}

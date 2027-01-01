import type { ShapeFilter } from "../../core/types.ts";
import type { Round } from "../stages.ts";

type Mosaic = Extract<ShapeFilter, { readonly type: "mosaic" }>;

/** The widths of the squares one after the other, each about half of the one before: odd numbers, at least 3. */
export function squaresOf({ size = 32 }: Mosaic): number[] {
  const sizes = [Math.max(3, 2 * Math.floor(size / 2) + 1)];
  for (;;) {
    const next = 2 * Math.floor((sizes.at(-1) as number) / 4) + 1;
    if (next < 3) return sizes;
    sizes.push(next);
  }
}

/** The picture comes out of coarse squares, which get finer and finer. */
export function mosaic(filter: Mosaic): Round {
  const { duration, delay = 0 } = filter;
  const sizes = squaresOf(filter);
  return {
    frames: sizes.map((blocks, i) => ({
      from: i && delay + (duration * i) / sizes.length,
      stages: [{ blocks }],
    })),
    seconds: delay + duration,
    repeats: false,
  };
}

import type { Kind } from "../stages.ts";

/** Finer ones cannot be seen, and leave gaps in an SVG that is made smaller */
const SMALLEST = 5;

/** The widths of the squares one after the other, each about half of the one before: odd numbers. */
export function squaresOf(amount: number): number[] {
  const sizes: number[] = [];
  let size = 2 * Math.floor(amount / 2) + 1;
  for (; size >= SMALLEST; size = 2 * Math.floor(size / 4) + 1) sizes.push(size);
  return sizes.length || size < 3 ? sizes : [size];
}

/** The picture is in squares of one color: the less strength, the finer. */
export function mosaic(amount: number): Kind {
  const sizes = squaresOf(amount);
  return ({ strength }) => {
    const blocks = sizes[Math.floor((1 - strength) * sizes.length + 1e-6)];
    return blocks ? [{ blocks }] : undefined;
  };
}

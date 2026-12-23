import type { ShapeImage } from "./types.ts";

const threeRowsOf = (...row: number[]): number[] => [...row, ...row, ...row];

const LUMINANCE = threeRowsOf(0.2126, 0.7152, 0.0722, 0, 0);
const SEPIA = [0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0, 0];
const BLACK = threeRowsOf(0, 0, 0, 0, 0);
const GRAY = threeRowsOf(0, 0, 0, 0, 0.5);

export function colorMatrices(image: ShapeImage): number[][] {
  const { grayscale = 0, sepia = 0, brightness = 1, contrast = 1 } = image;
  const steps: [toward: number[], share: number][] = [
    [LUMINANCE, grayscale],
    [SEPIA, sepia],
    [BLACK, 1 - brightness],
    [GRAY, 1 - contrast],
  ];
  return steps.flatMap(([toward, share]) =>
    share ? [toward.map((v, i) => v * share + (i % 6 ? 0 : 1 - share))] : [],
  );
}

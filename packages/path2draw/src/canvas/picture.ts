import { createSurface } from "./surface.ts";

export function adjustColors(data: Uint8ClampedArray, matrices: readonly number[][]): void {
  for (const matrix of matrices) {
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] as number;
      const g = data[i + 1] as number;
      const b = data[i + 2] as number;
      for (let row = 0; row < 3; row++) {
        const by = (column: number) => matrix[5 * row + column] as number;
        data[i + row] = by(0) * r + by(1) * g + by(2) * b + by(4) * 255;
      }
    }
  }
}

export function adjustedPicture(
  element: HTMLImageElement,
  matrices: readonly number[][],
): CanvasImageSource {
  if (!matrices.length) return element;
  const { naturalWidth: width, naturalHeight: height } = element;
  const { canvas, ctx } = createSurface(width, height);
  ctx.drawImage(element, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  adjustColors(pixels.data, matrices);
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

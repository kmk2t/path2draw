import type { Rgba } from "../core/theme.ts";

const BYTE = 255;

let pixel: CanvasRenderingContext2D | null | undefined;

/** The color that a canvas paints with: of every CSS color, also those that `rgbaOf` does not read. */
export function paintedWith(css: string): Rgba {
  if (pixel === undefined) {
    pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  }
  if (!pixel) return [0, 0, 0, 1];
  pixel.clearRect(0, 0, 1, 1);
  // A color that the browser does not know leaves this one, as on a drawing
  pixel.fillStyle = "#000";
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return [red / BYTE, green / BYTE, blue / BYTE, alpha / BYTE];
}

import { vi } from "vitest";

type Color = number | readonly [r: number, g: number, b: number, alpha?: number];

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export function picture(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => Color,
): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = colorAt(x, y);
      const [r, g, b, alpha = 255] = typeof color === "number" ? [color, color, color] : color;
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = alpha;
    }
  }
  return { width, height, data };
}

export function stubCanvasOfPictures(): void {
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext() {
        let drawn: Picture | undefined;
        return {
          drawImage: (image: Picture) => {
            drawn = image;
          },
          getImageData: () => ({ ...drawn, data: drawn?.data.slice() }),
        };
      }
    },
  );
}

export const asImage = (of: Picture): CanvasImageSource => of as unknown as CanvasImageSource;

export const inBox =
  (left: number, top: number, right: number, bottom: number) =>
  (x: number, y: number): boolean =>
    x >= left && x < right && y >= top && y < bottom;

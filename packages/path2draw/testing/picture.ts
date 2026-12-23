import { vi } from "vitest";

type Gray = number;

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** An opaque gray picture: `grayAt` says how light each pixel is, from 0 to 255. */
export function picture(
  width: number,
  height: number,
  grayAt: (x: number, y: number) => Gray,
): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gray = grayAt(x, y);
      data.set([gray, gray, gray, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** Node has no canvas: this one gives back the pixels of the {@link Picture} drawn on it. */
export function canvasOfPictures(): void {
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

/** What {@link traceImage} takes, in the types of the browser */
export const asImage = (of: Picture): CanvasImageSource => of as unknown as CanvasImageSource;

export const inBox =
  (left: number, top: number, right: number, bottom: number) =>
  (x: number, y: number): boolean =>
    x >= left && x < right && y >= top && y < bottom;

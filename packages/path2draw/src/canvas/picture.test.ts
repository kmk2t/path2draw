import { describe, expect, it } from "vitest";
// colocation-ignore: the matrices are written once, for the canvas and for the SVG
import { colorMatrices } from "../core/color-matrices.ts";
import type { ShapeImage } from "../core/types.ts";
import { adjustColors } from "./picture.ts";

const adjusted = (colors: Partial<ShapeImage>, pixel: number[]) => {
  const data = Uint8ClampedArray.from(pixel);
  adjustColors(data, colorMatrices({ src: "", width: 1, height: 1, ...colors }));
  return [...data];
};

describe("the adjusted colors of an image", () => {
  it.each<[Partial<ShapeImage>, number[], number[]]>([
    [{}, [200, 100, 50, 255], [200, 100, 50, 255]],
    [{ grayscale: 0, sepia: 0, brightness: 1, contrast: 1 }, [9, 8, 7, 6], [9, 8, 7, 6]],
    [{ grayscale: 1 }, [255, 0, 0, 255], [54, 54, 54, 255]],
    [{ grayscale: 0.5 }, [255, 0, 0, 255], [155, 27, 27, 255]],
    [{ sepia: 1 }, [255, 0, 0, 255], [100, 89, 69, 255]],
    [{ brightness: 0 }, [200, 100, 50, 255], [0, 0, 0, 255]],
    [{ brightness: 2 }, [200, 100, 50, 255], [255, 200, 100, 255]],
    [{ contrast: 0 }, [200, 100, 50, 255], [128, 128, 128, 255]],
    [{ contrast: 2 }, [200, 100, 50, 255], [255, 72, 0, 255]],
  ])("%o turns %j into %j", (colors, before, after) => {
    expect(adjusted(colors, before)).toEqual(after);
  });

  it("leaves the opacity of each pixel as it is", () => {
    const all = { grayscale: 1, sepia: 1, brightness: 2, contrast: 2 };
    expect(adjusted(all, [10, 20, 30, 77, 1, 2, 3, 0]).filter((_, i) => i % 4 === 3)).toEqual([
      77, 0,
    ]);
  });

  it("cuts off what is too bright before the contrast, as CSS does", () => {
    expect(adjusted({ brightness: 4, contrast: 0.5 }, [255, 0, 0, 255])[0]).toBe(191);
  });
});

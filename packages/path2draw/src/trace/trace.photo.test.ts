import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asImage, type Picture, picture, stubCanvasOfPictures } from "../../testing/picture.ts";
import { traceImage } from "./trace.ts";

beforeEach(stubCanvasOfPictures);
afterEach(() => vi.unstubAllGlobals());

const [WIDTH, HEIGHT] = [240, 160];

const photo = (of: Picture, colors?: number) =>
  traceImage(asImage(of), { method: "photo", ...(colors ? { colors } : {}) });

const gradient = () =>
  picture(WIDTH, HEIGHT, (x, y) => {
    const share = (x + y) / (WIDTH + HEIGHT);
    return [230 - 200 * share, 60 + 40 * share, 40 + 180 * share];
  });

const wholePicture = expect.stringMatching(/^M0 0(l-?[\d.]+ -?[\d.]+){3,4}z$/);

function sizeOf(d: string): [width: number, height: number] {
  let [x, y, right, bottom] = [0, 0, 0, 0];
  for (const [, dx, dy] of d.matchAll(/l(-?[\d.]+) ?(-?[\d.]+)/g)) {
    [x, y] = [x + Number(dx), y + Number(dy)];
    [right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
  }
  return [right, bottom];
}

const colorsOf = (shapes: Awaited<ReturnType<typeof photo>>) =>
  new Set(shapes.map((shape) => shape.style?.fillStyle));

describe('the method "photo"', () => {
  it.each([2, 5, 16])("covers all of a gradient with at most %i colors", async (colors) => {
    const shapes = await photo(gradient(), colors);
    expect(shapes[0]?.d).toEqual(wholePicture);
    expect(sizeOf(String(shapes[0]?.d))).toEqual([WIDTH, HEIGHT]);
    expect(colorsOf(shapes).size).toBeGreaterThan(1);
    expect(colorsOf(shapes).size).toBeLessThanOrEqual(colors);
  });

  it("uses 8 colors by default", async () => {
    expect(colorsOf(await photo(gradient())).size).toBe(8);
  });

  it("makes few shapes of a grainy gradient", async () => {
    const smooth = gradient();
    const grainy = picture(WIDTH, HEIGHT, (x, y) => {
      const grain = ((x * 7919 + y * 104729) % 17) - 8;
      const i = (y * WIDTH + x) * 4;
      return [0, 1, 2].map((c) => (smooth.data[i + c] ?? 0) + grain) as [number, number, number];
    });
    expect((await photo(grainy)).length).toBeLessThan(30);
  });

  it("is one shape of a picture of one color, also of a very small one", async () => {
    const one = await photo(picture(60, 40, () => [220, 40, 40]));
    expect(one).toEqual([{ d: wholePicture, style: { fillStyle: "#dc2828" } }]);
    expect(await photo(picture(1, 1, () => 0))).toHaveLength(1);
  });

  it("covers the clear parts of a picture too", async () => {
    const onNothing = picture(60, 40, (x) => (x < 20 ? [0, 0, 0, 255] : [0, 0, 0, 0]));
    const shapes = await photo(onNothing);
    expect(sizeOf(String(shapes[0]?.d))).toEqual([60, 40]);
    expect(colorsOf(shapes)).toEqual(new Set(["#ffffff", "#000000"]));
  });
});

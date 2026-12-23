import { type DrawingData, shapeAt } from "path2draw";
import { describe, expect, inject, it } from "vitest";
import { server } from "vitest/browser";
import { drawScene, GOLDEN_RATIO_LIMIT } from "../../testing/color-and-width-fixtures.ts";
import { effects, shadowOfWords } from "../../testing/effects-fixtures.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { compare, loadRaster, newCanvas, svgRaster, writePng } from "../../testing/pixels.ts";
import type { Raster } from "../../testing/render/diff.ts";

const goldenUrls = import.meta.glob<string>("../../testing/golden/effects-*.png", {
  query: "?url",
  import: "default",
  eager: true,
});

async function blobRaster(data: DrawingData, scale = 1): Promise<Raster> {
  const calls = stubEncoder();
  await drawScene(data).drawing.toBlob({ scale });
  return calls[0]?.raster as Raster;
}

async function expectSame(name: string, a: Raster, b: Raster, limit = GOLDEN_RATIO_LIMIT) {
  const { ratio, message } = await compare(`effects.${name}`, a, b);
  expect(ratio, message).toBeLessThan(limit);
}

describe("each effect looks the same on the canvas, in toBlob and in toSVG (testing/golden; UPDATE_GOLDEN=1 writes the ones that do not match)", () => {
  for (const [name, data] of Object.entries(effects)) {
    it(name, async () => {
      const drawn = await blobRaster(data);
      const svg = drawScene(data).drawing.toSVG();
      await expectSame(`svg.${name}`, await svgRaster(svg, 120, 120), drawn);
      const file = `testing/golden/effects-${name}.png`;
      const url = goldenUrls[`../../${file}`];
      const golden = url === undefined ? undefined : await loadRaster(url);
      const matches =
        golden && (await compare(`effects.old.${name}`, golden, drawn)).ratio < GOLDEN_RATIO_LIMIT;
      if (!matches && inject("updateGolden")) {
        const { canvas, ctx } = newCanvas(120, 120);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(drawn.data), 120, 120), 0, 0);
        await writePng(file, canvas);
        return;
      }
      expect(golden, `golden not found: ${name}`).toBeDefined();
      await expectSame(`golden.${name}`, golden as Raster, drawn);
    });
  }

  // Firefox takes another font for sans-serif in an SVG that is an image, also without a shadow
  it.skipIf(server.browser === "firefox")("the words of a text", async () => {
    const svg = drawScene(shadowOfWords).drawing.toSVG();
    await expectSame("svg.words", await svgRaster(svg, 120, 120), await blobRaster(shadowOfWords));
  });

  it("at twice the size, where the shadow and the blur are twice as large", async () => {
    for (const name of [
      "blur-and-shadow",
      "one-shadow-of-a-fill-and-its-line",
      "all-at-once",
    ] as const) {
      const svg = drawScene(effects[name]).drawing.toSVG();
      await expectSame(
        `twice.${name}`,
        await svgRaster(svg, 240, 240),
        await blobRaster(effects[name], 2),
        // WebKit makes a filter in the size of the SVG and enlarges it: the edges are softer
        server.browser === "webkit" ? 0.015 : GOLDEN_RATIO_LIMIT,
      );
    }
  });
});

describe("where a shape with effects is hit", () => {
  it("is where it is hit without them", () => {
    for (const data of Object.values(effects)) {
      const { shapes } = drawScene(data).drawing;
      const plain = shapes.map(({ style, ...shape }) => {
        const { shadowColor: _, blur: __, ...rest } = style;
        return { ...shape, style: rest };
      });
      for (let y = 2; y < 120; y += 9) {
        for (let x = 2; x < 120; x += 9) {
          expect(shapeAt(shapes, x, y)?.id).toBe(shapeAt(plain, x, y)?.id);
        }
      }
    }
  });
});

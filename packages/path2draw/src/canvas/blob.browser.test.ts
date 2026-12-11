import { describe, expect, it, vi } from "vitest";
import { stubEncoder } from "../../testing/encoder.ts";
import { BAD_RATIO_LIMIT, compare, loadRaster } from "../../testing/pixels.ts";
import type { Raster } from "../../testing/render/diff.ts";
import { fixtures } from "../../testing/render/fixtures.ts";
import { renderToBlob } from "./blob.ts";

const scene = fixtures["fill-basic"];
const golden = import.meta.glob<string>("../../testing/fixtures/golden/fill-basic.png", {
  query: "?url",
  import: "default",
  eager: true,
});

function halve(r: Raster): Raster {
  const width = r.width / 2;
  const height = r.height / 2;
  const data = new Uint8ClampedArray(width * height * 4);
  const at = (x: number, y: number, k: number) => r.data[(y * r.width + x) * 4 + k] as number;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 4; k++) {
        const sum =
          at(2 * x, 2 * y, k) +
          at(2 * x + 1, 2 * y, k) +
          at(2 * x, 2 * y + 1, k) +
          at(2 * x + 1, 2 * y + 1, k);
        data[(y * width + x) * 4 + k] = Math.round(sum / 4);
      }
    }
  }
  return { width, height, data };
}

async function expectGolden(name: string, raster: Raster): Promise<void> {
  const url = Object.values(golden)[0] as string;
  const drawn = raster.width === scene.width ? raster : halve(raster);
  const { ratio, message } = await compare(name, await loadRaster(url), drawn);
  expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
}

describe("renderToBlob", () => {
  it("draws the scene with drawScene on a canvas of its size, and hands it over as PNG", async () => {
    const encoded = stubEncoder();
    const blob = await renderToBlob(scene);
    expect(encoded).toHaveLength(1);
    const [call] = encoded as [(typeof encoded)[number]];
    expect([call.kind, call.type, call.quality]).toEqual(["offscreen", "image/png", undefined]);
    expect([call.raster.width, call.raster.height]).toEqual([scene.width, scene.height]);
    await expectGolden("blob.same", call.raster);
    expect(blob).toBe(call.blob);
  });

  it("scale: the canvas is the scene size × scale, and the scene is drawn scaled by scale", async () => {
    const encoded = stubEncoder();
    await renderToBlob(scene, { scale: 2 });
    const [{ raster }] = encoded as [(typeof encoded)[number]];
    expect([raster.width, raster.height]).toEqual([scene.width * 2, scene.height * 2]);
    await expectGolden("blob.scale2", raster);
  });

  it("rounds the size when scale is fractional, and makes it 1 pixel at least", async () => {
    const encoded = stubEncoder();
    await renderToBlob(scene, { scale: 0.5 });
    await renderToBlob(scene, { scale: 1.003 });
    await renderToBlob(scene, { scale: 1e-6 });
    expect(encoded.map((e) => [e.raster.width, e.raster.height])).toEqual([
      [scene.width / 2, scene.height / 2],
      [Math.round(scene.width * 1.003), Math.round(scene.height * 1.003)],
      [1, 1],
    ]);
  });

  it("hands over the type and the quality it is given", async () => {
    const encoded = stubEncoder();
    const blob = await renderToBlob(scene, { type: "image/jpeg", quality: 0.8 });
    expect([encoded[0]?.type, encoded[0]?.quality]).toEqual(["image/jpeg", 0.8]);
    expect(blob.type).toBe("image/jpeg");
  });

  it("beforeDraw paints after the background and before the shapes, in drawing units, and its state does not stay", async () => {
    const encoded = stubEncoder();
    await renderToBlob(scene, {
      scale: 2,
      beforeDraw(ctx) {
        ctx.fillStyle = "#00f";
        ctx.fillRect(0, 0, scene.width / 2, scene.height);
        ctx.globalAlpha = 0.25;
        ctx.translate(scene.width, 0);
      },
    });
    const [call] = encoded as [(typeof encoded)[number]];
    const BLUE = [0, 0, 255, 255];
    const BACKGROUND = [255, 255, 255, 255];
    const SHAPE = [0xe4, 0x57, 0x2e, 255];
    expect(call.pixel(2 * 5, 2 * 5)).toEqual(BLUE);
    expect(call.pixel(2 * 115, 2 * 5)).toEqual(BACKGROUND);
    expect(call.pixel(2 * 40, 2 * 30)).toEqual(SHAPE);
  });

  it("throws RangeError unless scale is a positive finite number", async () => {
    const encoded = stubEncoder();
    for (const scale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(renderToBlob(scene, { scale })).rejects.toBeInstanceOf(RangeError);
    }
    expect(encoded).toHaveLength(0);
  });

  describe("without OffscreenCanvas", () => {
    function withoutOffscreenCanvas() {
      const real = globalThis.OffscreenCanvas;
      // @ts-expect-error simulate an environment without it
      globalThis.OffscreenCanvas = undefined;
      return () => {
        globalThis.OffscreenCanvas = real;
      };
    }

    it("draws on a document canvas, and hands over the same picture with the type and the quality", async () => {
      const encoded = stubEncoder();
      const restore = withoutOffscreenCanvas();
      try {
        await renderToBlob(scene, { scale: 2, type: "image/jpeg", quality: 0.5 });
      } finally {
        restore();
      }
      const [call] = encoded as [(typeof encoded)[number]];
      expect([call.kind, call.type, call.quality]).toEqual(["dom", "image/jpeg", 0.5]);
      await expectGolden("blob.dom", call.raster);
    });

    it("rejects with an Error when the canvas gives no Blob", async () => {
      const toBlob = vi
        .spyOn(HTMLCanvasElement.prototype, "toBlob")
        .mockImplementation((callback) => callback(null));
      const restore = withoutOffscreenCanvas();
      try {
        await expect(renderToBlob(scene)).rejects.toThrow("the canvas could not be encoded");
      } finally {
        restore();
        toBlob.mockRestore();
      }
    });
  });
});

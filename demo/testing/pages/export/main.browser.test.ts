import { type DrawingData, draw } from "path2draw";
import { describe, expect, it, vi } from "vitest";
import {
  fixtures,
  GOLDEN_RATIO_LIMIT,
  goldenLimit,
  drawScene as sceneDrawing,
} from "../../color-and-width-fixtures.ts";
import { stubEncoder } from "../../encoder.ts";
import { $, button, drag, openPage } from "../../page.ts";
import { compare, loadRaster, svgRaster } from "../../pixels.ts";
import type { Raster } from "../../render/diff.ts";
import { eventually } from "../../wait.ts";
import html from "./index.html?raw";

describe("the page export", () => {
  it("downloads a PNG and an SVG file, copies a PNG, and shows the SVG text", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    const files: { name: string; blob: Blob }[] = [];
    const pending: Promise<void>[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      const name = this.download;
      pending.push(
        fetch(this.href)
          .then((response) => response.blob())
          .then((blob) => {
            files.push({ name, blob });
          }),
      );
    });
    const written: ClipboardItem[][] = [];
    vi.spyOn(navigator.clipboard, "write").mockImplementation(async (items) => {
      written.push(items);
    });

    await import("./main.ts");
    expect($("#svg").textContent).toMatch(/^<svg\b[\s\S]*<path\b/);
    expect(button("undo").disabled).toBe(false);
    await drag(canvas, [
      [100, 150],
      [300, 150],
    ]);
    expect($("#svg").textContent?.match(/<path\b/g)).toHaveLength(2);

    const encoded = stubEncoder();
    button("png").click();
    await eventually(() => expect(pending).toHaveLength(1));
    button("svg-file").click();
    await eventually(() => expect(pending).toHaveLength(2));
    await Promise.all(pending);
    expect(files.map((f) => [f.name, f.blob.type])).toEqual([
      ["drawing.png", "image/png"],
      ["drawing.svg", "image/svg+xml"],
    ]);
    expect(await (files[1] as { blob: Blob }).blob.text()).toBe($("#svg").textContent);

    button("copy").click();
    await eventually(() => expect(written).toHaveLength(1));
    const [item] = written[0] as [ClipboardItem];
    expect(item.types).toEqual(["image/png"]);
    expect(await item.getType("image/png")).toBe(encoded[1]?.blob);
    expect(encoded.map((e) => [e.type, e.raster.width, e.raster.height])).toEqual([
      ["image/png", 1600, 1200],
      ["image/png", 800, 600],
    ]);
    const pixel = encoded[0]?.pixel(2 * 200, 2 * 150);
    expect(pixel).toEqual([0, 0, 0, 255]);
    expect($("#status").textContent).toBe("Copied.");
  });

  it("says so when the browser does not let the page copy, and undo removes the last stroke", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    vi.spyOn(navigator.clipboard, "write").mockRejectedValue(
      new DOMException("", "NotAllowedError"),
    );
    await import("./main.ts?second-visit");
    stubEncoder();
    button("copy").click();
    await eventually(() => expect($("#status").textContent).toMatch(/did not let/));
    await drag(canvas, [
      [100, 150],
      [300, 150],
    ]);
    expect($("#svg").textContent?.match(/<path\b/g)).toHaveLength(2);
    button("undo").click();
    expect($("#svg").textContent?.match(/<path\b/g)).toHaveLength(1);
  });
});

const goldenUrls = import.meta.glob<string>("../../golden/*.png", {
  query: "?url",
  import: "default",
  eager: true,
});
const scene = fixtures["fill-basic"];
const SIZE = 120;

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
  const url = goldenUrls["../../golden/fill-basic.png"] as string;
  const drawn = raster.width === SIZE ? raster : halve(raster);
  const { ratio, message } = await compare(name, await loadRaster(url), drawn);
  expect(ratio, message).toBeLessThan(GOLDEN_RATIO_LIMIT);
}

describe("toSVG", () => {
  it("gives text that starts with <svg, without a DOM", () => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:400px;aspect-ratio:4/3";
    document.body.append(canvas);
    const drawing = draw(canvas, { width: 800, height: 600 });
    drawing.update([{ id: "line", d: "M10 10L90 10", style: { strokeStyle: "#111" } }]);
    expect(drawing.toSVG()).toMatch(/^<svg\b[\s\S]*<path\b/);
    drawing.destroy();
  });

  for (const [name, picture] of Object.entries(fixtures)) {
    it(`drawn by the browser as an <img>, it matches the golden: ${name}`, async () => {
      const url = goldenUrls[`../../golden/${name}.png`];
      expect(url, `golden not found: ${name}`).toBeTypeOf("string");
      const { drawing } = sceneDrawing(picture);
      const { ratio, message } = await compare(
        `svg.golden.${name}`,
        await loadRaster(url as string),
        await svgRaster(drawing.toSVG(), SIZE, SIZE),
      );
      expect(ratio, message).toBeLessThan(goldenLimit(name));
    });
  }
});

describe("toBlob", () => {
  it("draws the drawing on a canvas of its size and gives a PNG", async () => {
    const encoded = stubEncoder();
    const { drawing } = sceneDrawing(scene);
    const blob = await drawing.toBlob();
    expect(encoded).toHaveLength(1);
    const [call] = encoded as [(typeof encoded)[number]];
    expect([call.kind, call.type, call.quality]).toEqual(["offscreen", "image/png", undefined]);
    expect([call.raster.width, call.raster.height]).toEqual([SIZE, SIZE]);
    await expectGolden("blob.same", call.raster);
    expect(blob).toBe(call.blob);
  });

  it("scale: the canvas is the size of the drawing times scale, and the drawing is drawn scaled", async () => {
    const encoded = stubEncoder();
    const { drawing } = sceneDrawing(scene);
    await drawing.toBlob({ scale: 2 });
    const [{ raster }] = encoded as [(typeof encoded)[number]];
    expect([raster.width, raster.height]).toEqual([SIZE * 2, SIZE * 2]);
    await expectGolden("blob.scale2", raster);
  });

  it("rounds the size when scale is fractional, and makes it 1 pixel at least", async () => {
    const encoded = stubEncoder();
    const { drawing } = sceneDrawing(scene);
    await drawing.toBlob({ scale: 0.5 });
    await drawing.toBlob({ scale: 1.003 });
    await drawing.toBlob({ scale: 1e-6 });
    expect(encoded.map((e) => [e.raster.width, e.raster.height])).toEqual([
      [SIZE / 2, SIZE / 2],
      [Math.round(SIZE * 1.003), Math.round(SIZE * 1.003)],
      [1, 1],
    ]);
  });

  it("hands over the type and the quality it is given", async () => {
    const encoded = stubEncoder();
    const { drawing } = sceneDrawing(scene);
    const blob = await drawing.toBlob({ type: "image/jpeg", quality: 0.9, scale: 2 });
    expect([encoded[0]?.type, encoded[0]?.quality]).toEqual(["image/jpeg", 0.9]);
    expect([encoded[0]?.raster.width, encoded[0]?.raster.height]).toEqual([SIZE * 2, SIZE * 2]);
    expect(blob.type).toBe("image/jpeg");
  });

  it("beforeDraw paints after the background and before the shapes, in drawing units, and its state does not stay", async () => {
    const encoded = stubEncoder();
    const { drawing } = sceneDrawing(scene);
    await drawing.toBlob({
      scale: 2,
      beforeDraw(ctx) {
        ctx.fillStyle = "#00f";
        ctx.fillRect(0, 0, SIZE / 2, SIZE);
        ctx.globalAlpha = 0.25;
        ctx.translate(SIZE, 0);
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
    const { drawing } = sceneDrawing(scene);
    for (const scale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(drawing.toBlob({ scale })).rejects.toBeInstanceOf(RangeError);
    }
    expect(encoded).toHaveLength(0);
  });

  describe("without OffscreenCanvas", () => {
    function withoutOffscreenCanvas() {
      vi.stubGlobal("OffscreenCanvas", undefined);
      return () => vi.unstubAllGlobals();
    }

    it("draws on a document canvas, and hands over the same picture with the type and the quality", async () => {
      const encoded = stubEncoder();
      const { drawing } = sceneDrawing(scene);
      const restore = withoutOffscreenCanvas();
      try {
        await drawing.toBlob({ scale: 2, type: "image/jpeg", quality: 0.5 });
      } finally {
        restore();
      }
      const [call] = encoded as [(typeof encoded)[number]];
      expect([call.kind, call.type, call.quality]).toEqual(["dom", "image/jpeg", 0.5]);
      await expectGolden("blob.dom", call.raster);
    });

    it("rejects with an Error when the canvas gives no Blob", async () => {
      const { drawing } = sceneDrawing(scene);
      const toBlob = vi
        .spyOn(HTMLCanvasElement.prototype, "toBlob")
        .mockImplementation((callback) => callback(null));
      const restore = withoutOffscreenCanvas();
      try {
        await expect(drawing.toBlob()).rejects.toThrow("the canvas could not be encoded");
      } finally {
        restore();
        toBlob.mockRestore();
      }
    });
  });
});

describe("the SVG of any text", () => {
  it("can be read, says the same, and adds no element", () => {
    const { drawing } = sceneDrawing({
      schema: 2,
      width: 300,
      height: 100,
      shapes: {},
    } as unknown as DrawingData);
    const value = `</tspan><script>&"'\0\x1b\ud800 \u{1f600}\ta`;
    drawing.update([
      {
        id: "a",
        d: "M0 0H200V24H0Z",
        text: { value, size: 20, family: "serif" },
        style: { fillStyle: `"><script>`, shadowColor: "#000", shadowOffsetX: 2 },
      },
    ]);
    const svg = new DOMParser().parseFromString(drawing.toSVG(), "image/svg+xml");
    expect(svg.querySelector("parsererror, script")).toBeNull();
    expect(svg.querySelector("text")?.getAttribute("fill")).toBe(`"><script>`);
    expect(svg.querySelector("tspan")?.textContent).toBe(`</tspan><script>&"' \u{1f600}\ta`);
    expect(svg.querySelector("g")?.getAttribute("filter")).toBe("url(#p2d-a)");
  });
});

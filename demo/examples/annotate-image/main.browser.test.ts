import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { drawAcross, exportAs, red } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { appCanvas, frames, openPage, pixel } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page annotate-image", () => {
  it("the app is the shape of the picture, shows it, and draws red lines on it", async () => {
    openPage(html);
    await import("./main.ts");
    await frames();
    const canvas = appCanvas();
    const box = canvas.getBoundingClientRect();
    expect(box.width / box.height).toBeCloseTo(960 / 640, 1);
    // the sky of the picture, not the white of an empty drawing
    const [r, g, b] = pixel(canvas, 0.5, 0.02);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(200);
    expect(g).toBeGreaterThan(0);
    await drawAcross(canvas, 0.3);
    expect(red(pixel(canvas, 0.5, 0.3))).toBe(true);
    // the lines are over the picture, which is still there beside them
    expect(pixel(canvas, 0.5, 0.02)).toEqual([r, g, b, 255]);
  });
});

describe("mountDrawingApp with backgroundImage", () => {
  function screenshot(): HTMLCanvasElement {
    const picture = document.createElement("canvas");
    picture.width = 640;
    picture.height = 400;
    const ctx = picture.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = "#2f9e44";
    ctx.fillRect(0, 0, 640, 400);
    return picture;
  }

  function mountOn(picture: CanvasImageSource, options: Parameters<typeof mountDrawingApp>[1]) {
    const container = document.createElement("div");
    container.style.cssText = "height:600px;width:800px";
    document.body.append(container);
    mountDrawingApp(container, { backgroundImage: picture, color: "#e03131", ...options });
    return container;
  }

  it("is the shape of the picture, shows it, and draws red lines on it", async () => {
    const container = mountOn(screenshot(), {});
    await frames();
    const canvas = appCanvas(container);
    const box = canvas.getBoundingClientRect();
    expect(box.width / box.height).toBeCloseTo(640 / 400, 1);
    expect(pixel(canvas, 0.5, 0.25)).toEqual([47, 158, 68, 255]);
    await drawAcross(canvas);
    expect(red(pixel(canvas, 0.5, 0.5))).toBe(true);
  });

  it("PNG saves the picture with the lines, one pixel per unit; SVG has the lines only", async () => {
    const encoded = stubEncoder();
    const files: { fileName: string; format: string; blob: Blob }[] = [];
    const container = mountOn(screenshot(), {
      fileName: "annotated",
      onExport: (file) => {
        files.push(file);
      },
    });
    await drawAcross(appCanvas(container));

    await exportAs(container, "png");
    await vi.waitFor(() => expect(files).toHaveLength(1));
    const [png] = encoded;
    expect(files[0]?.fileName).toBe("annotated.png");
    expect([png?.raster.width, png?.raster.height]).toEqual([640, 400]);
    expect(png?.pixel(20, 20)).toEqual([47, 158, 68, 255]);
    expect(red(png?.pixel(320, 200) ?? [])).toBe(true);

    await exportAs(container, "svg");
    await vi.waitFor(() => expect(files).toHaveLength(2));
    expect(files[1]?.fileName).toBe("annotated.svg");
    expect(await files[1]?.blob.text()).not.toMatch(/<rect|<image/);
  });

  it("refuses a picture that has not loaded", () => {
    const container = document.createElement("div");
    document.body.append(container);
    expect(() => mountDrawingApp(container, { backgroundImage: new Image() })).toThrow(TypeError);
  });
});

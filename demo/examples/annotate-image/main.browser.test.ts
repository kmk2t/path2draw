import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { drawAcross, drawLine, exportAs, red } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { appCanvas, openPage, pixel } from "../../testing/page.ts";
import { paperBox } from "../../testing/paper.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

describe("the page annotate-image", () => {
  it("the app is the shape of the picture, shows it, and draws red lines on it", async () => {
    openPage(html);
    await import("./main.ts");
    const canvas = appCanvas();
    await eventually(() => {
      const [r, g, b] = pixel(canvas, 0.5, 0.02);
      expect(b).toBeGreaterThan(200);
      expect(r).toBeLessThan(200);
      expect(g).toBeGreaterThan(0);
    });
    const box = paperBox(canvas);
    expect(box.width / box.height).toBeCloseTo(960 / 640, 1);
    const [r, g, b] = pixel(canvas, 0.5, 0.02);
    drawLine(canvas, [0.25, 0.3], [0.75, 0.3]);
    await eventually(() => expect(red(pixel(canvas, 0.5, 0.3))).toBe(true));
    const [afterR, afterG, afterB, afterAlpha] = pixel(canvas, 0.5, 0.02);
    expect(
      Math.max(Math.abs(afterR - r), Math.abs(afterG - g), Math.abs(afterB - b)),
    ).toBeLessThanOrEqual(2);
    expect(afterAlpha).toBe(255);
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
    const canvas = appCanvas(container);
    await eventually(() => expect(pixel(canvas, 0.5, 0.25)).toEqual([47, 158, 68, 255]));
    const box = paperBox(canvas);
    expect(box.width / box.height).toBeCloseTo(640 / 400, 1);
    drawLine(canvas, [0.25, 0.5], [0.75, 0.5]);
    await eventually(() => expect(red(pixel(canvas, 0.5, 0.5))).toBe(true));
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
    await eventually(() => expect(files).toHaveLength(1));
    const [png] = encoded;
    expect(files[0]?.fileName).toBe("annotated.png");
    expect([png?.raster.width, png?.raster.height]).toEqual([640, 400]);
    expect(png?.pixel(20, 20)).toEqual([47, 158, 68, 255]);
    expect(red(png?.pixel(320, 200) ?? [])).toBe(true);

    await exportAs(container, "svg");
    await eventually(() => expect(files).toHaveLength(2));
    expect(files[1]?.fileName).toBe("annotated.svg");
    expect(await files[1]?.blob.text()).not.toMatch(/<rect|<image/);
  });

  it("refuses a picture that has not loaded", () => {
    const container = document.createElement("div");
    document.body.append(container);
    expect(() => mountDrawingApp(container, { backgroundImage: new Image() })).toThrow(TypeError);
  });
});

import { draw, shapeAt } from "path2draw";
import { describe, expect, inject, it, onTestFinished } from "vitest";
import { server } from "vitest/browser";
import {
  fixtures,
  GOLDEN_RATIO_LIMIT,
  goldenLimit,
  drawScene as sceneDrawing,
} from "../../testing/color-and-width-fixtures.ts";
import { around, button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import { compare, loadRaster, newCanvas, readRaster, writePng } from "../../testing/pixels.ts";
import { addShape, matrixOf, shapeOf } from "../../testing/shapes.ts";
import html from "./index.html?raw";

type Rgba = readonly [number, number, number, number];
const red = ([r, g, b, a]: Rgba) => r > 150 && g < 100 && b < 100 && a > 200;
const blue = ([r, , b, a]: Rgba) => r < 100 && b > 150 && a > 200;

const input = (id: string) =>
  document.querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;
function set(id: string, value: string) {
  const field = input(id);
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
function setFill(on: boolean) {
  const box = input("fill");
  box.checked = on;
  box.dispatchEvent(new Event("change", { bubbles: true }));
}

const green = ([r, g, b, a]: Rgba) => r < 100 && g > 120 && b < 100 && a > 200;

describe("the page color-and-width", () => {
  it("draws the styled shapes, and a changed color and width apply to the next stroke, not to the old ones", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    expect(isDark(canvas, 200, 100)).toBe(true);
    expect(around(canvas, 200, 300).some(red)).toBe(true);
    expect(isWhite(canvas, 500, 300)).toBe(true);
    expect(isWhite(canvas, 100 + 8 * 3 + 4, 100 + 12)).toBe(true);

    const besideThinLineInsideWideLine = 12;
    await drag(canvas, [
      [100, 500],
      [300, 500],
    ]);
    expect(around(canvas, 200, 500).some(blue)).toBe(true);
    expect(isWhite(canvas, 200, 500 + besideThinLineInsideWideLine)).toBe(true);

    set("color", "#cc3333");
    set("width", "40");
    await drag(canvas, [
      [100, 400],
      [300, 400],
    ]);
    expect(around(canvas, 200, 400).every(red)).toBe(true);
    expect(around(canvas, 200, 400 + besideThinLineInsideWideLine).every(red)).toBe(true);
    expect(around(canvas, 200, 500).some(blue)).toBe(true);
    expect(around(canvas, 200, 500).some(red)).toBe(false);
  });

  it("a rectangle is filled only while Fill is on, and Restyle changes the last shape in one undo step", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    button("rect").click();
    expect(button("rect").getAttribute("aria-pressed")).toBe("true");
    expect(button("pen").getAttribute("aria-pressed")).toBe("false");
    await drag(canvas, [
      [450, 150],
      [700, 300],
    ]);
    expect(around(canvas, 450, 225).some(blue)).toBe(true);
    expect(isWhite(canvas, 575, 225)).toBe(true);

    setFill(true);
    set("color", "#cc3333");
    await drag(canvas, [
      [450, 350],
      [700, 500],
    ]);
    expect(around(canvas, 575, 425).every(red)).toBe(true);
    expect(isWhite(canvas, 575, 225)).toBe(true);

    setFill(false);
    await drag(canvas, [
      [100, 450],
      [350, 580],
    ]);
    expect(isWhite(canvas, 225, 515)).toBe(true);

    set("color", "#2f9e44");
    set("width", "20");
    setFill(true);
    button("restyle").click();
    await frames();
    expect(around(canvas, 225, 515).every(green)).toBe(true);
    expect(around(canvas, 100, 515).every(green)).toBe(true);
    expect(around(canvas, 575, 425).every(red)).toBe(true);

    setFill(false);
    button("restyle").click();
    await frames();
    expect(isWhite(canvas, 225, 515)).toBe(true);
    button("undo").click();
    await frames();
    expect(around(canvas, 225, 515).every(green)).toBe(true);
    expect(button("restyle").disabled).toBe(false);
  });
});

describe("style and restyle of a drawing", () => {
  function circleDrawing() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:800px;height:600px";
    document.body.append(canvas);
    const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", maxPixelRatio: 1 });
    onTestFinished(() => drawing.destroy());
    const circle = addShape(drawing, (path) => path.arc(400, 300, 100, 0, Math.PI * 2), {
      fillStyle: "#36c",
      strokeStyle: "#111",
      lineWidth: 4,
    });
    return { canvas, drawing, circle };
  }

  it("update lays the style over the old one, takes a property away with undefined, and each update is one undo step", async () => {
    const { canvas, drawing, circle } = circleDrawing();
    drawing.update([{ id: circle, style: { fillStyle: "#c33", lineWidth: 12 } }]);
    expect(shapeOf(drawing, circle)?.style).toEqual({
      fillStyle: "#c33",
      strokeStyle: "#111",
      lineWidth: 12,
    });
    const { lineWidth = 1 } = shapeOf(drawing, circle)?.style ?? {};
    drawing.update([{ id: circle, style: { lineWidth: lineWidth + 8 } }]);
    expect(shapeOf(drawing, circle)?.style.lineWidth).toBe(20);
    await frames();
    const center = [400, 300] as const;
    const insideOutline = [400 + 100 + 8, 300] as const;
    const outsideOutline = [400 + 100 + 20, 300] as const;
    expect(around(canvas, ...center).every(red)).toBe(true);
    expect(isDark(canvas, ...insideOutline)).toBe(true);
    expect(isWhite(canvas, ...outsideOutline)).toBe(true);

    drawing.update([{ id: circle, style: { fillStyle: undefined } }]);
    expect(shapeOf(drawing, circle)?.style.fillStyle).toBeUndefined();
    await frames();
    expect(isWhite(canvas, ...center)).toBe(true);
    drawing.undo();
    expect(shapeOf(drawing, circle)?.style.fillStyle).toBe("#c33");
    await frames();
    expect(around(canvas, ...center).every(red)).toBe(true);
    expect(drawing.shapes[0]?.id).toBe(circle);
    drawing.undo();
    drawing.undo();
    expect(shapeOf(drawing, circle)?.style).toEqual({
      fillStyle: "#36c",
      strokeStyle: "#111",
      lineWidth: 4,
    });
  });

  it("get gives the style a shape was added with, and the identity until it moves", () => {
    const { drawing } = circleDrawing();
    const bare = addShape(drawing, "M0 0L10 10", { strokeStyle: "#111" });
    expect(shapeOf(drawing, bare)?.style).toEqual({ strokeStyle: "#111" });
    expect(shapeOf(drawing, bare)?.transform).toBeUndefined();
    expect(matrixOf(shapeOf(drawing, bare)).isIdentity).toBe(true);
  });
});

const goldenUrls = import.meta.glob<string>("../../testing/golden/*.png", {
  query: "?url",
  import: "default",
  eager: true,
});

function withoutPath2D<T>(run: () => T): T {
  const real = globalThis.Path2D;
  (globalThis as { Path2D?: typeof Path2D }).Path2D = undefined;
  try {
    expect(globalThis.Path2D).toBeUndefined();
    return run();
  } finally {
    globalThis.Path2D = real;
  }
}

function rasterOf(canvas: HTMLCanvasElement) {
  return readRaster(canvas.getContext("2d") as CanvasRenderingContext2D, 120, 120);
}

// WebKit on Linux (as on CI) draws the corner of miter-limit, which is at the miter limit, in another
// shape than the golden: the tip of the miter differs. WebKit on macOS draws it as the golden does.
// So WebKit does not compare that one golden; the other goldens and browsers compare as usual.
const notComparedHere = (name: string) => server.browser === "webkit" && name === "miter-limit";

describe("the canvas matches the golden images (testing/golden; UPDATE_GOLDEN=1 writes the ones that do not match)", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it.skipIf(notComparedHere(name))(name, async () => {
      const file = `testing/golden/${name}.png`;
      const url = goldenUrls[`../../${file}`];
      const { canvas } = sceneDrawing(scene);
      const drawn = rasterOf(canvas);
      const diff =
        url === undefined
          ? undefined
          : await compare(`canvas.golden.${name}`, await loadRaster(url), drawn);
      // A browser may encode the same picture into other bytes, so only a picture that does not match is written
      if (diff === undefined || (inject("updateGolden") && diff.ratio >= GOLDEN_RATIO_LIMIT)) {
        const copy = newCanvas(120, 120);
        copy.ctx.drawImage(canvas, 0, 0);
        await writePng(file, copy.canvas);
        return;
      }
      expect(diff.ratio, diff.message).toBeLessThan(goldenLimit(name));
    });
  }
});

describe("without Path2D (as in a canvas library for Node), the canvas draws each shape the same way", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it.skipIf(notComparedHere(name))(`matches the golden: ${name}`, async () => {
      const url = goldenUrls[`../../testing/golden/${name}.png`];
      expect(url, `golden not found: ${name}`).toBeTypeOf("string");
      const { canvas, drawing } = sceneDrawing(scene);
      withoutPath2D(() => drawing.redraw());
      const { ratio, message } = await compare(
        `canvas.no-path2d.golden.${name}`,
        await loadRaster(url as string),
        rasterOf(canvas),
      );
      expect(ratio, message).toBeLessThan(goldenLimit(name));
    });
  }

  it("the state of the context (transform, alpha) is restored after the shapes", async () => {
    const seen: { alpha: number; matrix: number[] }[] = [];
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:120px;height:120px";
    document.body.append(canvas);
    const drawing = draw(canvas, {
      data: fixtures.transform,
      maxPixelRatio: 1,
      afterDraw(ctx) {
        const t = ctx.getTransform();
        seen.push({ alpha: ctx.globalAlpha, matrix: [t.a, t.b, t.c, t.d, t.e, t.f] });
      },
    });
    onTestFinished(() => drawing.destroy());
    await frames();
    seen.length = 0;
    withoutPath2D(() => drawing.redraw());
    expect(seen).toEqual([{ alpha: 1, matrix: [1, 0, 0, 1, 0, 0] }]);
  });
});

describe("paths of the canvas", () => {
  it("a second redraw of the same shapes does not rebuild their Path2D", async () => {
    const { drawing } = sceneDrawing(fixtures["fill-basic"]);
    const real = globalThis.Path2D;
    let made = 0;
    globalThis.Path2D = class extends real {
      constructor(d?: string | Path2D) {
        super(d);
        made++;
      }
    };
    try {
      drawing.redraw();
      const first = made;
      drawing.redraw();
      expect(made).toBe(first);
    } finally {
      globalThis.Path2D = real;
    }
  });

  it("a freehand stroke is a standard Path2D (hit by isPointInStroke)", async () => {
    const { canvas, drawing } = sceneDrawing(fixtures.freehand);
    const [stroke] = drawing.shapes;
    const path = new Path2D(stroke?.d);
    const ctx = newCanvas(120, 120).ctx;
    ctx.lineWidth = 4;
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(ctx.isPointInStroke(path, 20.13, 70.19)).toBe(true);
    expect(ctx.isPointInStroke(path, 60, 5)).toBe(false);
    expect(shapeAt(drawing.shapes, 10, 100)).toBe(stroke);
  });
});

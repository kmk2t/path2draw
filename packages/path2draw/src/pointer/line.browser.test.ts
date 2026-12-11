import { afterEach, describe, expect, it } from "vitest";
import { BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "../../testing/pixels.ts";
// colocation-ignore: the pixels of the line lineTool writes are only seen where draw paints it
import { type Drawing, draw } from "./attach.ts";
import { type LineToolOptions, lineTool } from "./line.ts";

const LEFT = 20;
const TOP = 30;
const WIDTH = 800;
const HEIGHT = 600;

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

function board(options: LineToolOptions = {}, shown = 400) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${shown}px;aspect-ratio:${WIDTH}/${HEIGHT}`;
  document.body.append(canvas);
  const drawing = draw(canvas, {
    width: WIDTH,
    height: HEIGHT,
    background: "#ffffff",
    tool: lineTool({ strokeStyle: "#1d4ed8", lineWidth: 12, ...options }),
  });
  cleanup.push(() => {
    drawing.destroy();
    canvas.remove();
  });
  const fire = (type: string, x: number, y: number): void => {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType: "mouse",
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: LEFT + (x * shown) / WIDTH,
        clientY: TOP + (y * shown) / WIDTH,
      }),
    );
  };
  const drag = (from: readonly [number, number], to: readonly [number, number]): void => {
    fire("pointerdown", ...from);
    fire("pointermove", ...to);
    fire("pointerup", ...to);
  };
  const pixelAt = (x: number, y: number): [number, number, number, number] => {
    drawing.redraw();
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const k = canvas.width / WIDTH;
    const { data } = ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1);
    return [data[0] as number, data[1] as number, data[2] as number, data[3] as number];
  };
  return { canvas, drawing, drag, pixelAt };
}

const white = (rgb: readonly number[]): boolean => rgb.slice(0, 3).every((v) => v > 235);
const blue = ([r, , b]: readonly number[]): boolean => (b as number) - (r as number) > 100;

const shapes = (drawing: Drawing) =>
  Object.values(
    (JSON.parse(JSON.stringify(drawing)) as { shapes: Record<string, { d?: string }> }).shapes,
  );

async function svgRaster(drawing: Drawing) {
  const url = URL.createObjectURL(new Blob([drawing.toSVG()], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ctx } = newCanvas(WIDTH, HEIGHT);
    ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
    return readRaster(ctx, WIDTH, HEIGHT);
  } finally {
    URL.revokeObjectURL(url);
  }
}

describe("lineTool in a browser", () => {
  it("a drag draws the line: the color and the width are on the pixels, and toSVG() puts it in the same place", async () => {
    const b = board({}, WIDTH);
    b.drag([100, 100], [500, 300]);
    expect(shapes(b.drawing)).toHaveLength(1);
    expect(shapes(b.drawing)[0]).toMatchObject({
      type: "path",
      d: "M100 100L500 300",
      style: { strokeStyle: "#1d4ed8", lineWidth: 12, lineCap: "round", lineJoin: "round" },
    });
    expect(blue(b.pixelAt(300, 200))).toBe(true);
    expect(blue(b.pixelAt(300, 200 + 9))).toBe(false);
    expect(blue(b.pixelAt(300, 200 - 9))).toBe(false);
    expect(white(b.pixelAt(300, 200 + 40))).toBe(true);
    expect(blue(b.pixelAt(96, 98))).toBe(true);
    expect(white(b.pixelAt(86, 94))).toBe(true);

    b.drawing.redraw();
    const onCanvas = readRaster(
      b.canvas.getContext("2d") as CanvasRenderingContext2D,
      WIDTH,
      HEIGHT,
    );
    const { ratio, message } = await compare("line-tool", await svgRaster(b.drawing), onCanvas);
    expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
  });

  it("lineCap decides the end: a butt end stops at the end point", () => {
    const b = board({ lineCap: "butt" });
    b.drag([100, 300], [500, 300]);
    expect(blue(b.pixelAt(104, 300))).toBe(true);
    expect(white(b.pixelAt(94, 300))).toBe(true);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "../../testing/pixels.ts";
// colocation-ignore: the pixels of the dot penTool writes are only seen where draw paints it
import { type Drawing, draw } from "./attach.ts";
import { penTool } from "./pen.ts";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

const frames = async (n: number): Promise<void> => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
};

const INK = "#e00000";
const LINE_WIDTH = 24;

function setup() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
  document.body.append(canvas);
  const drawing = draw(canvas, {
    width: 800,
    height: 600,
    background: "#ffffff",
    tool: penTool({ strokeStyle: INK, lineWidth: LINE_WIDTH }),
  });
  cleanup.push(() => {
    drawing.destroy();
    canvas.remove();
  });
  return { canvas, drawing };
}

function tap(canvas: HTMLCanvasElement, x: number, y: number): void {
  for (const type of ["pointerdown", "pointerup"]) {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
      }),
    );
  }
}

function inkAt(canvas: HTMLCanvasElement, x: number, y: number, radius: number): number {
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const k = canvas.width / 800;
  const r = Math.ceil(radius * k);
  const data = ctx.getImageData(Math.round(x * k) - r, Math.round(y * k) - r, 2 * r, 2 * r).data;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i] as number) > 180 && (data[i + 1] as number) < 80) n++;
  }
  return n;
}

async function svgRaster(drawing: Drawing, canvas: HTMLCanvasElement) {
  const url = URL.createObjectURL(new Blob([drawing.toSVG()], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ctx } = newCanvas(canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return readRaster(ctx, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

describe("penTool: a tap", () => {
  it("shows a dot on the canvas, at the point that was tapped", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    await frames(3);
    expect(drawing.paths.length).toBe(1);
    const k = canvas.width / 800;
    const inside = inkAt(canvas, 300, 200, 20);
    const area = Math.PI * (LINE_WIDTH / 2) ** 2 * k * k;
    expect(inside).toBeGreaterThan(area * 0.7);
    expect(inside).toBeLessThan(area * 1.3);
    expect(inkAt(canvas, 100, 100, 20)).toBe(0);
  });

  it("is the same picture as toSVG()", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    tap(canvas, 520.5, 410.25);
    await frames(3);
    expect(drawing.paths.length).toBe(2);
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const shown = readRaster(ctx, canvas.width, canvas.height);
    const { ratio, message } = await compare(
      "tap.canvas-vs-svg",
      await svgRaster(drawing, canvas),
      shown,
    );
    expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
    expect(inkAt(canvas, 520.5, 410.25, 20)).toBeGreaterThan(0);
  });

  it("goes away with undo, and comes back with redo", async () => {
    const { canvas, drawing } = setup();
    tap(canvas, 300, 200);
    await frames(3);
    expect(inkAt(canvas, 300, 200, 20)).toBeGreaterThan(0);
    drawing.undo();
    await frames(3);
    expect(inkAt(canvas, 300, 200, 20)).toBe(0);
    drawing.redo();
    await frames(3);
    expect(inkAt(canvas, 300, 200, 20)).toBeGreaterThan(0);
  });
});

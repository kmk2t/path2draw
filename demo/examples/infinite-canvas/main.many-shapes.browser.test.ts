import { type Drawing, draw, eraserTool, moveTool, penTool } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { frames, uncaptured } from "../../testing/page.ts";
import { eventually } from "../../testing/wait.ts";

const WIDTH = 600;
const HEIGHT = 400;
const COUNT = 400;
const COLORS = ["#000000", "#c00000", "#0000c0"];
/** The edges are smoothed a little differently in a part of the canvas; a shape that is missing or left behind differs by more */
const EDGE_SMOOTHING = 128;

type Data = Parameters<Drawing["update"]>[0];

/** Lines all over the canvas, in an order that mixes the places */
const lines = (): Data =>
  Array.from({ length: COUNT }, (_, i) => {
    const x = (i * 137) % (WIDTH - 60);
    const y = (i * 89) % (HEIGHT - 40);
    return {
      id: `line-${i}`,
      d: `M${x} ${y}C${x + 20} ${y + 40} ${x + 40} ${y - 10} ${x + 60} ${y + 30}${`L${x + 50} ${y + 35}`.repeat(4)}`,
      style: { strokeStyle: COLORS[i % 3] as string, lineWidth: 5, lineCap: "round" as const },
    };
  });

function mount() {
  const canvas = uncaptured(document.createElement("canvas"));
  canvas.style.cssText = `display:block;width:${WIDTH}px;height:${HEIGHT}px`;
  document.body.append(canvas);
  const drawing = draw(canvas, { maxPixelRatio: 1, background: "#ffffff" });
  onTestFinished(() => drawing.destroy());
  return { canvas, drawing };
}

const pixelsOf = (canvas: HTMLCanvasElement) =>
  (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  ).data;

/** The pixels that differ from the same shapes painted one after the other */
function wrongPixels(canvas: HTMLCanvasElement, drawing: Drawing): number {
  const plain = document.createElement("canvas");
  plain.width = canvas.width;
  plain.height = canvas.height;
  const ctx = plain.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, plain.width, plain.height);
  const { left, top } = canvas.getBoundingClientRect();
  const from = drawing.pointOf({ clientX: left, clientY: top });
  const to = drawing.pointOf({ clientX: left + WIDTH, clientY: top });
  const scale = WIDTH / (to.x - from.x);
  for (const { d, style, transform } of drawing.shapes) {
    ctx.setTransform(scale, 0, 0, scale, -from.x * scale, -from.y * scale);
    if (transform)
      ctx.transform(...(transform as [number, number, number, number, number, number]));
    ctx.strokeStyle = style.strokeStyle ?? "";
    ctx.lineWidth = style.lineWidth ?? 1;
    ctx.lineCap = style.lineCap ?? "butt";
    ctx.lineJoin = style.lineJoin ?? "miter";
    ctx.stroke(new Path2D(d));
  }
  const seen = pixelsOf(canvas);
  const expected = pixelsOf(plain);
  let wrong = 0;
  for (let p = 0; p < seen.length; p += 4) {
    const differs = [0, 1, 2].some(
      (c) => Math.abs((seen[p + c] as number) - (expected[p + c] as number)) > EDGE_SMOOTHING,
    );
    if (differs) wrong++;
  }
  return wrong;
}

/** A handful of pixels on the edges of 400 lines; one line left out is over 200 */
const FEW = 40;

function pointer(canvas: HTMLCanvasElement, type: string, x: number, y: number) {
  const { left, top } = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: "mouse",
      buttons: 1,
      clientX: left + x,
      clientY: top + y,
    }),
  );
}

async function drag(canvas: HTMLCanvasElement, x: number, y: number, whilePressed = () => {}) {
  pointer(canvas, "pointerdown", x, y);
  for (let step = 1; step <= 5; step++) {
    pointer(canvas, "pointermove", x + step * 20, y + step * 12);
    await frames(1);
  }
  whilePressed();
  pointer(canvas, "pointerup", x + 100, y + 60);
  await frames();
}

async function crowded() {
  const { canvas, drawing } = mount();
  drawing.update(lines());
  await frames();
  return { canvas, drawing };
}

describe("a drawing with many shapes looks as if every shape were painted on each redraw", () => {
  it("at first, and after shapes are drawn, moved, erased, restyled and undone", async () => {
    const { canvas, drawing } = await crowded();
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);

    drawing.lineWidth = 8;
    drawing.tool = penTool();
    await drag(canvas, 100, 100);
    expect(drawing.shapes).toHaveLength(COUNT + 1);
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);

    drawing.tool = moveTool();
    const [x, y] = [(200 * 137) % (WIDTH - 60), (200 * 89) % (HEIGHT - 40)];
    await drag(canvas, x, y);
    expect(drawing.shapes.some((shape) => shape.transform)).toBe(true);
    // The frame around the selected shape is not one of the shapes
    drawing.select([]);
    await frames();
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);

    drawing.tool = eraserTool();
    await drag(canvas, 300, 200);
    expect(drawing.shapes.length).toBeLessThan(COUNT);
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);

    drawing.update([{ id: drawing.shapes[3]?.id ?? "", style: { strokeStyle: "#00c000" } }]);
    await frames();
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);

    drawing.undo();
    drawing.undo();
    await frames();
    expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);
  });

  it("after the view moves, and once a zoom rests", async () => {
    const { canvas, drawing } = await crowded();
    for (const [x, y] of [
      [30, 0],
      [-50, 20],
      [0, -300],
    ] as const) {
      drawing.changeCanvas({ scrollBy: { x, y } });
      await frames();
      expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW);
    }
    drawing.changeCanvas({ reset: true });
    for (const zoom of [1.3, 0.9, 0.4]) {
      drawing.changeCanvas({ zoom });
      await eventually(() => expect(wrongPixels(canvas, drawing)).toBeLessThan(FEW));
    }
  });
});
// 時間を測るための一時的な行

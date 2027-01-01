import { draw, penTool, zoomGestures } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { frames, uncaptured } from "../../testing/page.ts";

const LEFT = 20;
const TOP = 30;
const FILL = "#1c7ed6";

type Options = NonNullable<Parameters<typeof draw>[1]>;
type At = { clientX: number; clientY: number };

/** The client point of (x, y) at the start: one drawing unit per CSS pixel, (0, 0) at the top left. */
const clientOf = (x: number, y: number): At => ({ clientX: LEFT + x, clientY: TOP + y });

const near = (x: number, y: number) => ({ x: expect.closeTo(x, 6), y: expect.closeTo(y, 6) });

function setup(options: Options = {}) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:400px;height:300px`;
  document.body.append(canvas);
  uncaptured(canvas);
  const drawing = draw(canvas, {
    background: "#ffffff",
    tool: penTool({ strokeStyle: "#000000", lineWidth: 6 }),
    zoom: zoomGestures(),
    ...options,
  });
  onTestFinished(() => {
    drawing.destroy();
    canvas.remove();
  });
  const pointer = (type: string, at: At, init: PointerEventInit = {}) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        ...at,
        ...init,
      }),
    );
  const wheel = (at: At, init: WheelEventInit) =>
    canvas.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
    );
  /** The color of the canvas bitmap under a client point. */
  const rgbAt = ({ clientX, clientY }: At): [number, number, number] => {
    const box = canvas.getBoundingClientRect();
    const scale = canvas.width / box.width;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const { data } = ctx.getImageData(
      Math.round((clientX - box.left) * scale),
      Math.round((clientY - box.top) * scale),
      1,
      1,
    );
    return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
  };
  return { canvas, drawing, pointer, wheel, rgbAt, pointAt: (at: At) => drawing.pointOf(at) };
}

const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
const two = { pointerType: "touch", pointerId: 12, isPrimary: false };
const isBlue = ([r, g, b]: [number, number, number]) => b > 150 && r < 100 && g < 160;
const isWhite = ([r, g, b]: [number, number, number]) => r > 240 && g > 240 && b > 240;
const isDark = ([r, g, b]: [number, number, number]) => r < 100 && g < 100 && b < 100;

describe("draw without width and height: an infinite canvas", () => {
  it("starts with (0, 0) at the top left, at one drawing unit per CSS pixel", () => {
    const { drawing, pointAt } = setup();
    expect([drawing.width, drawing.height]).toEqual([Infinity, Infinity]);
    expect(drawing.view).toMatchObject({ fit: { width: 400 }, zoom: 1 });
    expect(pointAt(clientOf(0, 0))).toMatchObject(near(0, 0));
    expect(pointAt(clientOf(400, 300))).toMatchObject(near(400, 300));
  });

  it("the wheel scrolls past every edge at zoom 1, and the page does not scroll", () => {
    const { wheel, pointAt } = setup();
    const at = clientOf(0, 0);
    expect(wheel(at, { deltaY: -500 })).toBe(false);
    expect(wheel(at, { deltaX: -300 })).toBe(false);
    expect(pointAt(at)).toMatchObject(near(-300, -500));
    wheel(at, { deltaY: 9000 });
    wheel(at, { deltaY: 7000, shiftKey: true });
    expect(pointAt(at)).toMatchObject(near(6700, 8500));
  });

  it("two fingers scroll past every edge", () => {
    const { drawing, pointer, pointAt } = setup();
    pointer("pointerdown", clientOf(100, 100), one);
    pointer("pointerdown", clientOf(200, 100), two);
    pointer("pointermove", clientOf(250, 200), one);
    pointer("pointermove", clientOf(350, 200), two);
    pointer("pointerup", clientOf(250, 200), one);
    pointer("pointerup", clientOf(350, 200), two);
    expect(drawing.view.zoom).toBeCloseTo(1);
    expect(pointAt(clientOf(0, 0))).toMatchObject(near(-150, -100));
    expect(drawing.shapes).toHaveLength(0);
  });

  it("scrollBy goes any distance in every direction", () => {
    const { drawing, pointAt } = setup();
    drawing.changeCanvas({ scrollBy: { x: -100_000, y: -50_000 } });
    expect(pointAt(clientOf(0, 0))).toMatchObject(near(-100_000, -50_000));
    drawing.changeCanvas({ scrollBy: { x: 300_000, y: 250_000 } });
    expect(pointAt(clientOf(0, 0))).toMatchObject(near(200_000, 200_000));
  });

  it("zooms out to 10% with the wheel and changeCanvas, and no further", () => {
    const { drawing, wheel, pointAt } = setup();
    const at = clientOf(200, 150);
    for (let i = 0; i < 60; i++) wheel(at, { deltaY: 100, ctrlKey: true });
    expect(drawing.view.zoom).toBe(0.1);
    expect(pointAt(at)).toMatchObject(near(200, 150));
    expect(pointAt(clientOf(400, 300))).toMatchObject(near(2200, 1650));
    drawing.changeCanvas({ zoom: 0.01 });
    expect(drawing.view.zoom).toBe(0.1);
    drawing.changeCanvas({ zoom: 50 });
    expect(drawing.view.zoom).toBe(8);
  });

  it("draws a line at negative coordinates, on the canvas and in the exports", async () => {
    const { drawing, pointer, rgbAt } = setup();
    drawing.changeCanvas({ scrollBy: { x: -1000, y: -800 } });
    pointer("pointerdown", clientOf(100, 100));
    pointer("pointermove", clientOf(200, 100));
    pointer("pointermove", clientOf(300, 100));
    pointer("pointerup", clientOf(300, 100));
    await frames();
    expect(drawing.shapes).toHaveLength(1);
    const box = drawing
      .toSVG()
      .match(/viewBox="([^"]+)"/)?.[1]
      ?.split(" ")
      .map(Number);
    expect(box?.[0]).toBeLessThan(-900);
    expect(box?.[1]).toBeLessThan(-700);
    expect(isDark(rgbAt(clientOf(200, 100)))).toBe(true);
    expect(isWhite(rgbAt(clientOf(200, 200)))).toBe(true);
  });

  it("reset goes back to the start after scrolling and zooming", () => {
    const { drawing, pointAt } = setup();
    drawing.changeCanvas({ zoom: 0.3, scrollBy: { x: -2000, y: 4000 } });
    drawing.changeCanvas({ reset: true });
    expect(drawing.view.zoom).toBe(1);
    expect(pointAt(clientOf(0, 0))).toMatchObject(near(0, 0));
  });

  it("a resized canvas shows more of the drawing at the same scale, from the same top left", async () => {
    const { canvas, drawing, rgbAt, pointAt } = setup();
    drawing.update([
      { id: "box", d: "M100 100H200V200H100Z", style: { fillStyle: FILL } },
      { id: "far", d: "M600 100H700V200H600Z", style: { fillStyle: FILL } },
    ]);
    await frames();
    expect(isBlue(rgbAt(clientOf(150, 150)))).toBe(true);
    canvas.style.width = "800px";
    canvas.style.height = "400px";
    await frames(6);
    expect(drawing.view.fit).toEqual({ width: 800 });
    expect(pointAt(clientOf(150, 150))).toMatchObject(near(150, 150));
    expect(isBlue(rgbAt(clientOf(150, 150)))).toBe(true);
    expect(isWhite(rgbAt(clientOf(250, 150)))).toBe(true);
    expect(isBlue(rgbAt(clientOf(650, 150)))).toBe(true);
  });

  it("toBlob gives what is drawn with a margin of 16, not the canvas", async () => {
    const { drawing } = setup();
    drawing.update([{ id: "box", d: "M-300 -200H-200V-150H-300Z", style: { fillStyle: FILL } }]);
    const image = await createImageBitmap(await drawing.toBlob());
    expect([image.width, image.height]).toEqual([132, 82]);
    const surface = new OffscreenCanvas(image.width, image.height);
    const ctx = surface.getContext("2d") as OffscreenCanvasRenderingContext2D;
    ctx.drawImage(image, 0, 0);
    const at = (x: number, y: number) => {
      const { data } = ctx.getImageData(x, y, 1, 1);
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0] as [number, number, number];
    };
    expect(isBlue(at(66, 41))).toBe(true);
    expect(isWhite(at(4, 4))).toBe(true);
    const empty = setup();
    const blank = await createImageBitmap(await empty.drawing.toBlob());
    expect([blank.width, blank.height]).toEqual([1, 1]);
  });

  it("saves as an infinite canvas, and opens again where the drawing is", () => {
    const { drawing } = setup();
    drawing.update([{ id: "box", d: "M-300 -200H-200V-150H-300Z", style: { fillStyle: FILL } }]);
    const saved = JSON.parse(JSON.stringify(drawing));
    expect(saved).toMatchObject({ schema: 2, infinite: true });
    expect(saved).not.toHaveProperty("width");
    const again = setup({ data: saved });
    expect(again.drawing.width).toBe(Infinity);
    expect(again.pointAt(clientOf(0, 0))).toMatchObject(near(-316, -216));
  });
});
// 時間を測るための一時的な行

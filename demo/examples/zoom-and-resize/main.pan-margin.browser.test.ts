import { draw, moveTool, penTool, zoomGestures } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { frames, uncaptured } from "../../testing/page.ts";
import { addShape } from "../../testing/shapes.ts";
import { eventually } from "../../testing/wait.ts";

const LEFT = 20;
const TOP = 30;
const CSS_WIDTH = 400;
const CSS_HEIGHT = 300;

type Options = NonNullable<Parameters<typeof draw>[1]>;
type At = { clientX: number; clientY: number };

const near = (expected: { x: number; y: number }) => ({
  x: expect.closeTo(expected.x, 6),
  y: expect.closeTo(expected.y, 6),
});

function setup(options: Options = {}) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`;
  document.body.append(canvas);
  uncaptured(canvas);
  const drawing = draw(canvas, {
    width: 800,
    height: 600,
    fit: { width: 1600 },
    panMargin: 0.5,
    tool: penTool({ lineWidth: 4 }),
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
  const wheel = (init: WheelEventInit, at: At = { clientX: LEFT + 200, clientY: TOP + 150 }) =>
    canvas.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
    );
  const centerPoint = () =>
    drawing.pointOf({
      clientX: LEFT + canvas.clientWidth / 2,
      clientY: TOP + canvas.clientHeight / 2,
    });
  const topLeftPoint = () => drawing.pointOf({ clientX: LEFT, clientY: TOP });
  return { canvas, drawing, pointer, wheel, centerPoint, topLeftPoint };
}

const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
const two = { pointerType: "touch", pointerId: 12, isPrimary: false };

describe("panMargin", () => {
  it("starts with the drawing in the middle", () => {
    const { drawing, centerPoint, topLeftPoint } = setup();
    expect(centerPoint()).toMatchObject(near({ x: 400, y: 300 }));
    expect(topLeftPoint()).toMatchObject(near({ x: -400, y: -300 }));
    expect(drawing.view.zoom).toBe(1);
  });

  it("two fingers move the drawing until its edge is in the middle of the canvas, and leave no line", () => {
    const { drawing, pointer, centerPoint } = setup();
    const moveBoth = (steps: number, delta: number) => {
      for (let i = 1; i <= steps; i++) {
        const d = delta * i;
        pointer("pointermove", { clientX: 100 + d, clientY: 100 + d }, one);
        pointer("pointermove", { clientX: 200 + d, clientY: 100 + d }, two);
      }
    };
    pointer("pointerdown", { clientX: 100, clientY: 100 }, one);
    pointer("pointerdown", { clientX: 200, clientY: 100 }, two);
    moveBoth(10, 200);
    expect(centerPoint()).toMatchObject(near({ x: 0, y: 0 }));
    expect(drawing.view.zoom).toBeCloseTo(1, 6);
    pointer("pointerup", { clientX: 2100, clientY: 2100 }, one);
    pointer("pointerup", { clientX: 2200, clientY: 2100 }, two);
    expect(drawing.shapes).toHaveLength(0);

    pointer("pointerdown", { clientX: 2100, clientY: 2100 }, one);
    pointer("pointerdown", { clientX: 2200, clientY: 2100 }, two);
    for (let i = 1; i <= 20; i++) {
      const d = 2000 - 200 * i;
      pointer("pointermove", { clientX: 100 + d, clientY: 100 + d }, one);
      pointer("pointermove", { clientX: 200 + d, clientY: 100 + d }, two);
    }
    expect(centerPoint()).toMatchObject(near({ x: 800, y: 600 }));
    pointer("pointerup", { clientX: -1900, clientY: -1900 }, one);
    pointer("pointerup", { clientX: -1800, clientY: -1900 }, two);
    expect(drawing.shapes).toHaveLength(0);
    expect(drawing.view.zoom).toBeCloseTo(1, 6);
  });

  it("reset goes back to the start and fires one view change", () => {
    const { drawing, centerPoint } = setup();
    let views = 0;
    drawing.onChange((change) => {
      if (change.view) views++;
    });
    drawing.changeCanvas({ scrollBy: { x: 10000, y: 0 } });
    drawing.changeCanvas({ zoom: 3 });
    views = 0;
    drawing.changeCanvas({ reset: true });
    expect(drawing.view.zoom).toBe(1);
    expect(centerPoint()).toMatchObject(near({ x: 400, y: 300 }));
    expect(views).toBe(1);
    drawing.changeCanvas({ reset: true });
    expect(views).toBe(1);
  });

  it("reset without panMargin is zoom 1 at the left and top", () => {
    const { drawing, topLeftPoint } = setup({ panMargin: undefined, fit: "contain" });
    drawing.changeCanvas({ zoom: 2, at: { x: 400, y: 300 } });
    drawing.changeCanvas({ reset: true });
    expect(drawing.view.zoom).toBe(1);
    expect(topLeftPoint()).toMatchObject(near({ x: 0, y: 0 }));
    let views = 0;
    drawing.onChange((change) => {
      if (change.view) views++;
    });
    drawing.destroy();
    expect(() => drawing.changeCanvas({ reset: true })).not.toThrow();
    expect(views).toBe(0);
  });

  it("keeps the drawing in the middle when the canvas is resized, until the view is moved", async () => {
    const { canvas, drawing, topLeftPoint } = setup();
    const middle = (width: number, height: number) =>
      drawing.pointOf({ clientX: LEFT + width / 2, clientY: TOP + height / 2 });
    canvas.style.width = "600px";
    canvas.style.height = "500px";
    await eventually(() => {
      expect(middle(600, 500)).toMatchObject(near({ x: 400, y: 300 }));
    });
    drawing.changeCanvas({ scrollBy: { x: 40, y: 0 } });
    const kept = topLeftPoint();
    const width = canvas.width;
    canvas.style.width = "500px";
    canvas.style.height = "400px";
    await eventually(() => {
      expect(canvas.width).not.toBe(width);
    });
    await frames(5);
    expect(Math.abs(middle(500, 400).x - 400)).toBeGreaterThan(20);
    expect(topLeftPoint().x).toBeCloseTo(kept.x, 6);
  });

  it("the wheel is left to the page while the whole drawing is in view", () => {
    const { wheel, topLeftPoint } = setup();
    const before = topLeftPoint();
    expect(wheel({ deltaY: 40 })).toBe(true);
    expect(topLeftPoint()).toMatchObject(near(before));
  });

  it("zoomed in, the wheel stops at the edges of the drawing and two fingers go on to the margin", () => {
    const { drawing, pointer, wheel, topLeftPoint } = setup();
    const wheelMany = (init: WheelEventInit, times = 20) => {
      for (let i = 0; i < times; i++) expect(wheel(init)).toBe(false);
    };
    drawing.changeCanvas({ zoom: 4, at: { x: 400, y: 300 } });
    expect(topLeftPoint()).toMatchObject(near({ x: 200, y: 150 }));
    wheelMany({ deltaY: -500 });
    wheelMany({ deltaX: -500 });
    expect(topLeftPoint()).toMatchObject(near({ x: 0, y: 0 }));
    wheelMany({ deltaY: 500 });
    wheelMany({ deltaX: 500 });
    expect(topLeftPoint()).toMatchObject(near({ x: 400, y: 300 }));
    wheelMany({ deltaY: -500 });
    wheelMany({ deltaX: -500 });
    expect(topLeftPoint()).toMatchObject(near({ x: 0, y: 0 }));

    const soFarApartThatOneFingerMovingAloneBarelyZooms = 100_000;
    const other = 100 + soFarApartThatOneFingerMovingAloneBarelyZooms;
    pointer("pointerdown", { clientX: 100, clientY: 100 }, one);
    pointer("pointerdown", { clientX: other, clientY: 100 }, two);
    for (let i = 1; i <= 300; i++) {
      pointer("pointermove", { clientX: 100 + 10 * i, clientY: 100 + 10 * i }, one);
      pointer("pointermove", { clientX: other + 10 * i, clientY: 100 + 10 * i }, two);
    }
    pointer("pointerup", { clientX: 3100, clientY: 3100 }, one);
    pointer("pointerup", { clientX: other + 3000, clientY: 3100 }, two);
    expect(drawing.view.zoom).toBeCloseTo(4, 6);
    const edge = topLeftPoint();
    expect(edge.x).toBeCloseTo(-200, 0);
    expect(edge.y).toBeCloseTo(-150, 0);
    expect(drawing.shapes).toHaveLength(0);

    expect(wheel({ deltaY: -40 })).toBe(false);
    expect(wheel({ deltaX: -40 })).toBe(false);
    expect(topLeftPoint()).toMatchObject(near(edge));
    wheel({ deltaY: 40 });
    expect(topLeftPoint()).toMatchObject(near({ x: edge.x, y: edge.y + 40 }));
  });

  it.each([
    ["0.5", "0.5", TypeError],
    ["-0.1", -0.1, RangeError],
    ["1.5", 1.5, RangeError],
    ["NaN", Number.NaN, RangeError],
    ["Infinity", Number.POSITIVE_INFINITY, RangeError],
  ] as [string, unknown, ErrorConstructor][])(
    "refuses a panMargin that is not a number from 0 to 1: %s",
    (_, panMargin, error) => {
      const canvas = document.createElement("canvas");
      canvas.style.cssText = `width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`;
      document.body.append(canvas);
      expect(() =>
        draw(canvas, { width: 800, height: 600, panMargin: panMargin as never }),
      ).toThrow(error);
      const drawing = draw(canvas, { width: 800, height: 600 });
      expect(drawing.view.zoom).toBe(1);
      drawing.destroy();
      canvas.remove();
    },
  );

  it.each([0, 1])("accepts panMargin %d", (panMargin) => {
    const { drawing } = setup({ panMargin });
    expect(drawing.view.zoom).toBe(1);
  });

  it("panMargin 0 keeps a smaller drawing in the middle and does not let it move", () => {
    const { drawing, centerPoint } = setup({ panMargin: 0 });
    expect(centerPoint()).toMatchObject(near({ x: 400, y: 300 }));
    drawing.changeCanvas({ scrollBy: { x: 500, y: 500 } });
    drawing.changeCanvas({ scrollBy: { x: -500, y: -500 } });
    expect(centerPoint()).toMatchObject(near({ x: 400, y: 300 }));
  });

  it("shows the frame and the handles of the selected shape outside the drawing, and the shape only inside", () => {
    const { canvas, drawing, topLeftPoint } = setup({ tool: moveTool() });
    const path = addShape(drawing, "M700 200L900 200L900 400L700 400Z", {
      strokeStyle: "#000",
      lineWidth: 8,
      fillStyle: "#f00",
    });
    drawing.redraw();
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const alphaAt = (x: number, y: number, reachCssPx = 3) => {
      const origin = topLeftPoint();
      const bitmapPerCss = canvas.width / CSS_WIDTH;
      const bx = ((x - origin.x) / 4) * bitmapPerCss;
      const by = ((y - origin.y) / 4) * bitmapPerCss;
      const reach = Math.ceil(reachCssPx * bitmapPerCss);
      const { data } = ctx.getImageData(
        Math.round(bx) - reach,
        Math.round(by) - reach,
        reach * 2,
        reach * 2,
      );
      let max = 0;
      for (let i = 3; i < data.length; i += 4) max = Math.max(max, data[i] as number);
      return max;
    };
    expect(alphaAt(750, 300)).toBeGreaterThan(0);
    expect(alphaAt(850, 300)).toBe(0);
    expect(alphaAt(900, 200, 8)).toBe(0);
    drawing.select([path]);
    drawing.redraw();
    expect(alphaAt(900, 200, 8)).toBeGreaterThan(0);
    expect(alphaAt(850, 300)).toBe(0);
  });
});
// 時間を測るための一時的な行

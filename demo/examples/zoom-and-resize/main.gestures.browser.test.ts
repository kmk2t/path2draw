import { type Drawing, draw, editTool, moveTool, penTool, zoomGestures } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { uncaptured } from "../../testing/page.ts";

const LEFT = 20;
const TOP = 30;
const CSS_WIDTH = 400;
const CSS_HEIGHT = 300;
const UNITS_PER_CSS_PX_AT_ZOOM_1 = 2; // a drawing of 800 by 600 on a canvas of 400 by 300

type Options = NonNullable<Parameters<typeof draw>[1]>;
type At = { clientX: number; clientY: number };

/** The client point of the drawing point (x, y) at zoom 1 */
const clientOf = (x: number, y: number): At => ({
  clientX: LEFT + x / UNITS_PER_CSS_PX_AT_ZOOM_1,
  clientY: TOP + y / UNITS_PER_CSS_PX_AT_ZOOM_1,
});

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
  /** Returns whether the page keeps the wheel (the gestures did not take it) */
  const wheel = (at: At, init: WheelEventInit) =>
    canvas.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
    );
  const pointAt = (at: At) => drawing.pointOf(at);
  return { canvas, drawing, pointer, wheel, pointAt };
}

const space = (type: "keydown" | "keyup", target: EventTarget = window) => {
  const event = new KeyboardEvent(type, {
    code: "Space",
    key: " ",
    cancelable: true,
    bubbles: true,
  });
  target.dispatchEvent(event);
  return event;
};

const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
const two = { pointerType: "touch", pointerId: 12, isPrimary: false };

describe("zoomGestures", () => {
  it("Ctrl + wheel zooms around the pointer", () => {
    const { drawing, wheel, pointAt } = setup();
    const at = clientOf(300, 200);
    expect(wheel(at, { deltaY: -100, ctrlKey: true })).toBe(false);
    expect(drawing.zoom).toBeGreaterThan(1);
    expect(pointAt(at)).toMatchObject(near({ x: 300, y: 200 }));
    wheel(at, { deltaY: 100, metaKey: true });
    expect(drawing.zoom).toBeCloseTo(1);
  });

  it("at zoom 1 the wheel is left to the page; zoomed in it scrolls the view", () => {
    const { drawing, wheel, pointAt } = setup();
    const at = clientOf(0, 0);
    expect(wheel(at, { deltaY: 40 })).toBe(true);
    expect(pointAt(at)).toMatchObject(near({ x: 0, y: 0 }));
    drawing.zoomAt(2, 0, 0);
    expect(wheel(at, { deltaY: 40 })).toBe(false);
    expect(pointAt(at)).toMatchObject(near({ x: 0, y: 40 }));
    expect(wheel(at, { deltaY: 30, shiftKey: true })).toBe(false);
    expect(pointAt(at)).toMatchObject(near({ x: 30, y: 40 }));
  });

  it("scrolls the view by the wheel when the drawing is scrollable even at zoom 1", () => {
    // fit: "width" makes the drawing 600 CSS pixels tall on a canvas of 300
    const { drawing, wheel, pointAt } = setup({ height: 1200, fit: "width" });
    const at = clientOf(0, 0);
    expect(drawing.zoom).toBe(1);
    expect(wheel(at, { deltaY: 40 })).toBe(false);
    expect(pointAt(at).y).toBeGreaterThan(0);
    const small = setup();
    expect(small.wheel(clientOf(0, 0), { deltaY: 40 })).toBe(true);
  });

  it("goes up to max, and a max below 1 is refused", () => {
    const { drawing, wheel } = setup({ zoom: zoomGestures({ max: 3 }) });
    for (let i = 0; i < 20; i++) wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    expect(drawing.zoom).toBe(3);
    expect(() => zoomGestures({ max: 0.5 })).toThrow(RangeError);

    const high = setup({ zoom: zoomGestures({ max: 16 }), maxZoom: 16 });
    for (let i = 0; i < 40; i++) high.wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    expect(high.drawing.zoom).toBe(16);

    const explicit = setup({ maxZoom: 12 });
    for (let i = 0; i < 40; i++) {
      explicit.wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    }
    expect(explicit.drawing.zoom).toBe(12);
  });

  it("a two-finger pinch zooms in, and the line of the first finger does not stay", () => {
    const { drawing, pointer } = setup();
    pointer("pointerdown", { clientX: 100, clientY: 100 }, one);
    pointer("pointermove", { clientX: 110, clientY: 100 }, one);
    expect(drawing.active).toBe(true);
    pointer("pointerdown", { clientX: 210, clientY: 100 }, two);
    expect(drawing.active).toBe(false);
    pointer("pointermove", { clientX: 310, clientY: 100 }, two);
    expect(drawing.zoom).toBeCloseTo(2);
    pointer("pointerup", { clientX: 310, clientY: 100 }, two);
    pointer("pointermove", { clientX: 150, clientY: 150 }, one);
    pointer("pointerup", { clientX: 150, clientY: 150 }, one);
    expect(drawing.active).toBe(false);
    expect(drawing.paths).toHaveLength(0);
  });

  it("two fingers moving together scroll the view", () => {
    const { drawing, pointer, pointAt } = setup();
    drawing.zoomAt(2, 400, 300);
    const before = pointAt({ clientX: 200, clientY: 150 });
    pointer("pointerdown", { clientX: 150, clientY: 150 }, one);
    pointer("pointerdown", { clientX: 250, clientY: 150 }, two);
    pointer("pointermove", { clientX: 130, clientY: 150 }, one);
    pointer("pointermove", { clientX: 230, clientY: 150 }, two);
    expect(drawing.zoom).toBeCloseTo(2);
    expect(pointAt({ clientX: 180, clientY: 150 })).toMatchObject(near(before));
  });

  it("a pen does not pinch", () => {
    const { drawing, pointer } = setup();
    const pen = { pointerType: "pen", pointerId: 7, isPrimary: true };
    pointer("pointerdown", { clientX: 100, clientY: 100 }, one);
    pointer("pointerdown", { clientX: 200, clientY: 100 }, pen);
    pointer("pointermove", { clientX: 300, clientY: 100 }, pen);
    expect(drawing.zoom).toBe(1);
    expect(drawing.active).toBe(true);
  });

  it("dragging with Space held down or with the middle button scrolls and draws nothing", () => {
    const { drawing, pointer, pointAt } = setup();
    drawing.zoomAt(2, 0, 0);
    pointer("pointerenter", clientOf(0, 0));
    expect(space("keydown").defaultPrevented).toBe(true);
    pointer("pointerdown", { clientX: 200, clientY: 200 });
    pointer("pointermove", { clientX: 180, clientY: 190 });
    pointer("pointerup", { clientX: 180, clientY: 190 });
    space("keyup");
    expect(drawing.paths).toHaveLength(0);
    expect(pointAt(clientOf(0, 0))).toMatchObject(near({ x: 20, y: 10 }));
    const middle = { button: 1, buttons: 4 };
    pointer("pointerdown", { clientX: 200, clientY: 200 }, middle);
    pointer("pointermove", { clientX: 190, clientY: 200 }, middle);
    pointer("pointerup", { clientX: 190, clientY: 200 }, middle);
    expect(drawing.paths).toHaveLength(0);
    expect(pointAt(clientOf(0, 0))).toMatchObject(near({ x: 30, y: 10 }));
    // Space is let go: the press draws again
    pointer("pointerdown", { clientX: 200, clientY: 200 });
    pointer("pointermove", { clientX: 260, clientY: 200 });
    pointer("pointerup", { clientX: 260, clientY: 200 });
    expect(drawing.paths).toHaveLength(1);
  });

  it("a finger draws while Space is held down", () => {
    const { drawing, pointer } = setup();
    drawing.zoomAt(2, 0, 0);
    pointer("pointerenter", clientOf(0, 0));
    space("keydown");
    pointer("pointerdown", { clientX: 200, clientY: 200 }, one);
    pointer("pointermove", { clientX: 260, clientY: 200 }, one);
    pointer("pointerup", { clientX: 260, clientY: 200 }, one);
    space("keyup");
    expect(drawing.paths).toHaveLength(1);
  });

  it("leaves Space to the page while the pointer is elsewhere, and to a text field", () => {
    const { pointer } = setup();
    expect(space("keydown").defaultPrevented).toBe(false);
    pointer("pointerenter", clientOf(0, 0));
    const field = document.createElement("input");
    document.body.append(field);
    const typed = space("keydown", field);
    field.remove();
    expect(typed.defaultPrevented).toBe(false);
  });

  it("destroy removes them", () => {
    const { drawing, canvas, wheel } = setup();
    drawing.destroy();
    expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(true);
    expect(drawing.zoom).toBe(1);
    expect(canvas.isConnected).toBe(true);
  });
});

describe("zoomGestures: two fingers on the selected shape", () => {
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const closeTo = (values: number[]) => values.map((v) => expect.closeTo(v, 6));
  const matrixOf = (drawing: Drawing, path: Path2D) => {
    const { a, b, c, d, e, f } = drawing.get(path)?.transform ?? new DOMMatrix();
    return [a, b, c, d, e, f];
  };

  function selectedRect(options: Options & { filled?: boolean } = {}) {
    const { filled = true, ...drawOptions } = options;
    const board = setup({ tool: moveTool(), ...drawOptions });
    const style = filled
      ? { strokeStyle: "#000", lineWidth: 2, fillStyle: "#fff" }
      : { strokeStyle: "#000", lineWidth: 2 };
    const rect = board.drawing.add("M100 100L300 100L300 200L100 200Z", style);
    board.drawing.select(rect);
    const matrix = () => matrixOf(board.drawing, rect);
    const pinch = (end = "pointerup") => {
      board.pointer("pointerdown", clientOf(180, 150), one);
      board.pointer("pointerdown", clientOf(220, 150), two);
      board.pointer("pointermove", clientOf(260, 150), two);
      board.pointer(end, clientOf(260, 150), two);
      board.pointer("pointerup", clientOf(180, 150), one);
    };
    return { ...board, rect, matrix, pinch };
  }

  it("resize the shape around the point between them, as one undo step, and do not zoom", () => {
    const { drawing, pinch, matrix, rect } = selectedRect();
    pinch();
    expect(drawing.zoom).toBe(1);
    expect(matrix()).toEqual(closeTo([2, 0, 0, 2, -200, -150]));
    expect(drawing.selected).not.toBeNull();
    drawing.undo();
    expect(matrix()).toEqual(IDENTITY);
    expect(drawing.paths).toHaveLength(1);
    expect(drawing.get(rect)).toBeDefined();
  });

  it("also when the first finger lands where the shape is not drawn, inside its frame", () => {
    const { drawing, pinch, matrix } = selectedRect({ filled: false });
    pinch();
    expect(matrix()[0]).toBeCloseTo(2, 6);
    expect(drawing.selected).not.toBeNull();
    expect(drawing.zoom).toBe(1);
  });

  it("under editTool, which resizes with two fingers too", () => {
    const { drawing, pinch, matrix } = selectedRect({ tool: editTool() });
    pinch();
    expect(matrix()[0]).toBeCloseTo(2, 6);
    expect(drawing.zoom).toBe(1);
  });

  it("zoom the canvas when a finger is outside the frame", () => {
    const { drawing, pointer, matrix } = selectedRect();
    pointer("pointerdown", clientOf(180, 150), one);
    pointer("pointerdown", clientOf(400, 150), two);
    pointer("pointermove", clientOf(620, 150), two);
    expect(drawing.zoom).toBeCloseTo(2, 6);
    expect(matrix()).toEqual(IDENTITY);
  });

  it.each([
    ["pinchResizesSelection is false", { zoom: zoomGestures({ pinchResizesSelection: false }) }],
    ["the tool has resize: false", { tool: moveTool({ resize: false }) }],
    ["the tool does not resize with two fingers", { tool: penTool() }],
    ["there is no tool", { tool: null }],
  ] as [string, Options][])("zoom the canvas when %s", (_, options) => {
    const { drawing, pinch, matrix } = selectedRect(options);
    pinch();
    expect(drawing.zoom).toBeCloseTo(2, 6);
    expect(matrix()).toEqual(IDENTITY);
  });

  it("write nothing when the touch is cancelled", () => {
    const { drawing, pinch, matrix } = selectedRect();
    pinch("pointercancel");
    expect(matrix()).toEqual(IDENTITY);
    drawing.undo();
    expect(drawing.paths).toHaveLength(0);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import type { Shape } from "../../testing/fake-store.ts";
import {
  clientOf,
  makeResizingTool,
  plainTool,
  resizingTool,
  type ZoomBoard,
  type ZoomBoardOptions,
  zoomBoard,
} from "../../testing/zoom-board.ts";
import { zoomGestures } from "./zoom.ts";

const boards: ZoomBoard[] = [];
afterEach(() => {
  for (const board of boards.splice(0).reverse()) board.remove();
});

function setup(options: Partial<ZoomBoardOptions> = {}) {
  const board = zoomBoard({ gestures: zoomGestures(), ...options });
  boards.push(board);
  return board;
}

const near = (expected: { x: number; y: number }) => ({
  x: expect.closeTo(expected.x, 6),
  y: expect.closeTo(expected.y, 6),
});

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

describe("zoomGestures", () => {
  it("Ctrl + wheel zooms around the pointer", () => {
    const { drawing, wheel, pointAt } = setup();
    const at = clientOf(300, 200);
    expect(wheel(at, { deltaY: -100, ctrlKey: true })).toBe(false);
    expect(drawing.zoom).toBeGreaterThan(1);
    expect(pointAt(at)).toEqual(near({ x: 300, y: 200 }));
    wheel(at, { deltaY: 100, metaKey: true });
    expect(drawing.zoom).toBeCloseTo(1);
  });

  it("at zoom 1 the wheel is left to the page; zoomed in it scrolls the view", () => {
    const { drawing, wheel, pointAt, pans } = setup();
    const at = clientOf(0, 0);
    expect(wheel(at, { deltaY: 40 })).toBe(true);
    expect(pans).toEqual([]);
    expect(pointAt(at)).toEqual(near({ x: 0, y: 0 }));
    drawing.zoomAt(2, 0, 0);
    expect(wheel(at, { deltaY: 40 })).toBe(false);
    expect(pointAt(at)).toEqual(near({ x: 0, y: 40 }));
    expect(wheel(at, { deltaY: 30, shiftKey: true })).toBe(false);
    expect(pointAt(at)).toEqual(near({ x: 30, y: 40 }));
  });

  it("scrolls the view by the wheel when the drawing is scrollable even at zoom 1", () => {
    const { wheel, pans, setScrollable } = setup();
    setScrollable(true);
    expect(wheel(clientOf(0, 0), { deltaY: 40 })).toBe(false);
    expect(pans).toEqual([[0, 40]]);
    setScrollable(false);
    expect(wheel(clientOf(0, 0), { deltaY: 40 })).toBe(true);
    expect(pans).toEqual([[0, 40]]);
  });

  it("goes up to max, and a max below 1 is refused", () => {
    const { drawing, wheel } = setup({ gestures: zoomGestures({ max: 3 }) });
    for (let i = 0; i < 20; i++) wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    expect(drawing.zoom).toBe(3);
    expect(() => zoomGestures({ max: 0.5 })).toThrow(RangeError);

    const high = setup({ gestures: zoomGestures({ max: 16 }), maxZoom: 16 });
    for (let i = 0; i < 40; i++) high.wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    expect(high.drawing.zoom).toBe(16);

    const explicit = setup({ maxZoom: 12 });
    for (let i = 0; i < 40; i++)
      explicit.wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true });
    expect(explicit.drawing.zoom).toBe(12);
  });

  it("a two-finger pinch zooms in, and the line of the first finger does not stay", () => {
    const { drawing, pointer, cancelDrags } = setup();
    const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
    const two = { pointerType: "touch", pointerId: 12, isPrimary: false };
    pointer("pointerdown", { clientX: 100, clientY: 100 }, one);
    pointer("pointermove", { clientX: 110, clientY: 100 }, one);
    expect(cancelDrags).toHaveLength(0);
    pointer("pointerdown", { clientX: 210, clientY: 100 }, two);
    expect(cancelDrags).toHaveLength(1);
    pointer("pointermove", { clientX: 310, clientY: 100 }, two);
    expect(drawing.zoom).toBeCloseTo(2);
    pointer("pointerup", { clientX: 310, clientY: 100 }, two);
    pointer("pointermove", { clientX: 150, clientY: 150 }, one);
    pointer("pointerup", { clientX: 150, clientY: 150 }, one);
    expect(cancelDrags).toHaveLength(1);
  });

  it("two fingers moving together scroll the view", () => {
    const { drawing, pointer, pointAt } = setup();
    drawing.zoomAt(2, 400, 300);
    const before = pointAt({ clientX: 200, clientY: 150 });
    const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
    const two = { pointerType: "touch", pointerId: 12, isPrimary: false };
    pointer("pointerdown", { clientX: 150, clientY: 150 }, one);
    pointer("pointerdown", { clientX: 250, clientY: 150 }, two);
    pointer("pointermove", { clientX: 130, clientY: 150 }, one);
    pointer("pointermove", { clientX: 230, clientY: 150 }, two);
    expect(drawing.zoom).toBeCloseTo(2);
    expect(pointAt({ clientX: 180, clientY: 150 })).toEqual(near(before));
  });

  it("a pen does not pinch", () => {
    const { drawing, pointer, cancelDrags } = setup();
    const finger = { pointerType: "touch", pointerId: 11, isPrimary: true };
    const pen = { pointerType: "pen", pointerId: 7, isPrimary: true };
    pointer("pointerdown", { clientX: 100, clientY: 100 }, finger);
    pointer("pointerdown", { clientX: 200, clientY: 100 }, pen);
    pointer("pointermove", { clientX: 300, clientY: 100 }, pen);
    expect(drawing.zoom).toBe(1);
    expect(cancelDrags).toHaveLength(0);
  });

  it("dragging with Space held down or with the middle button scrolls, and the press is the gestures' own", () => {
    const { drawing, pointer, pointAt, parts } = setup();
    const press = (init: PointerEventInit = {}) =>
      new PointerEvent("pointerdown", { pointerType: "mouse", ...init });
    drawing.zoomAt(2, 0, 0);
    expect(parts.ownsPress(press())).toBe(false);
    pointer("pointerenter", clientOf(0, 0));
    expect(space("keydown").defaultPrevented).toBe(true);
    expect(parts.ownsPress(press())).toBe(true);
    expect(parts.ownsPress(press({ pointerType: "touch" }))).toBe(false);
    pointer("pointerdown", { clientX: 200, clientY: 200 });
    pointer("pointermove", { clientX: 180, clientY: 190 });
    pointer("pointerup", { clientX: 180, clientY: 190 });
    space("keyup");
    expect(parts.ownsPress(press())).toBe(false);
    expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 20, y: 10 }));
    const middle = { button: 1, buttons: 4 };
    pointer("pointerdown", { clientX: 200, clientY: 200 }, middle);
    pointer("pointermove", { clientX: 190, clientY: 200 }, middle);
    pointer("pointerup", { clientX: 190, clientY: 200 }, middle);
    expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 30, y: 10 }));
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
    const { drawing, wheel, parts } = setup();
    parts.destroy();
    expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(true);
    expect(drawing.zoom).toBe(1);
  });
});

describe("zoomGestures: two fingers on the selected shape", () => {
  const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
  const two = { pointerType: "touch", pointerId: 12, isPrimary: false };
  const RECT: Shape = {
    type: "path",
    id: "rect",
    z: "V",
    d: "M100 100L300 100L300 200L100 200Z",
    style: { strokeStyle: "#000", lineWidth: 2, fillStyle: "#fff" },
  };
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const closeTo = (values: number[]) => values.map((v) => expect.closeTo(v, 6));

  function selectedRect(options: Partial<ZoomBoardOptions> = {}) {
    const board = setup({ tool: resizingTool, shapes: [RECT], ...options });
    board.select("rect");
    const at = (x: number, y: number) => clientOf(x, y);
    const matrix = () => board.store.getScene().shapes.rect?.transform ?? IDENTITY;
    const pinch = (end = "pointerup") => {
      board.pointer("pointerdown", at(180, 150), one);
      board.pointer("pointerdown", at(220, 150), two);
      board.pointer("pointermove", at(260, 150), two);
      board.pointer(end, at(260, 150), two);
      board.pointer("pointerup", at(180, 150), one);
    };
    return { ...board, at, matrix, pinch };
  }

  it("resize the shape around the point between them, as one undo step, and do not zoom", () => {
    const { drawing, pinch, matrix, store, selected, drafts } = selectedRect();
    pinch();
    expect(drawing.zoom).toBe(1);
    expect(matrix()).toEqual(closeTo([2, 0, 0, 2, -200, -150]));
    expect(selected()).toBe("rect");
    expect(store.steps).toEqual([
      [{ op: "update", id: "rect", props: { transform: expect.any(Array) } }],
    ]);
    expect(drafts.at(-1)).toEqual([]);
    store.undo();
    expect(matrix()).toEqual(IDENTITY);
    expect(store.steps).toEqual([]);
  });

  it("also when the first finger lands where the shape is not drawn, inside its frame", () => {
    const { pointer, at, matrix, selected } = selectedRect();
    pointer("pointerdown", at(180, 150), one);
    pointer("pointerdown", at(220, 150), two);
    pointer("pointermove", at(260, 150), two);
    pointer("pointerup", at(260, 150), two);
    expect(matrix()[0]).toBeCloseTo(2, 6);
    expect(selected()).toBe("rect");
  });

  it("under another tool that resizes with two fingers too", () => {
    const { drawing, pinch, matrix } = selectedRect({ tool: makeResizingTool() });
    pinch();
    expect(matrix()[0]).toBeCloseTo(2, 6);
    expect(drawing.zoom).toBe(1);
  });

  it("zoom the canvas when a finger is outside the frame", () => {
    const { drawing, pointer, at, matrix, store } = selectedRect();
    pointer("pointerdown", at(180, 150), one);
    pointer("pointerdown", at(400, 150), two);
    pointer("pointermove", at(620, 150), two);
    expect(drawing.zoom).toBeCloseTo(2, 6);
    expect(matrix()).toEqual(IDENTITY);
    expect(store.steps).toEqual([]);
  });

  it.each([
    [
      "pinchResizesSelection is false",
      { gestures: zoomGestures({ pinchResizesSelection: false }) },
    ],
    ["the tool does not resize with two fingers", { tool: plainTool }],
    ["there is no tool", { tool: undefined }],
  ] as [string, Partial<ZoomBoardOptions>][])("zoom the canvas when %s", (_, options) => {
    const { drawing, pinch, matrix, store } = selectedRect(options);
    pinch();
    expect(drawing.zoom).toBeCloseTo(2, 6);
    expect(matrix()).toEqual(IDENTITY);
    expect(store.steps).toEqual([]);
  });

  it("write nothing when the touch is cancelled", () => {
    const { pinch, matrix, store, drafts } = selectedRect();
    pinch("pointercancel");
    expect(matrix()).toEqual(IDENTITY);
    expect(store.steps).toEqual([]);
    expect(drafts.at(-1)).toEqual([]);
  });
});

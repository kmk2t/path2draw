import { type MoveToolOptions, moveTool, zoomGestures } from "path2draw";
import { describe, expect, it } from "vitest";
import { type Board, board, type Xy } from "../../testing/eraser-board.ts";
import { fire } from "../../testing/page.ts";
import {
  type Box,
  dashedFrameAround,
  frameOf,
  outlineOf,
  recordOverlay,
} from "../../testing/selection-board.ts";

const SHIFT = { shiftKey: true } as const;
const LINE_WIDTH = 4;
const style = { strokeStyle: "#111111", lineWidth: LINE_WIDTH, fillStyle: "#cccccc" } as const;
const A = "M100 100H200V200H100Z";
const B = "M300 100H400V200H300Z";
const C = "M500 100H600V200H500Z";
const IDENTITY = [1, 0, 0, 1, 0, 0];

const transformOf = (b: Board, id: string): number[] => [
  ...(b.drawing.getByIds([id])[0]?.transform ?? IDENTITY),
];
const ids = (b: Board) => b.drawing.selection.ids;

function setup(shownWidth = 800, options: MoveToolOptions = {}) {
  const b = board(moveTool(options), { shownWidth });
  const a = b.add(A, style);
  const bb = b.add(B, style);
  const c = b.add(C, style);
  return { b, a, bb, c };
}

function recordStrokeRects(b: Board) {
  const ctx = b.canvas.getContext("2d") as CanvasRenderingContext2D;
  const rects: number[][] = [];
  const { strokeRect } = ctx;
  ctx.strokeRect = function (...args) {
    rects.push(args);
    return strokeRect.apply(this, args);
  };
  return rects;
}

describe("moveTool: Shift adds and removes", () => {
  it("Shift and a press add a shape to the selection, bottom to top, and on a selected one remove it without a drag", () => {
    const { b, a, bb } = setup();
    b.tap([150, 150]);
    expect(ids(b)).toEqual([a]);
    b.tap([350, 150], SHIFT);
    expect(ids(b)).toEqual([a, bb]);

    const changes = b.changes();
    b.down([150, 150], SHIFT);
    expect(ids(b)).toEqual([bb]);
    b.move([180, 180], SHIFT);
    b.up([180, 180], SHIFT);
    expect(ids(b)).toEqual([bb]);
    expect(transformOf(b, a)).toEqual(IDENTITY);
    expect(transformOf(b, bb)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
  });
});

describe("moveTool: a dashed box selects what it touches", () => {
  it("selects the shapes whose bounds the box touches, not hidden or locked ones", () => {
    const { b, a, bb, c } = setup();
    const hidden = b.add("M100 300H200V400H100Z", style);
    const locked = b.add("M300 300H400V400H300Z", style);
    b.drawing.update([
      { id: hidden, hidden: true },
      { id: locked, locked: true },
    ]);
    const selectionChanges: boolean[] = [];
    b.drawing.onChange((change) => {
      if (change.selection) selectionChanges.push(true);
    });
    b.drag([50, 50], [700, 450]);
    expect(ids(b)).toEqual([a, bb, c]);
    expect(selectionChanges.length).toBeGreaterThan(0);
  });

  it("uses the bounds of the drawn shape, without the width of the line", () => {
    const { b, a, bb } = setup();
    b.drag([201, 50], [250, 150]);
    expect(ids(b)).toEqual([]);
    b.drag([199, 50], [250, 150]);
    expect(ids(b)).toEqual([a]);
    b.drag([250, 50], [301, 150]);
    expect(ids(b)).toEqual([bb]);
  });

  it("with Shift, adds to the selection", () => {
    const { b, a, bb, c } = setup();
    b.tap([150, 150]);
    b.drag([450, 50], [550, 150], [550, 150]);
    expect(ids(b)).toEqual([c]);
    b.tap([150, 150]);
    expect(ids(b)).toEqual([a]);
    b.drag(SHIFT, [250, 50], [350, 150]);
    expect(ids(b)).toEqual([a, bb]);
  });

  it("a press on nothing without a drag clears the selection, also with Shift", () => {
    const { b, a } = setup();
    b.tap([150, 150]);
    expect(ids(b)).toEqual([a]);
    b.tap([650, 500]);
    expect(ids(b)).toEqual([]);
    b.tap([150, 150]);
    b.tap([650, 500], SHIFT);
    expect(ids(b)).toEqual([]);
  });

  it("is drawn as a dashed box while dragging, and goes at the release", () => {
    const { b } = setup();
    const rects = recordStrokeRects(b);
    b.down([250, 250]);
    b.move([450, 380]);
    b.drawing.redraw();
    expect(rects).toContainEqual([250, 250, 200, 130]);
    b.up([450, 380]);
    rects.length = 0;
    b.drawing.redraw();
    expect(rects).toEqual([]);
  });
});

describe("moveTool: a press of a hand that shook", () => {
  const TOUCH = { pointerType: "touch" } as const;
  const OPEN_LINE = "M100 300L300 500";

  it("on nothing clears the selection and selects nothing, though the small box touches the bounds of a shape", () => {
    const { b, a } = setup();
    const line = b.add(OPEN_LINE, { strokeStyle: "#111111", lineWidth: LINE_WIDTH });
    b.tap([150, 150]);
    expect(ids(b)).toEqual([a]);
    b.drag([120, 480], [123, 481]);
    expect(ids(b)).toEqual([]);
    b.tap([150, 150]);
    b.drag(TOUCH, [120, 480], [125, 484]);
    expect(ids(b)).toEqual([]);

    b.drag([120, 480], [124, 477]);
    expect(ids(b)).toEqual([line]);
    b.drag(TOUCH, [120, 480], [127, 474]);
    expect(ids(b)).toEqual([line]);
  });

  it("measures the shake in CSS pixels, whatever the size the canvas is shown at", () => {
    const { b } = setup(400);
    const line = b.add(OPEN_LINE, { strokeStyle: "#111111", lineWidth: LINE_WIDTH });
    b.drag([120, 480], [126, 480]);
    expect(ids(b)).toEqual([]);
    b.drag([120, 480], [130, 480]);
    expect(ids(b)).toEqual([line]);
  });

  it("on one of several selected shapes selects it alone and moves nothing", () => {
    const { b, a, bb } = setup();
    b.drawing.select([a, bb]);
    const changes = b.changes();
    b.drag([350, 150], [352, 151]);
    expect(ids(b)).toEqual([bb]);
    expect(transformOf(b, a)).toEqual(IDENTITY);
    expect(transformOf(b, bb)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
  });

  it("still moves one selected shape by a pixel", () => {
    const { b, a } = setup();
    b.tap([150, 150]);
    b.drag([150, 150], [151, 150]);
    expect(ids(b)).toEqual([a]);
    expect(transformOf(b, a)).toEqual([1, 0, 0, 1, 1, 0]);
  });
});

describe("moveTool: several shapes selected", () => {
  it("dragging one of them moves all by the same amount, as one undo step", () => {
    const { b, a, bb, c } = setup();
    b.drawing.select([a, bb]);
    const changes = b.changes();
    b.drag([150, 150], [170, 170], [190, 185]);
    expect(transformOf(b, a)).toEqual([1, 0, 0, 1, 40, 35]);
    expect(transformOf(b, bb)).toEqual([1, 0, 0, 1, 40, 35]);
    expect(transformOf(b, c)).toEqual(IDENTITY);
    expect(ids(b)).toEqual([a, bb]);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(transformOf(b, a)).toEqual(IDENTITY);
    expect(transformOf(b, bb)).toEqual(IDENTITY);
  });

  it("releasing without a drag selects only the one that was pressed", () => {
    const { b, a, bb } = setup();
    b.drawing.select([a, bb]);
    const changes = b.changes();
    b.tap([350, 150]);
    expect(ids(b)).toEqual([bb]);
    expect(b.changes()).toBe(changes);
  });

  it("one dashed frame goes around all of them, with a handle at each corner, and a box around each", () => {
    const { b, a, bb } = setup(400, { rotate: false });
    b.drawing.select([a, bb]);
    const box: Box = { left: 100, top: 100, right: 400, bottom: 200 };
    expect(dashedFrameAround(b, frameOf(b, box, LINE_WIDTH))).toBe(true);
    expect(dashedFrameAround(b, frameOf(b, box, LINE_WIDTH + 8 * b.unitsPerPixel))).toBe(false);
    const recorded = recordOverlay(b);
    b.drawing.redraw();
    expect(recorded.frames).toHaveLength(1);
    expect(recorded.boxes).toHaveLength(2);
    expect(recorded.handles).toHaveLength(4);
  });

  it("dragging a corner handle resizes all by the same factor around the opposite corner, as one undo step", () => {
    const { b, a, bb } = setup(400);
    b.drawing.select([a, bb]);
    const frame = frameOf(b, { left: 100, top: 100, right: 400, bottom: 200 }, LINE_WIDTH);
    const bottomRight: Xy = [frame.right, frame.bottom];
    const changes = b.changes();
    b.drag(bottomRight, [frame.left + (frame.right - frame.left) * 1.5, frame.bottom + 30]);
    const [sa, , , sd, ea, fa] = transformOf(b, a) as number[];
    const [sb, , , sbd, eb, fb] = transformOf(b, bb) as number[];
    expect(sa).toBeGreaterThan(1);
    expect(sa).toBeCloseTo(sd as number, 9);
    expect(sb).toBeCloseTo(sa as number, 9);
    expect(sbd).toBeCloseTo(sa as number, 9);
    expect(eb).toBeCloseTo(ea as number, 9);
    expect(fb).toBeCloseTo(fa as number, 9);
    const outline = outlineOf({ left: 100, top: 100, right: 400, bottom: 200 }, LINE_WIDTH);
    expect((ea as number) / (1 - (sa as number))).toBeCloseTo(outline.left, 3);
    expect((fa as number) / (1 - (sa as number))).toBeCloseTo(outline.top, 3);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(transformOf(b, a)).toEqual(IDENTITY);
    expect(transformOf(b, bb)).toEqual(IDENTITY);
  });

  it("two fingers inside the frame resize all by the same factor, as one undo step", () => {
    const b = board(moveTool(), { zoom: zoomGestures() });
    const a = b.add(A, style);
    const bb = b.add(B, style);
    b.drawing.select([a, bb]);
    const touch = (id: number): PointerEventInit => ({
      pointerType: "touch",
      pointerId: id,
      isPrimary: id === 1,
    });
    const [one, two] = [touch(1), touch(2)];
    fire(b.canvas, "pointerdown", 200, 150, one);
    fire(b.canvas, "pointerdown", 300, 150, two);
    fire(b.canvas, "pointermove", 150, 150, one);
    fire(b.canvas, "pointermove", 350, 150, two);
    fire(b.canvas, "pointerup", 150, 150, one);
    fire(b.canvas, "pointerup", 350, 150, two);
    const scaleA = transformOf(b, a)[0] as number;
    const scaleB = transformOf(b, bb)[0] as number;
    expect(scaleA).toBeGreaterThan(1);
    expect(scaleB).toBeCloseTo(scaleA, 9);
    expect(b.drawing.view.zoom).toBe(1);
    b.drawing.undo();
    expect(transformOf(b, a)).toEqual(IDENTITY);
    expect(transformOf(b, bb)).toEqual(IDENTITY);
  });
});

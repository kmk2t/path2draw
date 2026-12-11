import { describe, expect, it } from "vitest";
import { fakeStore, type Matrix, type Scene, type Shape } from "../../testing/fake-store.ts";
import { type Drag, type Hit, resizesWithTwoFingers, sample, toolOn } from "../../testing/tool.ts";
import { bluish, reddish, type ToolBoard, toolBoard } from "../../testing/tool-board.ts";
import { type MoveToolOptions, moveTool } from "./move.ts";

const line = (id: string, z: string, points: number[], transform?: Matrix): Shape => ({
  id,
  type: "stroke",
  z,
  points,
  style: { strokeStyle: "#000", lineWidth: 4, lineCap: "round" },
  ...(transform ? { transform } : {}),
});

/**
 * A hit tester that picks the shape on top (the largest z) among those `under` says are under the
 * point, and keeps what it was asked. Which shapes are under a point, and that the top one is
 * picked, is the real one's part (hit.browser.test.ts).
 */
function pickerOf(under: (x: number, y: number) => readonly string[]) {
  const asked: [Scene, number, number, number | undefined][] = [];
  const hit: Hit = {
    test() {
      throw new Error("moveTool tested a shape");
    },
    pick(scene, x, y, tolerance) {
      asked.push([scene, x, y, tolerance]);
      return Object.values(scene.shapes)
        .filter((s) => under(x, y).includes(s.id))
        .sort((a, b) => (a.z < b.z ? -1 : 1))
        .at(-1);
    },
  };
  return { hit, asked };
}

function setup(shapes: Shape[], under: (x: number, y: number) => readonly string[]) {
  const store = fakeStore(shapes, { width: 200, height: 200 });
  const selected: (string | null)[] = [];
  const { hit, asked } = pickerOf(under);
  const { drafts, press } = toolOn(moveTool({ tolerance: 2 }), store, {
    hit,
    select: (id) => selected.push(id),
  });
  const start = (x: number, y: number) => press(sample(x, y));
  const grab = (x: number, y: number): Drag => {
    const drag = start(x, y);
    if (!drag) throw new Error("did not hit a shape");
    return drag;
  };
  const transformOf = (id: string) => store.getScene().shapes[id]?.transform;
  return { store, start, grab, drafts, selected, transformOf, asked };
}

/** The line along y = 20 from x = 0 to 100, under a point within its half width and the tolerance. */
const onTheLine = (_x: number, y: number) => (Math.abs(y - 20) <= 4 ? ["a", "low", "high"] : []);

describe("moveTool", () => {
  it("lets two fingers resize the selected shape, unless it is made with resize: false", () => {
    expect(resizesWithTwoFingers(moveTool())).toBe(true);
    expect(resizesWithTwoFingers(moveTool({ frame: false }))).toBe(true);
    expect(resizesWithTwoFingers(moveTool({ resize: false }))).toBe(false);
  });

  it("of overlapping shapes, the top one (larger z) is picked", () => {
    const { start, selected, asked, store } = setup(
      [line("low", "a1", [0, 20, 100, 20]), line("high", "b1", [0, 20, 100, 20])],
      onTheLine,
    );
    start(50, 20);
    expect(selected).toEqual(["high"]);
    // It asks the hit tester at the press point, with its tolerance
    expect(asked).toEqual([[store.getScene(), 50, 20, 2]]);
  });

  it("dragging changes transform by the move amount, and release writes one update that a single undo reverts", () => {
    const { store, grab, transformOf, drafts } = setup(
      [line("a", "a1", [0, 20, 100, 20])],
      onTheLine,
    );
    const drag = grab(50, 20);
    drag.move?.([sample(60, 30)]);
    expect(drafts.at(-1)).toEqual([
      { op: "update", id: "a", props: { transform: [1, 0, 0, 1, 10, 10] } },
    ]);
    expect(transformOf("a")).toBeUndefined();
    drag.end?.(sample(70, 45));
    expect(transformOf("a")).toEqual([1, 0, 0, 1, 20, 25]);
    expect(drafts.at(-1)).toEqual([]);
    expect(store.steps).toEqual([
      [{ op: "update", id: "a", props: { transform: [1, 0, 0, 1, 20, 25] } }],
    ]);
    store.undo();
    expect(transformOf("a")).toBeUndefined();
  });

  it("for a shape that already has a transform, the move is applied before it", () => {
    const { grab, transformOf } = setup(
      [line("a", "a1", [0, 0, 10, 0], [2, 0, 0, 2, 20, 50])],
      () => ["a"],
    );
    const drag = grab(30, 50);
    drag.end?.(sample(35, 40));
    expect(transformOf("a")).toEqual([2, 0, 0, 2, 25, 40]);
  });

  it("just pressing and releasing writes nothing", () => {
    const { store, grab, transformOf } = setup([line("a", "a1", [0, 20, 100, 20])], onTheLine);
    const drag = grab(50, 20);
    drag.end?.(sample(50, 20));
    expect(transformOf("a")).toBeUndefined();
    expect(store.steps).toEqual([]);
  });

  it("cancel leaves it as it was and empties the draft", () => {
    const { store, grab, transformOf, drafts } = setup(
      [line("a", "a1", [0, 20, 100, 20])],
      onTheLine,
    );
    const drag = grab(50, 20);
    drag.move?.([sample(80, 80)]);
    drag.cancel?.();
    expect(transformOf("a")).toBeUndefined();
    expect(drafts.at(-1)).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("if the other side deletes it midway, it ends without writing anything", () => {
    const { store, grab } = setup([line("a", "a1", [0, 20, 100, 20])], onTheLine);
    const drag = grab(50, 20);
    drag.move?.([sample(60, 30)]);
    store.apply({ op: "delete", id: "a" });
    drag.end?.(sample(70, 40));
    expect(store.getScene().shapes.a).toBeUndefined();
    // Only the other user's delete is in the history; the drag added nothing
    expect(store.steps).toEqual([[{ op: "delete", id: "a" }]]);
  });

  it("where there is nothing, returns null and calls onSelect(null)", () => {
    const { start, selected } = setup([line("a", "a1", [0, 20, 100, 20])], onTheLine);
    expect(start(50, 80)).toBeNull();
    expect(selected).toEqual([null]);
  });
});

describe("moveTool: the dashed frame around the selected shape", () => {
  const RECT = "M100 100L300 100L300 250L100 250Z";
  const RECT_STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };
  const rect: Shape = { id: "rect", type: "path", z: "a1", d: RECT, style: RECT_STYLE };
  const FRAME_GAP_CSS_PX = 4;
  const frameOf = (
    b: ToolBoard,
    shape: { left: number; top: number; right: number; bottom: number; lineWidth: number },
  ) => {
    const gap = FRAME_GAP_CSS_PX * b.unitsPerPixel + shape.lineWidth / 2;
    return {
      left: shape.left - gap,
      top: shape.top - gap,
      right: shape.right + gap,
      bottom: shape.bottom + gap,
    };
  };
  const RECT_BOX = { left: 100, top: 100, right: 300, bottom: 250, lineWidth: 4 };
  const movedBy = (box: typeof RECT_BOX, dx: number, dy: number) => ({
    ...box,
    left: box.left + dx,
    right: box.right + dx,
    top: box.top + dy,
    bottom: box.bottom + dy,
  });
  const setup = (unitsPerPixel = 2, options: MoveToolOptions = {}) =>
    toolBoard(moveTool(options), { shapes: [rect], unitsPerPixel });

  it("shows when a shape is pressed, and goes when nothing is pressed", () => {
    const b = setup();
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
    b.tap([200, 100]);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    b.tap([600, 500]);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("is 4 CSS pixels outside the outline, whatever the size the canvas is shown at", () => {
    for (const shown of [800, 360]) {
      const b = setup(800 / shown);
      b.tap([200, 100]);
      expect(b.dashedFrameAround(frameOf(b, RECT_BOX)), `${shown}`).toBe(true);
      const twiceAsFarOut = frameOf(b, { ...RECT_BOX, lineWidth: 4 + 8 * b.unitsPerPixel });
      expect(b.dashedFrameAround(twiceAsFarOut), `${shown}`).toBe(false);
    }
  });

  it("follows the shape while it is dragged, and stays with it after the release", () => {
    const b = setup();
    const clearOfTheOldPlace = [300, 240] as const;
    const moved = movedBy(RECT_BOX, ...clearOfTheOldPlace);
    b.down([200, 100]);
    b.move([200 + clearOfTheOldPlace[0], 100 + clearOfTheOldPlace[1]]);
    expect(b.dashedFrameAround(frameOf(b, moved))).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
    b.up([200 + clearOfTheOldPlace[0], 100 + clearOfTheOldPlace[1]]);
    expect(b.dashedFrameAround(frameOf(b, moved))).toBe(true);
    b.store.undo();
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, moved))).toBe(false);
  });

  it("goes while the selected shape is not in the scene, and is back when the shape is", () => {
    const b = setup();
    b.tap([200, 100]);
    b.store.apply({ op: "delete", id: "rect" });
    expect(b.selected()).toBe("rect");
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
    b.store.apply({ op: "put", shape: rect });
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
  });

  it("shows for a shape selected from outside the tool, and goes when the selection is cleared", () => {
    const b = setup();
    b.select("rect");
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    b.select(null);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("is around the other shape after that one is pressed", () => {
    const line: Shape = {
      id: "line",
      type: "path",
      z: "a2",
      d: "M400 400L700 400",
      style: { strokeStyle: "#111111", lineWidth: 4, lineCap: "round", lineJoin: "round" },
    };
    const b = toolBoard(moveTool(), { shapes: [rect, line] });
    const lineBox = { left: 400, top: 400, right: 700, bottom: 400, lineWidth: 4 };
    b.tap([200, 100]);
    b.tap([550, 400]);
    expect(b.dashedFrameAround(frameOf(b, lineBox))).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("frame sets the color, and false leaves the frame out", () => {
    const red = setup(2, { frame: "#e11d48" });
    red.tap([200, 100]);
    expect(red.dashedFrameAround(frameOf(red, RECT_BOX), reddish)).toBe(true);
    expect(red.dashedFrameAround(frameOf(red, RECT_BOX), bluish)).toBe(false);

    const none = setup(2, { frame: false });
    none.tap([200, 100]);
    expect(none.selected()).not.toBeNull();
    expect(none.dashedFrameAround(frameOf(none, RECT_BOX), reddish)).toBe(false);
    expect(none.dashedFrameAround(frameOf(none, RECT_BOX), bluish)).toBe(false);
  });

  it("draws no handles", () => {
    const b = setup();
    b.tap([200, 100]);
    expect(b.handleAt(100, 100)).toBe(false);
  });
});

describe("moveTool: the corner handles", () => {
  const RECT = "M100 100L300 100L300 200L100 200Z";
  const RECT_STYLE = { strokeStyle: "#000", lineWidth: 2 };
  const rect: Shape = { id: "rect", type: "path", z: "a1", d: RECT, style: RECT_STYLE };
  const UNITS = 2;
  const FRAME_GAP = 4 * UNITS;
  const HANDLE_SIZE = 8 * UNITS;
  const OUTLINE = { minX: 99, minY: 99, maxX: 301, maxY: 201 };
  const FRAME_BOTTOM_RIGHT: [number, number] = [OUTLINE.maxX + FRAME_GAP, OUTLINE.maxY + FRAME_GAP];
  const closeTo = (values: number[]) => values.map((v) => expect.closeTo(v, 6));

  const selectedRect = (options: MoveToolOptions = {}, unitsPerPixel = UNITS, shape = rect) =>
    toolBoard(moveTool(options), { shapes: [shape], unitsPerPixel, selected: "rect" });
  const transformOf = (b: ToolBoard, id = "rect") => b.store.getScene().shapes[id]?.transform;

  function recordOverlay(b: ToolBoard) {
    const { ctx } = b;
    const cssPx = (units: number) => units * ctx.getTransform().a;
    const frames: number[] = [];
    const handles: { size: number; lineWidth: number }[] = [];
    const { strokeRect, rect: rectOf } = ctx;
    ctx.strokeRect = function (...args) {
      frames.push(cssPx(this.lineWidth));
      return strokeRect.apply(this, args);
    };
    ctx.rect = function (...args) {
      handles.push({ size: cssPx(args[2]), lineWidth: cssPx(this.lineWidth) });
      return rectOf.apply(this, args);
    };
    return { frames, handles };
  }

  it("dragging a corner resizes the shape with the opposite corner in place and the proportions kept, as one undo step", () => {
    const b = selectedRect();
    const [width, height] = [OUTLINE.maxX - OUTLINE.minX, OUTLINE.maxY - OUTLINE.minY];
    const twiceAsLarge: [number, number] = [
      OUTLINE.minX + width * 2 + FRAME_GAP,
      OUTLINE.minY + height * 2 + FRAME_GAP,
    ];
    b.down(FRAME_BOTTOM_RIGHT);
    b.move(twiceAsLarge);
    expect(b.drafts.at(-1)).toEqual([
      {
        op: "update",
        id: "rect",
        props: { transform: closeTo([2, 0, 0, 2, -OUTLINE.minX, -OUTLINE.minY]) },
      },
    ]);
    expect(transformOf(b)).toBeUndefined();
    b.up(twiceAsLarge);
    expect(transformOf(b)).toEqual(closeTo([2, 0, 0, 2, -OUTLINE.minX, -OUTLINE.minY]));
    expect(b.drafts.at(-1)).toEqual([]);
    expect(b.store.steps).toHaveLength(1);
    expect(b.selections).toEqual([]);
    b.store.undo();
    expect(transformOf(b)).toBeUndefined();
  });

  it("the top left handle keeps the bottom right corner, and a drag off the diagonal keeps the proportions", () => {
    const b = selectedRect();
    const topLeft: [number, number] = [OUTLINE.minX - FRAME_GAP, OUTLINE.minY - FRAME_GAP];
    b.drag(topLeft, [topLeft[0] + 101, topLeft[1] + 30]);
    const [a, bb, c, d, e, f] = transformOf(b) as number[];
    expect(a).toBeCloseTo(d as number, 9);
    expect(a).toBeLessThan(1);
    expect([bb, c]).toEqual([0, 0]);
    expect((a as number) * OUTLINE.maxX + (e as number)).toBeCloseTo(OUTLINE.maxX, 6);
    expect((d as number) * OUTLINE.maxY + (f as number)).toBeCloseTo(OUTLINE.maxY, 6);
  });

  it("does not go smaller than 4 CSS pixels on screen, nor turn the shape over", () => {
    const b = selectedRect();
    b.drag(FRAME_BOTTOM_RIGHT, [-500, -500]);
    const [a, , , d] = transformOf(b) as number[];
    const fourCssPx = 4 * UNITS;
    const longerSide = OUTLINE.maxX - OUTLINE.minX;
    expect(a).toBeCloseTo(fourCssPx / longerSide, 6);
    expect(d).toBeCloseTo(fourCssPx / longerSide, 6);
  });

  it("writes nothing for a press and release in place", () => {
    const b = selectedRect();
    b.drag(FRAME_BOTTOM_RIGHT, FRAME_BOTTOM_RIGHT);
    expect(b.store.steps).toEqual([]);
    expect(transformOf(b)).toBeUndefined();
  });

  it("a handle is grabbed within 12 CSS pixels, 22 for touch", () => {
    const awayBy = (cssPx: number): [number, number] => [
      FRAME_BOTTOM_RIGHT[0] + cssPx * UNITS,
      FRAME_BOTTOM_RIGHT[1],
    ];
    const further: [number, number] = [600, 500];
    const grabbed = (cssPx: number, who: "mouse" | "touch") => {
      const b = selectedRect();
      b.drag(awayBy(cssPx), further, { who });
      return transformOf(b) !== undefined;
    };
    expect(grabbed(11, "mouse")).toBe(true);
    expect(grabbed(13, "mouse")).toBe(false);
    expect(grabbed(21, "touch")).toBe(true);
    expect(grabbed(23, "touch")).toBe(false);
    const mouse = selectedRect();
    mouse.drag(awayBy(16), further);
    expect(mouse.selections).toEqual([null]);
    expect(transformOf(mouse)).toBeUndefined();
    const touch = selectedRect();
    touch.drag(awayBy(16), further, { who: "touch" });
    expect((transformOf(touch) as number[])[0]).toBeGreaterThan(1);
    expect(touch.selections).toEqual([]);
  });

  it("are 8 CSS pixel squares at the corners of the frame, also on a resized shape and zoomed in", () => {
    const resized: Shape = { ...rect, transform: [3, 0, 0, 3, 0, 0] };
    const boards = [selectedRect(), selectedRect({}, UNITS, resized), selectedRect({}, 1)];
    const handles: { size: number; lineWidth: number }[] = [];
    const frames: number[] = [];
    for (const b of boards) {
      const recorded = recordOverlay(b);
      b.paint();
      handles.push(...recorded.handles);
      frames.push(...recorded.frames);
    }
    expect(handles).toHaveLength(12);
    for (const handle of handles) {
      expect(handle.size).toBeCloseTo(8, 6);
      expect(handle.lineWidth).toBeCloseTo(1.5, 6);
    }
    expect(frames).toEqual(closeTo([1, 1, 1]));
  });

  it("resize: false leaves them out", () => {
    const b = selectedRect({ resize: false });
    const { handles, frames } = recordOverlay(b);
    b.paint();
    expect(handles).toEqual([]);
    expect(frames).toHaveLength(1);
    b.drag(FRAME_BOTTOM_RIGHT, [600, 500]);
    expect(transformOf(b)).toBeUndefined();
    expect(b.store.steps).toEqual([]);
  });

  it("frame: false still has the handles", () => {
    const b = selectedRect({ frame: false });
    const { handles, frames } = recordOverlay(b);
    b.paint();
    expect(handles).toHaveLength(4);
    expect(frames).toEqual([]);
  });

  it("on a shape smaller than 24 CSS pixels they sit outside, and a press in the middle moves it", () => {
    const small: Shape = {
      id: "small",
      type: "path",
      z: "a1",
      d: "M100 100L120 100L120 120L100 120Z",
      style: { fillStyle: "#000" },
    };
    const b = toolBoard(moveTool(), { shapes: [small], unitsPerPixel: UNITS });
    b.drag([110, 110], [150, 130]);
    expect(transformOf(b, "small")).toEqual([1, 0, 0, 1, 40, 20]);
    const movedFrameBottomRight = { x: 160 + FRAME_GAP, y: 140 + FRAME_GAP };
    const offTheDiagonal = HANDLE_SIZE / Math.SQRT2;
    const outsideTheBottomRightCorner: [number, number] = [
      movedFrameBottomRight.x + offTheDiagonal,
      movedFrameBottomRight.y + offTheDiagonal,
    ];
    b.drag(outsideTheBottomRightCorner, [260, 260]);
    expect((transformOf(b, "small") as number[])[0]).toBeGreaterThan(1);
    expect(b.store.steps).toHaveLength(2);
  });
});

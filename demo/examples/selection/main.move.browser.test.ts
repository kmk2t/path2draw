import { type MoveToolOptions, moveTool, zoomGestures } from "path2draw";
import { describe, expect, it } from "vitest";
import { type Board, board, isBlack, isWhite, type Xy } from "../../testing/eraser-board.ts";
import { fire } from "../../testing/page.ts";
import {
  type Box,
  bluish,
  dashedFrameAround,
  frameOf,
  movedBy,
  recordOverlay,
  reddish,
} from "../../testing/selection-board.ts";

function setup(options: MoveToolOptions = {}, shownWidth = 800) {
  const selections: (string | null)[] = [];
  const b = board(moveTool(options), { shownWidth });
  // The id that each change of which shape is selected ends with (null: nothing is selected).
  // A change of the selected shape itself, such as a move, is not one of them
  let last: string | null = null;
  b.drawing.onChange((change) => {
    if (!change.selection) return;
    const now = b.drawing.selection.ids[0] ?? null;
    if (now === last) return;
    last = now;
    selections.push(now);
  });
  return { b, selections };
}

const IDENTITY = [1, 0, 0, 1, 0, 0];
const transformOf = (b: Board, id: string): number[] => [
  ...(b.drawing.getByIds([id])[0]?.transform ?? IDENTITY),
];
/** The transform of the selected shape as `drawing.selection` has it (as drawn, also while dragging) */
const shownTransformOf = (b: Board): number[] => [
  ...(b.drawing.selection.shapes[0]?.transform ?? IDENTITY),
];
const inkedNear = (b: Board, x: number, y: number) =>
  [-4, -2, 0, 2, 4].some((dx) => !isWhite(b.pixel(x + dx, y)));
const closeTo = (values: number[]) => values.map((v) => expect.closeTo(v, 6));

const LINE = "M0 20L100 20";
const stroke = { strokeStyle: "#000000", lineWidth: 4, lineCap: "round" } as const;

describe("moveTool picks and moves", () => {
  it("of overlapping shapes, picks the top one, within the tolerance", () => {
    const { b, selections } = setup({ tolerance: 2 });
    const low = b.add(LINE, stroke);
    const high = b.add(LINE, stroke);
    b.tap([50, 20 + 2 + 2]);
    expect(selections).toEqual([high]);
    expect(b.drawing.selection.ids).toEqual([high]);
    b.tap([50, 20 + 2 + 3]);
    expect(selections).toEqual([high, null]);
    expect(b.drawing.selection.ids).toEqual([]);
    b.drawing.update([{ id: high, z: { below: low } }]);
    b.tap([50, 20]);
    expect(b.drawing.selection.ids).toEqual([low]);
  });

  it("dragging moves the shape, and the release writes one update that a single undo reverts", () => {
    const { b } = setup();
    const line = b.add(LINE, stroke);
    const changes = b.changes();
    b.down([50, 20]);
    b.move([60, 30]);
    // While dragging, the selection and the canvas have the shape moved, and nothing is written yet
    expect(shownTransformOf(b)).toEqual([1, 0, 0, 1, 10, 10]);
    expect(isBlack(b.pixel(50, 30))).toBe(true);
    expect(isWhite(b.pixel(50, 20))).toBe(true);
    expect(transformOf(b, line)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
    b.up([70, 45]);
    expect(transformOf(b, line)).toEqual([1, 0, 0, 1, 20, 25]);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(transformOf(b, line)).toEqual(IDENTITY);
  });

  it("a shape that already has a transform is moved by the same amount", () => {
    const { b } = setup();
    const line = b.add("M0 0L10 0", stroke);
    b.drawing.update([{ id: line, transform: [2, 0, 0, 2, 20, 50] }]);
    b.drag([30, 50], [35, 40]);
    expect(transformOf(b, line)).toEqual([2, 0, 0, 2, 25, 40]);
  });

  it("just pressing and releasing writes nothing", () => {
    const { b } = setup();
    const line = b.add(LINE, stroke);
    const changes = b.changes();
    b.tap([50, 20]);
    expect(transformOf(b, line)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
  });

  it("drawing.cancel() leaves the shape as it was", () => {
    const { b } = setup();
    const line = b.add(LINE, stroke);
    const changes = b.changes();
    b.down([50, 20]);
    b.move([80, 80]);
    b.drawing.cancel();
    expect(transformOf(b, line)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
  });

  it("if the shape is removed in the middle of the drag, the end tells the removal once and writes nothing more", () => {
    const { b } = setup();
    const line = b.add(LINE, stroke);
    const changes = b.changes();
    b.down([50, 20]);
    b.move([60, 30]);
    b.drawing.remove([line]);
    b.up([70, 40]);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(transformOf(b, line)).toEqual(IDENTITY);
  });

  it("where there is nothing, selects nothing and clears the selection", () => {
    const { b, selections } = setup();
    const line = b.add(LINE, stroke);
    b.down([50, 80]);
    b.up([50, 80]);
    expect(selections).toEqual([]);
    b.tap([50, 20]);
    b.down([50, 80]);
    b.up([50, 80]);
    expect(selections).toEqual([line, null]);
    expect(b.drawing.selection.ids).toEqual([]);
  });

  it("two fingers resize the selected shape, unless it is made with resize: false", () => {
    const pinch = (options: MoveToolOptions) => {
      const b = board(moveTool(options), { zoom: zoomGestures() });
      const rect = b.add("M100 100H300V300H100Z", { fillStyle: "#cccccc" });
      b.drawing.select([rect]);
      const touch = (id: number): PointerEventInit => ({
        pointerType: "touch",
        pointerId: id,
        isPrimary: id === 1,
      });
      const [one, two] = [touch(1), touch(2)];
      fire(b.canvas, "pointerdown", 180, 200, one);
      fire(b.canvas, "pointerdown", 220, 200, two);
      fire(b.canvas, "pointermove", 140, 200, one);
      fire(b.canvas, "pointermove", 260, 200, two);
      fire(b.canvas, "pointerup", 140, 200, one);
      fire(b.canvas, "pointerup", 260, 200, two);
      const scale = () => transformOf(b, rect)[0] as number;
      const resized = scale();
      const undo = () => {
        b.drawing.undo();
        return scale();
      };
      return { zoom: b.drawing.view.zoom, scale: resized, undo };
    };
    const resized = pinch({});
    expect(resized.scale).toBeGreaterThan(1);
    expect(resized.zoom).toBe(1);
    expect(resized.undo()).toBe(1);
    const zoomed = pinch({ resize: false });
    expect(zoomed.scale).toBe(1);
    expect(zoomed.zoom).toBeGreaterThan(1);
  });
});

describe("moveTool: the dashed frame around the selected shape", () => {
  const RECT = "M100 100L300 100L300 250L100 250Z";
  const RECT_STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" } as const;
  const RECT_BOX: Box = { left: 100, top: 100, right: 300, bottom: 250 };
  const LINE_WIDTH = 4;
  const frame = (b: Board, box = RECT_BOX, lineWidth = LINE_WIDTH) => frameOf(b, box, lineWidth);
  const frameShown = (b: Board, box: Box = frame(b), color = bluish) =>
    dashedFrameAround(b, box, color);
  const rectBoard = (options: MoveToolOptions = {}, shownWidth = 400) => {
    const { b, selections } = setup(options, shownWidth);
    const rect = b.add(RECT, RECT_STYLE);
    return { b, rect, selections };
  };

  it("shows when a shape is pressed, and goes when nothing is pressed", () => {
    const { b } = rectBoard();
    expect(frameShown(b)).toBe(false);
    b.tap([200, 100]);
    expect(frameShown(b)).toBe(true);
    b.tap([600, 500]);
    expect(frameShown(b)).toBe(false);
  });

  it("is 4 CSS pixels outside the outline, whatever the size the canvas is shown at", () => {
    for (const shown of [800, 360]) {
      const { b } = rectBoard({ rotate: false }, shown);
      b.tap([200, 100]);
      expect(frameShown(b), `${shown}`).toBe(true);
      const twiceAsFarOut = frame(b, RECT_BOX, LINE_WIDTH + 8 * b.unitsPerPixel);
      expect(frameShown(b, twiceAsFarOut), `${shown}`).toBe(false);
    }
  });

  it("follows the shape while it is dragged, and stays with it after the release and after an undo", () => {
    const { b } = rectBoard();
    const clearOfTheOldPlace = [300, 240] as const;
    const moved = frame(b, movedBy(RECT_BOX, ...clearOfTheOldPlace));
    const to: Xy = [200 + clearOfTheOldPlace[0], 100 + clearOfTheOldPlace[1]];
    b.down([200, 100]);
    b.move(to);
    expect(frameShown(b, moved)).toBe(true);
    expect(frameShown(b)).toBe(false);
    b.up(to);
    expect(frameShown(b, moved)).toBe(true);
    b.drawing.undo();
    expect(frameShown(b)).toBe(true);
    expect(frameShown(b, moved)).toBe(false);
  });

  it("goes when the selected shape is removed", () => {
    const { b, rect } = rectBoard();
    b.tap([200, 100]);
    b.drawing.remove([rect]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(frameShown(b)).toBe(false);
  });

  it("shows for a shape selected from outside the tool, and goes when the selection is cleared", () => {
    const { b, rect } = rectBoard();
    b.drawing.select([rect]);
    expect(frameShown(b)).toBe(true);
    b.drawing.select([]);
    expect(frameShown(b)).toBe(false);
  });

  it("is around the other shape after that one is pressed", () => {
    const { b } = rectBoard();
    b.add("M400 400L700 400", { strokeStyle: "#111111", lineWidth: 4, lineCap: "round" });
    b.tap([200, 100]);
    b.tap([550, 400]);
    const lineBox: Box = { left: 400, top: 400, right: 700, bottom: 400 };
    expect(frameShown(b, frame(b, lineBox))).toBe(true);
    expect(frameShown(b)).toBe(false);
  });

  it("frame sets the color, and false leaves the frame out", () => {
    const red = rectBoard({ frame: "#e11d48" });
    red.b.tap([200, 100]);
    expect(frameShown(red.b, frame(red.b), reddish)).toBe(true);
    expect(frameShown(red.b, frame(red.b), bluish)).toBe(false);

    const none = rectBoard({ frame: false });
    none.b.tap([200, 100]);
    expect(none.b.drawing.selection.ids).toEqual([none.rect]);
    expect(frameShown(none.b, frame(none.b), reddish)).toBe(false);
    expect(frameShown(none.b, frame(none.b), bluish)).toBe(false);
  });
});

describe("moveTool: the corner handles", () => {
  const RECT = "M100 100L300 100L300 200L100 200Z";
  const UNITS = 2;
  const FRAME_GAP = 4 * UNITS;
  const HANDLE_SIZE = 8 * UNITS;
  const OUTLINE = { minX: 99, minY: 99, maxX: 301, maxY: 201 };
  const FRAME_BOTTOM_RIGHT: Xy = [OUTLINE.maxX + FRAME_GAP, OUTLINE.maxY + FRAME_GAP];

  function selectedRect(options: MoveToolOptions = {}, unitsPerPixel = UNITS, resize = false) {
    const { b, selections } = setup(options, 800 / unitsPerPixel);
    const rect = b.add(RECT, { strokeStyle: "#000000", lineWidth: 2 });
    if (resize) b.drawing.update([{ id: rect, transform: [3, 0, 0, 3, 0, 0] }]);
    b.drawing.select([rect]);
    selections.length = 0; // only what the pointer does to the selection is counted
    return { b, rect, selections };
  }

  it("dragging a corner resizes the shape with the opposite corner in place and the proportions kept, as one undo step", () => {
    const { b, rect, selections } = selectedRect();
    const [width, height] = [OUTLINE.maxX - OUTLINE.minX, OUTLINE.maxY - OUTLINE.minY];
    const twiceAsLarge: Xy = [
      OUTLINE.minX + width * 2 + FRAME_GAP,
      OUTLINE.minY + height * 2 + FRAME_GAP,
    ];
    const expected = closeTo([2, 0, 0, 2, -OUTLINE.minX, -OUTLINE.minY]);
    const changes = b.changes();
    b.down(FRAME_BOTTOM_RIGHT);
    b.move(twiceAsLarge);
    // While dragging, the selection and the canvas have the shape at twice the size, and nothing is written yet
    expect(shownTransformOf(b)).toEqual(expected);
    expect(inkedNear(b, 501, 200)).toBe(true);
    expect(inkedNear(b, 301, 150)).toBe(false);
    expect(transformOf(b, rect)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
    b.up(twiceAsLarge);
    expect(transformOf(b, rect)).toEqual(expected);
    expect(b.changes()).toBe(changes + 1);
    expect(selections).toEqual([]);
    b.drawing.undo();
    expect(transformOf(b, rect)).toEqual(IDENTITY);
  });

  it("the top left handle keeps the bottom right corner, and a drag off the diagonal keeps the proportions", () => {
    const { b, rect } = selectedRect();
    const topLeft: Xy = [OUTLINE.minX - FRAME_GAP, OUTLINE.minY - FRAME_GAP];
    b.drag(topLeft, [topLeft[0] + 101, topLeft[1] + 30]);
    const [a, skewY, c, d, e, f] = transformOf(b, rect) as number[];
    expect(a).toBeCloseTo(d as number, 9);
    expect(a).toBeLessThan(1);
    expect([skewY, c]).toEqual([0, 0]);
    expect((a as number) * OUTLINE.maxX + (e as number)).toBeCloseTo(OUTLINE.maxX, 6);
    expect((d as number) * OUTLINE.maxY + (f as number)).toBeCloseTo(OUTLINE.maxY, 6);
  });

  it("does not go smaller than 4 CSS pixels on screen, nor turn the shape over", () => {
    const { b, rect } = selectedRect();
    b.drag(FRAME_BOTTOM_RIGHT, [-500, -500]);
    const [a, , , d] = transformOf(b, rect) as number[];
    const fourCssPx = 4 * UNITS;
    const longerSide = OUTLINE.maxX - OUTLINE.minX;
    expect(a).toBeCloseTo(fourCssPx / longerSide, 6);
    expect(d).toBeCloseTo(fourCssPx / longerSide, 6);
  });

  it("writes nothing for a press and release in place", () => {
    const { b, rect } = selectedRect();
    const changes = b.changes();
    b.drag(FRAME_BOTTOM_RIGHT, FRAME_BOTTOM_RIGHT);
    expect(b.changes()).toBe(changes);
    expect(transformOf(b, rect)).toEqual(IDENTITY);
  });

  it("a handle is grabbed within 12 CSS pixels, 22 for touch", () => {
    const awayBy = (cssPx: number): Xy => [
      FRAME_BOTTOM_RIGHT[0] + cssPx * UNITS,
      FRAME_BOTTOM_RIGHT[1],
    ];
    const further: Xy = [600, 500];
    const touch = { pointerType: "touch" } as const;
    const grabbed = (cssPx: number, init: PointerEventInit = {}) => {
      const { b, rect } = selectedRect();
      b.drag(init, awayBy(cssPx), further);
      return transformOf(b, rect)[0] !== 1;
    };
    expect(grabbed(11)).toBe(true);
    expect(grabbed(13)).toBe(false);
    expect(grabbed(21, touch)).toBe(true);
    expect(grabbed(23, touch)).toBe(false);

    const mouse = selectedRect();
    mouse.b.drag(awayBy(16), further);
    expect(mouse.selections).toEqual([null]);
    expect(transformOf(mouse.b, mouse.rect)).toEqual(IDENTITY);
    const finger = selectedRect();
    finger.b.drag(touch, awayBy(16), further);
    expect(transformOf(finger.b, finger.rect)[0]).toBeGreaterThan(1);
    expect(finger.selections).toEqual([]);
  });

  it("are 8 CSS pixel squares at the corners of the frame, also on a resized shape and zoomed in", () => {
    const boards = [selectedRect(), selectedRect({}, UNITS, true), selectedRect({}, 1)];
    const handles: { size: number; lineWidth: number }[] = [];
    const frames: number[] = [];
    for (const { b } of boards) {
      const recorded = recordOverlay(b);
      b.drawing.redraw();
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
    const { b, rect } = selectedRect({ resize: false });
    const { handles, frames } = recordOverlay(b);
    b.drawing.redraw();
    expect(handles).toEqual([]);
    expect(frames).toHaveLength(1);
    const changes = b.changes();
    b.drag(FRAME_BOTTOM_RIGHT, [600, 500]);
    expect(transformOf(b, rect)).toEqual(IDENTITY);
    expect(b.changes()).toBe(changes);
  });

  it("frame: false still has the handles", () => {
    const { b } = selectedRect({ frame: false });
    const { handles, frames } = recordOverlay(b);
    b.drawing.redraw();
    expect(handles).toHaveLength(4);
    expect(frames).toEqual([]);
  });

  it("on a shape smaller than 24 CSS pixels they sit outside, and a press in the middle moves it", () => {
    const { b } = setup({}, 800 / UNITS);
    const small = b.add("M100 100L120 100L120 120L100 120Z", { fillStyle: "#000000" });
    const changes = b.changes();
    b.drag([110, 110], [150, 130]);
    expect(transformOf(b, small)).toEqual([1, 0, 0, 1, 40, 20]);
    const movedFrameBottomRight = { x: 160 + FRAME_GAP, y: 140 + FRAME_GAP };
    const offTheDiagonal = HANDLE_SIZE / Math.SQRT2;
    const outsideTheBottomRightCorner: Xy = [
      movedFrameBottomRight.x + offTheDiagonal,
      movedFrameBottomRight.y + offTheDiagonal,
    ];
    b.drag(outsideTheBottomRightCorner, [260, 260]);
    expect(transformOf(b, small)[0]).toBeGreaterThan(1);
    expect(b.changes()).toBe(changes + 2);
  });
});

describe("the selection and the shapes that cannot be in it", () => {
  const selectedLine = () => {
    const { b, selections } = setup();
    const line = b.add(LINE, stroke);
    b.drawing.select([line]);
    selections.length = 0;
    return { b, line, selections };
  };

  it.each([
    ["hiding", { hidden: true }],
    ["locking", { locked: true }],
  ] as const)(
    "%s the selected shape takes it out of the selection, and tells it once",
    (_, change) => {
      const { b, line, selections } = selectedLine();
      b.drawing.update([{ id: line, ...change }]);
      expect(b.drawing.selection.ids).toEqual([]);
      expect(b.drawing.selection.shapes).toEqual([]);
      expect(selections).toEqual([null]);
    },
  );

  it("removing the selected shape takes it out of the selection, and an undo does not select it again", () => {
    const { b, line, selections } = selectedLine();
    b.drawing.remove([line]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(selections).toEqual([null]);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(1);
    expect(b.drawing.selection.ids).toEqual([]);
  });

  it("select drops a hidden, a locked and an unknown id, and returns false; true when it took every id", () => {
    const { b } = setup();
    const free = b.add(LINE, stroke);
    const other = b.add(LINE, stroke);
    const hidden = b.add(LINE, stroke);
    const locked = b.add(LINE, stroke);
    b.drawing.update([
      { id: hidden, hidden: true },
      { id: locked, locked: true },
    ]);
    expect(b.drawing.select([free, other])).toBe(true);
    expect(b.drawing.selection.ids).toEqual([free, other]);
    expect(b.drawing.select([free, hidden])).toBe(false);
    expect(b.drawing.selection.ids).toEqual([free]);
    expect(b.drawing.select([locked, other])).toBe(false);
    expect(b.drawing.selection.ids).toEqual([other]);
    expect(b.drawing.select([free, "no-such-shape"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual([free]);
    expect(b.drawing.select([])).toBe(true);
    expect(b.drawing.selection.ids).toEqual([]);
  });

  it("a hidden or a locked shape cannot be pressed to select it", () => {
    const { b, selections } = setup();
    const hidden = b.add(LINE, stroke);
    b.drawing.update([{ id: hidden, hidden: true }]);
    b.tap([50, 20]);
    expect(selections).toEqual([]);
    b.drawing.update([{ id: hidden, hidden: false, locked: true }]);
    b.tap([50, 20]);
    expect(selections).toEqual([]);
  });
});

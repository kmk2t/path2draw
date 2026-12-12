import { describe, expect, it } from "vitest";
import {
  type Board,
  bluish,
  editBoard,
  IDENTITY,
  LINE,
  type Matrix,
  path,
  RECT_STYLE,
  sameD,
  type XY,
} from "../../testing/edit-board.ts";
import { absoluteD } from "../../testing/path-d.ts";

const RECT = "M100 100L300 100L300 250L100 250Z";
const SKEWED = "M100 100L300 100L300 250L120 250Z";
const box = (x0: number, y0: number, x1: number, y1: number) =>
  `M${x0} ${y0}L${x1} ${y0}L${x1} ${y1}L${x0} ${y1}Z`;
const CORNERS = [
  [100, 100],
  [300, 100],
  [300, 250],
  [100, 250],
] as const;
const SIDES = [
  [200, 100],
  [300, 175],
  [200, 250],
  [100, 175],
] as const;

const withRect = (d = RECT, inside: XY = [200, 175], unitsPerPixel?: number) => {
  const b = editBoard(
    [path(d, { style: RECT_STYLE })],
    unitsPerPixel === undefined ? {} : { unitsPerPixel },
  );
  b.tap(inside);
  return b;
};
/** Whether a drag from `at` moves a point (and not the whole shape); undoes the drag */
const grabsAt = (b: Board, [x, y]: XY): boolean => {
  const before = b.d();
  b.drag([x, y], [x + 10, y + 10]);
  const grabbed = absoluteD(b.d()) !== absoluteD(before) && !b.isMoved();
  if (b.drawing.canUndo) b.drawing.undo();
  return grabbed;
};
const sideHandleIsAt = (b: Board, [x, y]: XY) => b.handleAt(x, y, bluish, 4);
const expectEightHandles = (b: Board, why = "") => {
  for (const at of CORNERS) expect(b.handleAt(at[0], at[1]), `${why} ${at}`).toBe(true);
  for (const at of SIDES) expect(sideHandleIsAt(b, at), `${why} ${at}`).toBe(true);
};

describe("editTool: a rectangle has 8 handles", () => {
  it("has a handle on each corner and in the middle of each side, however its path data is written", () => {
    expectEightHandles(withRect());
    // The path data shapeTool writes for a drag from one corner to the other, and other orders
    for (const d of [
      "M300 100L100 100L100 250L300 250Z",
      "M100 250L300 250L300 100L100 100Z",
      "M300 250L100 250L100 100L300 100Z",
      "M300 100L300 250L100 250L100 100Z",
      "M100 100L100 250L300 250L300 100Z",
    ]) {
      expectEightHandles(withRect(d, [200, 100]), d);
    }
  });

  it("a slanted four-sided shape, an open one and a shape of five points are polylines: a handle on each point only", () => {
    for (const [d, middleOfFirstSide] of [
      [SKEWED, [200, 100]],
      ["M100 100L300 120L300 250L100 250Z", [200, 110]],
      ["M100 100L300 100L300 250L100 250", [200, 100]],
      ["M100 100L300 100L300 250L100 250L100 100Z", [200, 100]],
    ] as const) {
      const b = withRect(d);
      expect(grabsAt(b, middleOfFirstSide), d).toBe(false);
      expect(grabsAt(b, [300, 250]), d).toBe(true);
    }
    const b = withRect(SKEWED);
    for (const [x, y] of [
      [100, 100],
      [300, 100],
      [300, 250],
      [120, 250],
    ] as const) {
      expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    }
  });

  it("a corner moves in both directions, and the corner across from it stays", () => {
    const b = withRect();
    const style = b.drawing.get(b.pathOf(0))?.style;
    b.drag([300, 250], [340, 290]);
    sameD(b, box(100, 100, 340, 290));
    expect(b.drawing.get(b.pathOf(0))?.style).toEqual(style);
    expect(b.handleAt(340, 290)).toBe(true);
    b.drag([100, 100], [90, 80]);
    sameD(b, box(90, 80, 340, 290));
  });

  it("the middle of a side moves that side only: the width and the other sides stay", () => {
    const b = withRect();
    b.drag([200, 100], [230, 60]);
    sameD(b, box(100, 60, 300, 250));
    b.drawing.undo();
    b.drag([300, 175], [340, 190]);
    sameD(b, box(100, 100, 340, 250));
    b.drawing.undo();
    b.drag([100, 175], [70, 160]);
    sameD(b, box(70, 100, 300, 250));
    b.drawing.undo();
    b.drag([200, 250], [210, 280]);
    sameD(b, box(100, 100, 300, 280));
  });

  it("the shape moves by what the pointer moved, not to where it was pressed", () => {
    const b = withRect();
    b.drag([303, 247], [323, 267]);
    sameD(b, box(100, 100, 320, 270));
  });

  it("a drag is one undo step, and an undo brings the shape back", () => {
    const b = withRect();
    b.drag([300, 250], [340, 290]);
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    sameD(b, RECT);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the style, the order and the id stay: the other shapes are not touched", () => {
    const other = box(500, 100, 700, 250);
    const b = editBoard([path(RECT, { style: RECT_STYLE }), path(other, { style: RECT_STYLE })]);
    const styles = b.drawing.paths.map((p) => b.drawing.get(p)?.style);
    b.tap([200, 175]);
    b.drag([100, 250], [60, 300]);
    expect(b.drawing.paths).toHaveLength(2);
    expect(b.drawing.paths.map((p) => b.drawing.get(p)?.style)).toEqual(styles);
    sameD(b, box(60, 100, 300, 300));
    sameD(b, other, 1);
  });

  it("dragged past the other side, the rectangle turns over and grows the other way", () => {
    const b = withRect();
    b.drag([100, 175], [350, 175]);
    sameD(b, box(300, 100, 350, 250));
    b.drawing.undo();
    b.drag([100, 100], [320, 270]);
    sameD(b, box(300, 250, 320, 270));
    b.drawing.undo();
    b.drag([200, 250], [200, 20]);
    sameD(b, box(100, 20, 300, 100));
  });

  it("neither the width nor the height gets under 2", () => {
    const b = withRect();
    b.drag([300, 175], [101, 175]);
    sameD(b, box(100, 100, 102, 250));
    b.drawing.undo();
    b.drag([100, 175], [300, 175]);
    sameD(b, box(298, 100, 300, 250));
    b.drawing.undo();
    b.drag([300, 250], [100, 100]);
    sameD(b, box(100, 100, 102, 102));
    b.drawing.undo();
    b.drag([100, 100], [299, 249]);
    sameD(b, box(298, 248, 300, 250));
  });

  it("a rectangle that was moved: the handles are where it is, and the transform stays", () => {
    const b = withRect();
    b.drag([200, 175], [260, 215]);
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(360, 290)).toBe(true);
    expect(sideHandleIsAt(b, [260, 140])).toBe(true);
    b.drag([360, 290], [400, 300]);
    sameD(b, box(100, 100, 340, 260));
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(400, 300)).toBe(true);
  });

  it("a rectangle shown at twice its size: the handles are where it is shown, and a handle moves by what the pointer moved", () => {
    const twice: Matrix = [2, 0, 0, 2, 0, 0];
    const b = editBoard(
      [path("M10 10L60 10L60 40L10 40Z", { style: RECT_STYLE, transform: twice })],
      { selected: 0 },
    );
    expect(b.handleAt(120, 80)).toBe(true);
    expect(b.handleAt(20, 20)).toBe(true);
    b.drag([120, 80], [140, 90]);
    sameD(b, "M10 10L70 10L70 45L10 45Z");
    expect(b.matrix()).toEqual(twice);
    expect(b.handleAt(140, 90)).toBe(true);
  });

  it("a rectangle saved with a rotation is resized in its own coordinates, by what the pointer moved on the screen", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = editBoard([
      path(box(100, -300, 200, -200), { style: RECT_STYLE, transform: quarterTurn }),
    ]);
    b.tap([250, 150]);
    expect(b.selected()).toBe(0);
    for (const at of [
      [300, 100],
      [300, 200],
      [200, 200],
      [200, 100],
    ] as const) {
      expect(b.handleAt(at[0], at[1]), `${at}`).toBe(true);
    }
    for (const at of [
      [300, 150],
      [250, 200],
      [200, 150],
      [250, 100],
    ] as const) {
      expect(sideHandleIsAt(b, at), `${at}`).toBe(true);
    }
    b.drag([300, 200], [330, 210]);
    sameD(b, box(100, -330, 210, -200));
    expect(b.matrix()).toEqual(quarterTurn);
    expect(b.handleAt(330, 210)).toBe(true);
  });

  it("a small rectangle, 30 pixels square: the corner handles are there, the side ones are not", () => {
    const b = withRect(box(100, 100, 160, 160), [130, 130]);
    for (const at of [
      [100, 100],
      [160, 100],
      [160, 160],
      [100, 160],
    ] as const) {
      expect(b.handleAt(at[0], at[1]), `${at}`).toBe(true);
      expect(grabsAt(b, at), `${at}`).toBe(true);
    }
    for (const at of [
      [130, 100],
      [160, 130],
      [130, 160],
      [100, 130],
    ] as const) {
      expect(grabsAt(b, at), `${at}`).toBe(false);
    }
  });

  it("a side has its middle handle when it is 44 pixels long or more, and not when it is shorter", () => {
    const wide = withRect(box(100, 100, 300, 160), [200, 130]);
    expect(grabsAt(wide, [200, 100])).toBe(true);
    expect(grabsAt(wide, [200, 160])).toBe(true);
    expect(grabsAt(wide, [100, 130])).toBe(false);
    expect(grabsAt(wide, [300, 130])).toBe(false);

    const exactly44 = withRect(box(100, 100, 188, 300), [140, 200]);
    expect(grabsAt(exactly44, [144, 100])).toBe(true);
    expect(grabsAt(exactly44, [188, 200])).toBe(true);
    const under44 = withRect(box(100, 100, 186, 300), [140, 200]);
    expect(grabsAt(under44, [143, 100])).toBe(false);
    expect(grabsAt(under44, [186, 200])).toBe(true);
    expect(under44.handleAt(100, 100)).toBe(true);
    expect(under44.handleAt(186, 300)).toBe(true);
  });

  it("on a small rectangle a press between two corners grabs the corner, not the side or the shape", () => {
    const b = withRect(box(100, 100, 160, 160), [130, 130]);
    b.drag([126, 101], [106, 81], { who: "touch" });
    sameD(b, box(80, 80, 160, 160));
    expect(b.isMoved()).toBe(false);
    b.drawing.undo();

    b.drag([123, 100], [103, 100]);
    sameD(b, box(80, 100, 160, 160));
    b.drawing.undo();
    b.drag([127, 100], [107, 100]);
    expect(b.matrix()).toEqual([1, 0, 0, 1, -20, 0]);
  });

  it("a side handle is 4 pixels in radius, a corner handle 5", () => {
    const b = withRect();
    b.paint();
    expect(b.anyPixelAround(200 - 7 * b.unitsPerPixel, 100, bluish)).toBe(false);
    expect(b.anyPixelAround(200 - 4 * b.unitsPerPixel, 100, bluish)).toBe(true);
    expect(b.anyPixelAround(300 - 5 * b.unitsPerPixel, 100, bluish)).toBe(true);
  });

  it("a press within 12 pixels of a side handle grabs it, one beyond does not; a finger reaches 22", () => {
    const b = withRect();
    const unit = b.unitsPerPixel;
    b.drag([200, 100 - 11 * unit], [200, 100 - 31 * unit]);
    sameD(b, box(100, 100 - 20 * unit, 300, 250));
    b.drawing.undo();
    b.drawing.select(null);
    b.drag([200, 100 - 13 * unit], [200, 100 - 33 * unit]);
    sameD(b, RECT);
    expect(b.isMoved()).toBe(false);
    expect(b.selected()).toBeNull();

    b.tap([200, 175]);
    b.drag([200, 100 - 21 * unit], [200, 100 - 41 * unit], { who: "touch" });
    sameD(b, box(100, 100 - 20 * unit, 300, 250));
  });

  it("an edited rectangle is written as a rectangle: a new editTool finds its 8 handles where it is now", () => {
    const b = withRect();
    b.drag([300, 250], [340, 290]);
    b.drag([100, 175], [400, 175]);
    sameD(b, box(340, 100, 400, 290));
    const again = editBoard([], { data: b.drawing.toJSON() });
    again.tap([370, 200]);
    for (const at of [
      [340, 100],
      [340, 290],
    ] as const) {
      expect(again.handleAt(at[0], at[1]), `${at}`).toBe(true);
    }
  });
});

describe("editTool: a shape of straight lines", () => {
  it("moving a corner changes the path data only; the style and a closed shape stay", () => {
    const b = editBoard([path(SKEWED, { style: RECT_STYLE })]);
    const style = b.drawing.get(b.pathOf(0))?.style;
    b.tap([200, 100]);
    for (const [x, y] of [
      [100, 100],
      [300, 100],
      [300, 250],
      [120, 250],
    ] as const) {
      expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    }
    expect(b.handleAt(200, 100)).toBe(false);

    b.drag([300, 100], [350, 80]);
    sameD(b, "M100 100l250 -20l-50 170l-180 0z");
    expect(b.drawing.get(b.pathOf(0))?.style).toEqual(style);
    expect(b.chosenHandleAt(350, 80)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);

    b.drawing.undo();
    sameD(b, SKEWED);
  });

  it("an open line keeps its two ends apart from each other", () => {
    const b = editBoard([path("M100 300L400 300L600 100")]);
    b.tap([250, 300]);
    b.drag([600, 100], [620, 140]);
    sameD(b, "M100 300l300 0l220 -160");
  });

  it("relative and shorthand commands are read as corners too", () => {
    const b = editBoard([path("m100 100 h200 v150 h-180 z", { style: RECT_STYLE })]);
    b.tap([200, 100]);
    b.drag([300, 250], [340, 300]);
    sameD(b, "M100 100l200 0l40 200l-220 -50z");
  });

  it("of two corners in range, the one nearer to the press is grabbed", () => {
    const b = editBoard([path("M100 100L110 100L110 300L101 300Z", { style: RECT_STYLE })], {
      unitsPerPixel: 1,
    });
    b.tap([105, 200]);
    b.drag([108, 96], [158, 96]);
    sameD(b, "M100 100l60 0l-50 200l-9 0z");
    b.drawing.undo();
    b.drag([102, 96], [52, 96]);
    sameD(b, "M50 100l60 0l0 200l-9 0z");
  });

  it("the lines lineTool and polylineTool write: move an end, add a corner with a double click, take one away", () => {
    const blue = { ...LINE, strokeStyle: "#1d4ed8", lineWidth: 12 };
    const one = editBoard([path("M100 100L500 100", { style: blue })]);
    one.tap([300, 100]);
    expect(one.selected()).toBe(0);
    one.drag([500, 100], [500, 250]);
    sameD(one, "M100 100l400 150");
    expect(one.drawing.get(one.pathOf(0))?.style).toEqual(blue);
    one.drag([100, 100], [50, 60]);
    sameD(one, "M50 60l450 190");
    expect(one.drawing.paths).toHaveLength(1);
    one.drawing.undo();
    sameD(one, "M100 100l400 150");
    one.drawing.undo();
    sameD(one, "M100 100L500 100");

    const many = editBoard([path("M100 100L400 100L400 400L100 400", { style: blue })]);
    many.tap([250, 100]);
    many.drag([400, 100], [450, 150]);
    sameD(many, "M100 100l350 50l-50 250l-300 0");
    many.pressTwice([425, 275]);
    expect(many.drawing.paths).toHaveLength(1);
    sameD(many, "M100 100l350 50l-25 125l-25 125l-300 0");
    many.pressTwice([450, 150]);
    sameD(many, "M100 100l325 175l-25 125l-300 0");
  });
});

describe("editTool: a shape that is moved or rotated", () => {
  it("after the whole shape is moved, the handles are where the shape is, and a point moves by what the pointer moved", () => {
    const b = editBoard([path(SKEWED, { style: RECT_STYLE })]);
    b.drag([200, 100], [260, 140]);
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(360, 140)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);

    b.drag([366, 146], [376, 166]);
    sameD(b, "M100 100l210 20l-10 130l-180 0z");
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.chosenHandleAt(370, 160)).toBe(true);
  });

  it("a shape saved with a rotation moves its point the way the pointer moved on the screen", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = editBoard([path("M100 -300L200 -300L200 -200", { transform: quarterTurn })]);
    b.tap([300, 150]);
    expect(b.selected()).toBe(0);
    for (const [x, y] of [
      [300, 100],
      [300, 200],
      [200, 200],
    ] as const) {
      expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    }
    b.drag([300, 200], [330, 210]);
    sameD(b, "M100 -300l110 -30l-10 130");
    expect(b.matrix()).toEqual(quarterTurn);
    expect(b.chosenHandleAt(330, 210)).toBe(true);
    expect(b.isMoved()).toBe(true);
    expect(IDENTITY).not.toEqual(b.matrix());
  });
});

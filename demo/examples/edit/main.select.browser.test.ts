import { draw, editTool, zoomGestures } from "path2draw";
import { describe, expect, it } from "vitest";
import {
  type Board,
  bluish,
  editBoard,
  LINE,
  type Matrix,
  path,
  RECT_STYLE,
  reddish,
  sameD,
  stroke,
  type Who,
  wave,
  white,
  type XY,
} from "../../testing/edit-board.ts";

const RECT = "M100 100L300 100L300 250L100 250Z";

describe("editTool: selecting", () => {
  it("a press on nothing clears the selection, and starts no drag", () => {
    const b = editBoard([path(RECT, { style: RECT_STYLE })]);
    b.tap([200, 100]);
    expect(b.selected()).toBe(0);
    expect(b.picked).toEqual([b.drawing.selection.ids[0]]);

    b.down([600, 500]);
    expect(b.drawing.active).toBe(false);
    b.move([620, 520]);
    b.up([620, 520]);
    expect(b.selected()).toBeNull();
    expect(b.picked).toHaveLength(2);
    expect(b.picked[1]).toBeNull();
    expect(b.drawing.canUndo).toBe(false);
    expect(b.handleAt(300, 100)).toBe(false);
  });

  it("a press on another shape selects that one, and only it has handles", () => {
    const b = editBoard([
      path(RECT, { style: RECT_STYLE }),
      path("M400 400L700 400", { style: LINE }),
    ]);
    b.tap([200, 100]);
    expect(b.selected()).toBe(0);
    b.tap([550, 400]);
    expect(b.selected()).toBe(1);
    expect(b.handleAt(400, 400)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);
  });

  it("selecting writes nothing: no undo step and no call of onChange", () => {
    const b = editBoard([path(RECT, { style: RECT_STYLE })]);
    let changes = 0;
    b.drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) changes++;
    });
    b.tap([200, 100]);
    b.tap([600, 500]);
    b.tap([200, 100]);
    expect(b.drawing.canUndo).toBe(false);
    expect(changes).toBe(0);
  });

  it("a cancelled drag writes nothing and clears what it showed: of a point, and of the whole shape", () => {
    const b = editBoard([path(RECT, { style: RECT_STYLE })]);
    b.tap([200, 100]);

    b.down([300, 100]);
    b.move([340, 60]);
    expect(b.drawing.active).toBe(true);
    b.paint();
    expect(b.handleAt(340, 60)).toBe(true);
    b.drawing.cancel();
    b.paint();
    expect(b.handleAt(340, 60)).toBe(false);
    expect(b.drawing.active).toBe(false);

    b.down([200, 150]);
    b.move([260, 210]);
    b.paint();
    expect(white(b.pixelAt(340, 290))).toBe(false);
    b.drawing.cancel();
    b.paint();
    expect(white(b.pixelAt(340, 290))).toBe(true);
    expect(b.drawing.active).toBe(false);
    expect(b.drawing.canUndo).toBe(false);
    sameD(b, RECT);
  });

  it("a press on a handle without a move writes nothing, also for a long stroke", () => {
    const points = wave(200);
    const b = editBoard([stroke(points)]);
    const before = b.d();
    const at: XY = [points[0] as number, points[1] as number];
    b.tap(at);
    b.tap(at);
    expect(b.d()).toBe(before);
    expect(b.drawing.canUndo).toBe(false);
    const rect = editBoard([path(RECT, { style: RECT_STYLE })]);
    rect.tap([200, 100]);
    rect.tap([300, 100]);
    expect(rect.drawing.canUndo).toBe(false);
  });
});

describe("editTool: sizes are in CSS pixels, whatever the size the canvas is shown at", () => {
  for (const shown of [800, 360]) {
    describe(`an 800 wide drawing shown ${shown} pixels wide`, () => {
      const units = 800 / shown;
      const corner = [100, 100] as const;
      const onTheEdge = [250, 230] as const;
      const cssPxFrom = (from: XY, dx: number, dy: number): XY => [
        from[0] + dx * units,
        from[1] + dy * units,
      ];
      const setup = () => {
        const d = `M${corner[0]} ${corner[1]}L460 ${corner[1]}L460 360L${corner[0]} 360Z`;
        const b = editBoard([path(d, { style: RECT_STYLE })], { unitsPerPixel: units });
        b.tap(onTheEdge);
        expect(b.selected()).not.toBeNull();
        return { b, d };
      };
      const grabFrom = (b: Board, away: number, who: Who): void =>
        b.drag(cssPxFrom(corner, -away, 0), cssPxFrom(corner, -away - 20, -20), { who });

      for (const [who, inside, outside] of [
        ["mouse", 11, 13],
        ["pen", 11, 13],
        ["touch", 21, 23],
      ] as const) {
        it(`${who}: a press ${inside} pixels from a handle grabs it, one ${outside} pixels away does not`, () => {
          const near = setup();
          grabFrom(near.b, inside, who);
          expect(near.b.d()).not.toBe(near.d);
          expect(near.b.selected()).not.toBeNull();

          const far = setup();
          grabFrom(far.b, outside, who);
          sameD(far.b, far.d);
          expect(far.b.selected()).toBeNull();
        });
      }

      it("the point moves by what the pointer moved, in drawing units", () => {
        const { b } = setup();
        const from = cssPxFrom(corner, -3, -4);
        b.drag(from, cssPxFrom(from, 18, 9));
        const [, x, y] = /^M([\d.]+) ([\d.]+)L/.exec(b.d()) as string[];
        expect(Number(x)).toBeCloseTo(corner[0] + 18 * units, 2);
        expect(Number(y)).toBeCloseTo(corner[1] + 9 * units, 2);
      });

      it("a handle is drawn 5 pixels in radius", () => {
        const { b } = setup();
        b.paint();
        const leftOfTheCorner = (n: number) => cssPxFrom(corner, -n, 0);
        expect(white(b.pixelAt(...leftOfTheCorner(3)))).toBe(true);
        expect(b.anyPixelAround(...leftOfTheCorner(5), bluish)).toBe(true);
        expect(white(b.pixelAt(...leftOfTheCorner(8)))).toBe(true);
        expect(b.handleAt(...corner)).toBe(true);
      });

      it("a tap with a shaky finger selects without moving: up to 6 pixels nothing moves, past 8 it does", () => {
        const { b } = setup();
        b.tap([600, 500]);
        b.down(onTheEdge, { who: "touch" });
        b.move(cssPxFrom(onTheEdge, 6, 0), { who: "touch" });
        b.move(cssPxFrom(onTheEdge, 3, 5), { who: "touch" });
        b.up(cssPxFrom(onTheEdge, 3, 5), { who: "touch" });
        expect(b.selected()).not.toBeNull();
        expect(b.isMoved()).toBe(false);
        expect(b.drawing.canUndo).toBe(false);

        b.drag(onTheEdge, cssPxFrom(onTheEdge, 9, 0), { who: "touch" });
        expect(b.matrix()[4]).toBeCloseTo(9 * units, 6);
        expect(b.matrix()[5]).toBe(0);
      });

      it("with a mouse the shape moves after 4 pixels", () => {
        const { b } = setup();
        b.drag(onTheEdge, cssPxFrom(onTheEdge, 3, 0));
        expect(b.isMoved()).toBe(false);
        b.drag(onTheEdge, cssPxFrom(onTheEdge, 5, 0));
        expect(b.matrix()[4]).toBeCloseTo(5 * units, 6);
      });

      it("a finger that rests on a handle and shakes does not move the point", () => {
        const { b, d } = setup();
        b.drag(corner, cssPxFrom(corner, 4, 4), { who: "touch" });
        sameD(b, d);
      });
    });
  }
});

describe("editTool: the dashed frame around the selected shape", () => {
  const FRAME_GAP_CSS_PX = 4;
  type Box = { left: number; top: number; right: number; bottom: number; lineWidth: number };
  const frameOf = (b: Board, shape: Box) => {
    const gap = FRAME_GAP_CSS_PX * b.unitsPerPixel + shape.lineWidth / 2;
    return {
      left: shape.left - gap,
      top: shape.top - gap,
      right: shape.right + gap,
      bottom: shape.bottom + gap,
    };
  };
  const RECT_BOX: Box = { left: 100, top: 100, right: 300, bottom: 250, lineWidth: 4 };
  const movedBy = (box: Box, dx: number, dy: number): Box => ({
    ...box,
    left: box.left + dx,
    right: box.right + dx,
    top: box.top + dy,
    bottom: box.bottom + dy,
  });
  const setup = (unitsPerPixel = 2) =>
    editBoard([path(RECT, { style: RECT_STYLE })], { unitsPerPixel });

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
    b.drawing.undo();
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, moved))).toBe(false);
  });

  it("goes when the selected shape is removed", () => {
    const b = setup();
    b.tap([200, 100]);
    expect(b.drawing.remove(b.drawing.selection.ids)).toHaveLength(1);
    expect(b.selected()).toBeNull();
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("shows for a shape selected from your code, and goes when the selection is cleared", () => {
    const b = setup();
    expect(b.drawing.select([b.idOf(0)])).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    b.drawing.select([]);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("is around the other shape after that one is pressed", () => {
    const b = editBoard([
      path(RECT, { style: RECT_STYLE }),
      path("M400 400L700 400", { style: LINE }),
    ]);
    const lineBox = { left: 400, top: 400, right: 700, bottom: 400, lineWidth: 4 };
    b.tap([200, 100]);
    b.tap([550, 400]);
    expect(b.dashedFrameAround(frameOf(b, lineBox))).toBe(true);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("every kind of shape gets one: a pen stroke, straight lines, a curve, a tap", () => {
    const points = wave(200);
    const ys = points.filter((_, i) => i % 2 === 1);
    const b = editBoard([
      stroke(points),
      stroke([120, 520, 120, 520]),
      path("M500 450L700 450L600 560"),
      path("M460 120A60 60 0 0 1 340 120A60 60 0 0 1 460 120", {
        style: { strokeStyle: "#111111", lineWidth: 6 },
      }),
    ]);
    const kinds = [
      {
        press: [points[0] as number, points[1] as number],
        box: { left: 60, top: Math.min(...ys), right: 740, bottom: Math.max(...ys), lineWidth: 4 },
      },
      { press: [600, 450], box: { left: 500, top: 450, right: 700, bottom: 560, lineWidth: 4 } },
      { press: [460, 120], box: { left: 340, top: 60, right: 460, bottom: 180, lineWidth: 6 } },
    ] as const;
    for (const { press, box } of kinds) {
      b.tap(press);
      expect(b.dashedFrameAround(frameOf(b, box)), JSON.stringify(box)).toBe(true);
    }
    b.tap([120, 520]);
    expect(b.selected()).toBe(1);
    const dot = frameOf(b, { left: 120, top: 520, right: 120, bottom: 520, lineWidth: 4 });
    expect(b.shareOfLineInColor([dot.left, dot.top], [dot.right, dot.top])).toBeGreaterThan(0.3);
    expect(b.shareOfLineInColor([dot.left, dot.bottom], [dot.right, dot.bottom])).toBeGreaterThan(
      0.3,
    );
  });

  it("a rotated shape has its frame where the rotation puts it", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = editBoard([path("M100 -300L200 -300L200 -200", { transform: quarterTurn })]);
    b.tap([300, 150]);
    const [left, top, right, bottom] = [200, 100, 300, 200];
    expect(b.dashedFrameAround(frameOf(b, { left, top, right, bottom, lineWidth: 4 }))).toBe(true);
  });

  it("color paints the handles and the frame", () => {
    const b = editBoard([path(RECT, { style: RECT_STYLE })], { tool: { color: "#e11d48" } });
    b.tap([200, 100]);
    expect(b.handleAt(300, 100, reddish)).toBe(true);
    expect(b.handleAt(300, 100, bluish)).toBe(false);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX), reddish)).toBe(true);
  });

  it("a selected shape that gets locked or hidden has no frame and no handles", () => {
    for (const change of [{ locked: true }, { hidden: true }]) {
      const b = setup();
      b.tap([200, 100]);
      expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
      expect(b.handleCounts().nodes).toBe(4);
      b.drawing.update([{ id: b.drawing.selection.ids[0]!, ...change }]);
      expect(b.drawing.selection.ids).toEqual([]);
      expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
      expect(b.handleCounts().nodes).toBe(0);
      expect(b.handleAt(300, 100)).toBe(false);
    }
  });
});

describe("editTool and two fingers", () => {
  const pinch = (
    canvas: HTMLCanvasElement,
    type: string,
    pointerId: number,
    x: number,
    y: number,
  ) => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId,
        isPrimary: pointerId === 1,
        pointerType: "touch",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: rect.left + x / 2,
        clientY: rect.top + y / 2,
      }),
    );
  };
  const setup = (zoom: ReturnType<typeof zoomGestures>) => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;touch-action:none";
    canvas.setPointerCapture = () => {};
    document.body.append(canvas);
    const drawing = draw(canvas, { width: 800, height: 600, tool: editTool(), zoom });
    drawing.update([{ id: "rect", d: RECT, style: RECT_STYLE }]);
    drawing.select(["rect"]);
    return { canvas, drawing };
  };
  const widthOf = (d: ReturnType<typeof draw>) => d.selection.bounds?.width ?? 0;

  it("lets two fingers resize the selected shape", () => {
    const { canvas, drawing } = setup(zoomGestures());
    const width = widthOf(drawing);
    pinch(canvas, "pointerdown", 1, 150, 150);
    pinch(canvas, "pointerdown", 2, 250, 150);
    pinch(canvas, "pointermove", 1, 100, 150);
    pinch(canvas, "pointermove", 2, 300, 150);
    pinch(canvas, "pointerup", 1, 100, 150);
    pinch(canvas, "pointerup", 2, 300, 150);
    expect(widthOf(drawing)).toBeGreaterThan(width * 1.5);
    expect(drawing.view.zoom).toBe(1);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(widthOf(drawing)).toBeCloseTo(width, 3);
    drawing.destroy();
  });

  it("zooms instead when the gestures are made with pinchResizesSelection: false", () => {
    const { canvas, drawing } = setup(zoomGestures({ pinchResizesSelection: false }));
    const width = widthOf(drawing);
    pinch(canvas, "pointerdown", 1, 150, 150);
    pinch(canvas, "pointerdown", 2, 250, 150);
    pinch(canvas, "pointermove", 1, 100, 150);
    pinch(canvas, "pointermove", 2, 300, 150);
    pinch(canvas, "pointerup", 1, 100, 150);
    pinch(canvas, "pointerup", 2, 300, 150);
    expect(widthOf(drawing)).toBeCloseTo(width, 3);
    expect(drawing.view.zoom).toBeGreaterThan(1);
    drawing.destroy();
  });
});
// 時間を測るための一時的な行

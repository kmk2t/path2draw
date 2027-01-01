import { describe, expect, it } from "vitest";
import { editBoard, LINE, path, sameD, type XY } from "../../testing/edit-board.ts";

const POLYGON = "M100 100L300 120L280 260L90 240Z";
const OPEN_LINE = "M100 100L300 100L300 300";
const ON_THE_TOP_SIDE_OF_THE_POLYGON: XY = [200, 110];
const WITHOUT_THE_CORNER = "M100 100l180 160l-190 -20z";
const WITH_A_POINT_ON_THE_TOP_SIDE = "M100 100l100 10l100 10l-20 140l-190 -20z";

describe("editTool: a double click on a handle removes that point", () => {
  it("a polygon of 4 points gets 3, in one undo step; a polygon of 3 keeps them all", () => {
    const b = editBoard([path(POLYGON)]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([300, 120]);
    sameD(b, WITHOUT_THE_CORNER);
    expect(b.steps()).toBe(1);
    expect(b.selected()).toBe(0);
    expect(b.picked.at(-1)).toBe(b.drawing.selection.ids[0] ?? null);

    b.pressTwice([100, 100]);
    b.pressTwice([280, 260]);
    b.pressTwice([90, 240]);
    sameD(b, WITHOUT_THE_CORNER);
    expect(b.steps()).toBe(1);

    b.drawing.undo();
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the first point and the last point of a shape can go too", () => {
    const b = editBoard([path("M100 100L300 120L280 260L190 300L90 240Z")]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([100, 100]);
    sameD(b, "M300 120l-20 140l-90 40l-100 -60z");
    b.pressTwice([90, 240]);
    sameD(b, "M300 120l-20 140l-90 40z");
  });

  it("an open line of 3 points gets 2, and a line of 2 keeps both", () => {
    const b = editBoard([path(OPEN_LINE)]);
    b.tap([200, 100]);
    b.pressTwice([300, 100]);
    sameD(b, "M100 100l200 200");
    b.pressTwice([100, 100]);
    b.pressTwice([300, 300]);
    sameD(b, "M100 100l200 200");
    b.drawing.undo();
    sameD(b, OPEN_LINE);
    expect(b.drawing.canUndo).toBe(false);
  });
});

describe("editTool: a double click on the line adds a point there", () => {
  it("a side of an open line gets a corner at the nearest place on it, and that corner can be dragged", () => {
    const b = editBoard([path(OPEN_LINE)]);
    b.tap([150, 100]);
    b.pressTwice([200, 103]);
    sameD(b, "M100 100l100 0l100 0l0 200");
    expect(b.steps()).toBe(1);
    expect(b.selected()).toBe(0);
    expect(b.picked.at(-1)).toBe(b.drawing.selection.ids[0] ?? null);

    b.drag([200, 100], [200, 160]);
    sameD(b, "M100 100l100 60l100 -60l0 200");
    b.drawing.undo();
    b.drawing.undo();
    sameD(b, OPEN_LINE);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the side that closes a shape gets one too, before the Z", () => {
    const b = editBoard([path("M100 100L300 100L200 300Z")]);
    b.tap([200, 100]);
    b.pressTwice([150, 200]);
    sameD(b, "M100 100l200 0l-100 200l-50 -100z");
    b.pressTwice([250, 200]);
    sameD(b, "M100 100l200 0l-50 100l-50 100l-50 -100z");
  });

  it("a press off the line adds nothing: beside it, and inside a filled shape", () => {
    const b = editBoard([path(OPEN_LINE)]);
    b.tap([200, 100]);
    b.pressTwice([200, 110]);
    sameD(b, OPEN_LINE);

    const filled = editBoard([path(POLYGON, { style: { ...LINE, fillStyle: "#cccccc" } })]);
    filled.tap([200, 180]);
    filled.pressTwice([200, 180]);
    sameD(filled, POLYGON);
    expect(filled.selected()).toBe(0);
    filled.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    sameD(filled, WITH_A_POINT_ON_THE_TOP_SIDE);
  });

  it("a shape that is filled only gets a point on its edge", () => {
    const b = editBoard([path(POLYGON, { style: { fillStyle: "#cccccc" } })]);
    b.tap([200, 180]);
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    sameD(b, WITH_A_POINT_ON_THE_TOP_SIDE);
  });

  it("a shape that was moved gets the point where the press is, in its own coordinates", () => {
    const b = editBoard([path(OPEN_LINE, { transform: [1, 0, 0, 1, 50, 40] })]);
    b.tap([250, 140]);
    b.pressTwice([250, 141]);
    sameD(b, "M100 100l100 0l100 0l0 200");
    expect(b.matrix()).toEqual([1, 0, 0, 1, 50, 40]);
  });
});

describe("editTool: what counts as a double click", () => {
  const corner: XY = [300, 120];
  const selectedPolygon = () => {
    const b = editBoard([path(POLYGON)]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    return b;
  };

  it("one press changes nothing, on a handle or on the line", () => {
    const b = selectedPolygon();
    b.tap(corner);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.tap(corner, { who: "touch" });
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("two presses 350 ms apart are a double click, and 351 ms apart are not", () => {
    const late = selectedPolygon();
    late.pressTwice(corner, { after: 351 });
    sameD(late, POLYGON);

    const inTime = selectedPolygon();
    inTime.pressTwice(corner, { after: 350 });
    sameD(inTime, WITHOUT_THE_CORNER);
  });

  it("two mouse presses 12 pixels apart are a double click, and 13 pixels apart are not", () => {
    const far = selectedPolygon();
    far.pressTwice([300 - 13 * far.unitsPerPixel, 120], { second: corner });
    sameD(far, POLYGON);

    const near = selectedPolygon();
    near.pressTwice([300 - 12 * near.unitsPerPixel, 120], { second: corner });
    sameD(near, WITHOUT_THE_CORNER);
  });

  it("two taps of a finger may be 24 pixels apart, and the first of them moves nothing", () => {
    const far = selectedPolygon();
    const onTheTopSide25PixelsFromTheCorner: XY = [250, 115];
    far.pressTwice(onTheTopSide25PixelsFromTheCorner, { who: "touch", second: corner });
    sameD(far, POLYGON);
    expect(far.selected()).toBe(0);

    const b = selectedPolygon();
    const units = b.unitsPerPixel;
    const firstTap: XY = [300 + 20 * units, 120];
    const shakenBy6Pixels: XY = [firstTap[0] + 6 * units, 120];
    b.down(firstTap, { who: "touch", time: 100 });
    b.move(shakenBy6Pixels, { who: "touch", time: 150 });
    b.up(shakenBy6Pixels, { who: "touch", time: 180 });
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
    const secondTap: XY = [300 - 4 * units, 120];
    b.down(secondTap, { who: "touch", time: 300 });
    b.up(secondTap, { who: "touch", time: 340 });
    sameD(b, WITHOUT_THE_CORNER);
    expect(b.isMoved()).toBe(false);
    b.drawing.undo();
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a double tap of a finger on the line adds a point", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON, { who: "touch" });
    sameD(b, WITH_A_POINT_ON_THE_TOP_SIDE);
  });

  it("three presses in a row are one double click: the point that was added stays", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    sameD(b, WITH_A_POINT_ON_THE_TOP_SIDE);
    b.drawing.undo();
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("four presses in a row are two double clicks: the point that was added goes again", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    sameD(b, "M100 100l200 20l-20 140l-190 -20z");
    expect(b.steps()).toBe(2);
    b.drawing.undo();
    b.drawing.undo();
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the point goes when the second press is released, not before, and a move before the release changes nothing more", () => {
    const b = selectedPolygon();
    const activeAtEachChange: boolean[] = [];
    b.drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) activeAtEachChange.push(b.drawing.active);
    });
    b.tap(corner, { time: 20_000 });
    b.down(corner, { time: 20_100 });
    expect(b.drawing.active).toBe(true);
    b.move([340, 160], { time: 20_150 });
    sameD(b, POLYGON);
    expect(activeAtEachChange).toEqual([]);

    b.up([340, 160], { time: 20_200 });
    sameD(b, WITHOUT_THE_CORNER);
    expect(b.drawing.shapes).toHaveLength(1);
    expect(activeAtEachChange.length).toBeGreaterThan(0);
    expect(activeAtEachChange).not.toContain(true);
    expect(b.steps()).toBe(1);
  });

  it("a second press that is cancelled changes nothing", () => {
    const b = selectedPolygon();
    b.tap(corner, { time: 20_000 });
    b.down(corner, { time: 20_100 });
    b.drawing.cancel();
    sameD(b, POLYGON);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a shape that is removed while the second press is down is left alone", () => {
    const b = selectedPolygon();
    b.tap(corner, { time: 20_000 });
    b.down(corner, { time: 20_100 });
    b.drawing.remove(b.drawing.selection.ids);
    b.up(corner, { time: 20_200 });
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    sameD(b, POLYGON);
  });

  it("a press that moved something is not the first press of a double click", () => {
    const b = selectedPolygon();
    b.down(corner, { time: 100 });
    b.move([304, 120], { time: 150 });
    b.up([304, 120], { time: 200 });
    b.tap([304, 120], { time: 300 });
    sameD(b, "M100 100l204 20l-24 140l-190 -20z");

    const moved = selectedPolygon();
    moved.down(ON_THE_TOP_SIDE_OF_THE_POLYGON, { time: 100 });
    moved.move([210, 110], { time: 150 });
    moved.up([210, 110], { time: 200 });
    moved.tap([210, 110], { time: 300 });
    sameD(moved, POLYGON);
    expect(moved.matrix()).toEqual([1, 0, 0, 1, 10, 0]);
  });

  it("a double click on a shape that is not selected only selects it", () => {
    const b = editBoard([path(POLYGON)]);
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    sameD(b, POLYGON);
    expect(b.selected()).toBe(0);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a first press that selects another shape is not half of a double click on that shape", () => {
    const other = "M300 30L300 92L350 92";
    const b = editBoard([path(POLYGON), path(other)]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([300, 92], { second: [300, 110] });
    expect(b.selected()).toBe(1);
    sameD(b, POLYGON, 0);
    sameD(b, other, 1);
    expect(b.drawing.canUndo).toBe(false);
  });
});

describe("editTool: shapes that get and lose no points", () => {
  it("a rectangle keeps its 4 corners, on a corner and on a side", () => {
    const rect = "M100 100L300 100L300 250L100 250Z";
    const b = editBoard([path(rect)]);
    b.tap([200, 100]);
    b.pressTwice([300, 250]);
    b.pressTwice([150, 100]);
    sameD(b, rect);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a shape with a curve and two parts (two M) stays as it is", () => {
    const curved = "M100 100L300 100Q400 200 300 300L100 300ZM500 100L550 150";
    const b = editBoard([path(curved)]);
    b.tap([200, 100]);
    b.pressTwice([100, 100]);
    b.pressTwice([200, 100]);
    sameD(b, curved);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a shape of two runs of lines stays as it is, and its corners still move", () => {
    const twoRuns = "M100 100L300 100M100 200L300 200L300 300";
    const b = editBoard([path(twoRuns)]);
    b.tap([200, 100]);
    b.pressTwice([300, 200]);
    b.pressTwice([200, 200]);
    sameD(b, twoRuns);
    b.drag([300, 200], [340, 220]);
    sameD(b, "M100 100l200 0M100 200l240 20l-40 80");
  });
});
// 時間を測るための一時的な行

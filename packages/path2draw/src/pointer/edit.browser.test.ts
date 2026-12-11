import { describe, expect, it } from "vitest";
import type { Matrix, Shape } from "../../testing/fake-store.ts";
import fixture from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { handDrawn } from "../../testing/fixtures/hand-drawn.ts";
import { resizesWithTwoFingers, toolParts } from "../../testing/tool.ts";
import {
  type AnyShape,
  bluish,
  reddish,
  type ToolBoard,
  toolBoard,
  type Who,
  white,
  type XY,
} from "../../testing/tool-board.ts";
import { type EditToolOptions, editTool, indicesOfHandlePoints } from "./edit.ts";

const LINE = {
  strokeStyle: "#111111",
  lineWidth: 4,
  lineCap: "round",
  lineJoin: "round",
} as const;
const RECT_STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };

const stroke = (points: number[], more: Partial<Shape> = {}): AnyShape =>
  ({ id: "line", type: "stroke", z: "a1", points, style: LINE, ...more }) as Shape;
const path = (d: string, more: Partial<Shape> = {}): AnyShape =>
  ({ id: "shape", type: "path", z: "a1", d, style: LINE, ...more }) as Shape;

function wave(count: number): number[] {
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    points.push(60 + (680 * i) / (count - 1), 300 + 90 * Math.sin((i / (count - 1)) * 9));
  }
  return points;
}

function board(
  shapes: readonly Shape[] = [],
  options: { unitsPerPixel?: number; tool?: EditToolOptions; selected?: string } = {},
) {
  const picked: unknown[] = [];
  const b = toolBoard(editTool({ onSelect: (p) => picked.push(p), ...options.tool }), {
    shapes,
    ...(options.unitsPerPixel === undefined ? {} : { unitsPerPixel: options.unitsPerPixel }),
    ...(options.selected === undefined ? {} : { selected: options.selected }),
  });
  return Object.assign(b, { picked });
}
type Board = ReturnType<typeof board>;

const dOf = (b: ToolBoard, id?: string): string => (b.shape(id) as { d: string }).d;
const pointsOf = (b: ToolBoard, id?: string): number[] =>
  (b.shape(id) as { points: number[] }).points;
const update = (id: string, props: Record<string, unknown>) => ({ op: "update", id, props });

const RECT = "M100 100L300 100L300 250L100 250Z";
const SKEWED = "M100 100L300 100L300 250L120 250Z";

describe("editTool: a pen stroke with 200 points", () => {
  const points = wave(200);
  const anchors = indicesOfHandlePoints(points, LINE.lineWidth);
  const anchorPoint = (k: number): [number, number] => [
    points[(anchors[k] as number) * 2] as number,
    points[(anchors[k] as number) * 2 + 1] as number,
  ];

  it("a tap selects it and shows 40 handles or fewer, and the saved data does not change", () => {
    const b = board([stroke(points)]);
    b.tap(anchorPoint(5));

    expect(b.selected()).toBe("line");
    expect(b.selections).toEqual(["line"]);
    expect(b.picked).toEqual(["line@0"]);
    expect(anchors.length).toBeLessThanOrEqual(40);
    expect(anchors.length).toBeGreaterThan(5);
    for (let k = 0; k < anchors.length; k++)
      expect(b.handleAt(...anchorPoint(k)), `${k}`).toBe(true);
    expect(b.shape()).toEqual(stroke(points));
    expect(b.store.steps).toEqual([]);
  });

  it("a point of the stroke that is not kept has no handle", () => {
    const b = board([stroke(points)]);
    b.tap(anchorPoint(5));
    const farFromHandles = points
      .map((_, i) => i)
      .filter((i) => i % 2 === 0)
      .map((i) => [points[i] as number, points[i + 1] as number] as const)
      .filter(([x, y]) =>
        anchors.every((_, k) => Math.hypot(x - anchorPoint(k)[0], y - anchorPoint(k)[1]) > 24),
      );
    expect(farFromHandles.length).toBeGreaterThan(0);
    for (const [x, y] of farFromHandles) expect(b.handleAt(x, y)).toBe(false);
  });

  it("moving a handle moves that point and the points up to the handles beside it, in one undo step, and tells onSelect the edited shape", () => {
    const b = board([stroke(points)]);
    const k = Math.floor(anchors.length / 2);
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.drag([x, y], [x + 30, y - 40]);

    const after = b.shape();
    const moved = pointsOf(b);
    expect(after.type).toBe("stroke");
    expect(moved).toHaveLength(points.length);
    expect(moved[(anchors[k] as number) * 2]).toBeCloseTo(x + 30, 6);
    expect(moved[(anchors[k] as number) * 2 + 1]).toBeCloseTo(y - 40, 6);
    expect(moved.slice(0, (anchors[k - 1] as number) * 2 + 2)).toEqual(
      points.slice(0, (anchors[k - 1] as number) * 2 + 2),
    );
    expect(moved.slice((anchors[k + 1] as number) * 2)).toEqual(
      points.slice((anchors[k + 1] as number) * 2),
    );
    expect(after.style).toEqual(LINE);
    expect(b.shapes()).toHaveLength(1);
    expect(b.store.steps).toEqual([[update("line", { points: moved })]]);

    expect(b.selected()).toBe("line");
    expect(b.picked).toEqual(["line@0", "line@1"]);

    b.store.undo();
    expect(pointsOf(b)).toEqual(points);
  });

  it("the handle follows the point while it is dragged, and the line is not written until release", () => {
    const b = board([stroke(points)]);
    const k = Math.floor(anchors.length / 2);
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.down([x, y]);
    b.move([x + 30, y - 40]);
    const shown = b.drafts.at(-1) as unknown as { props: { points: number[] } }[];
    expect(shown).toHaveLength(1);
    expect(shown[0]?.props.points[(anchors[k] as number) * 2]).toBeCloseTo(x + 30, 6);
    b.paint();
    expect(bluish(b.pixelAt(x + 30, y - 40))).toBe(true);
    expect(b.handleAt(...anchorPoint(k + 1))).toBe(true);
    expect(pointsOf(b)).toEqual(points);
    expect(b.active()).toBe(true);
    b.up([x + 30, y - 40]);
    expect(b.active()).toBe(false);
    expect(b.drafts.at(-1)).toEqual([]);
    expect(pointsOf(b)).not.toEqual(points);
  });

  it("the pressures stay as they were", () => {
    const pressures = points.filter((_, i) => i % 2 === 0).map((_, i) => (i % 10) / 10);
    const b = board([stroke(points, { pressures } as Partial<Shape>)]);
    const [x, y] = anchorPoint(3);
    b.tap([x, y]);
    b.drag([x, y], [x + 10, y + 10]);
    const after = b.shape() as { points: number[]; pressures: number[] };
    expect(after.points).toHaveLength(points.length);
    expect(after.pressures).toEqual(pressures);
  });

  it("the handles stay the same points after a move, though the points that keep the shape are others now", () => {
    const b = board([stroke(points)]);
    const k = 4;
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.drag([x, y], [x + 60, y + 50]);
    const once = pointsOf(b);
    expect(indicesOfHandlePoints(once, LINE.lineWidth)).not.toEqual(anchors);

    for (let j = 0; j < anchors.length; j++) {
      const at = (anchors[j] as number) * 2;
      const where: [number, number] = [once[at] as number, once[at + 1] as number];
      if (j === k) expect(b.chosenHandleAt(...where), `${j}`).toBe(true);
      else expect(b.handleAt(...where), `${j}`).toBe(true);
    }

    const [nx, ny] = anchorPoint(k + 2);
    b.drag([nx, ny], [nx - 20, ny + 30]);
    const twice = pointsOf(b);
    expect(twice).toHaveLength(points.length);
    expect(twice[(anchors[k + 2] as number) * 2]).toBeCloseTo(nx - 20, 6);
    expect(twice.slice(0, (anchors[k + 1] as number) * 2 + 2)).toEqual(
      once.slice(0, (anchors[k + 1] as number) * 2 + 2),
    );
    expect(twice.slice((anchors[k + 3] as number) * 2)).toEqual(
      once.slice((anchors[k + 3] as number) * 2),
    );
  });
});

describe("editTool: a short pen stroke", () => {
  it("a stroke whose points all shape it: every point is a handle, and moving one keeps the others", () => {
    const zigzag = Array.from({ length: 12 }, (_, i) => [100 + i * 50, i % 2 ? 200 : 300]).flat();
    const b = board([stroke(zigzag)]);
    b.tap([100, 300]);
    for (let i = 0; i < zigzag.length; i += 2) {
      expect(b.handleAt(zigzag[i] as number, zigzag[i + 1] as number), `${i / 2}`).toBe(true);
    }
    b.drag([300, 300], [306, 360]);
    const expected = [...zigzag];
    expected[8] = 306;
    expected[9] = 360;
    expect(pointsOf(b)).toEqual(expected);
  });

  it("a stroke as the pen made it, a point every few units: the handles are the points that keep its shape", () => {
    const across = Array.from({ length: 21 }, (_, i) => [100 + i * 10, 100]);
    const down = Array.from({ length: 20 }, (_, i) => [300, 110 + i * 10]);
    const points = [...across, ...down].flat();
    const b = board([stroke(points)]);
    b.tap([200, 100]);
    for (const [x, y] of [
      [100, 100],
      [300, 100],
      [300, 300],
    ] as const) {
      expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    }
    expect(b.handleAt(200, 100)).toBe(false);
    expect(b.handleAt(300, 200)).toBe(false);
    expect(pointsOf(b)).toEqual(points);

    const movedBy = (dx: number, dy: number, share: (i: number) => number) =>
      points.map((n, i) => n + (i % 2 ? dy : dx) * share(i >> 1));
    b.drag([300, 100], [340, 60]);
    const once = movedBy(40, -40, (i) => (i <= 20 ? i / 20 : (40 - i) / 20));
    pointsOf(b).forEach((n, i) => {
      expect(n, `${i}`).toBeCloseTo(once[i] as number, 6);
    });
    b.drag([300, 300], [300, 340]);
    const twice = once.map((n, i) => n + (i % 2 && i > 40 ? (40 * ((i >> 1) - 20)) / 20 : 0));
    pointsOf(b).forEach((n, i) => {
      expect(n, `${i}`).toBeCloseTo(twice[i] as number, 6);
    });

    expect(b.store.steps).toHaveLength(2);
    b.store.undo();
    b.store.undo();
    expect(pointsOf(b)).toEqual(points);
  });

  it("a tap (two points at one place) has no handle, and a drag moves it whole", () => {
    const b = board([stroke([200, 200, 200, 200], { pressures: [0.5, 0.5] } as Partial<Shape>)]);
    b.tap([200, 200]);
    expect(b.handleAt(200, 200)).toBe(false);
    b.drag([200, 200], [260, 240]);
    expect(pointsOf(b)).toEqual([200, 200, 200, 200]);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.store.steps).toEqual([[update("line", { transform: [1, 0, 0, 1, 60, 40] })]]);
    b.store.undo();
    expect(b.shape().transform).toBeUndefined();
  });

  it("a point that was saved twice at the start of a stroke moves as one", () => {
    const b = board([stroke([100, 100, 100, 100, 200, 100, 300, 200])]);
    b.tap([200, 100]);
    b.drag([100, 100], [100, 160]);
    expect(pointsOf(b)).toEqual([100, 160, 100, 160, 200, 100, 300, 200]);
  });
});

describe("editTool: a shape of straight lines", () => {
  it("moving a corner changes d only; the style, the order and the id stay, and a closed shape stays closed", () => {
    const before = path(SKEWED, { style: RECT_STYLE });
    const b = board([before]);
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
    const after = b.shape();
    expect(dOf(b)).toBe("M100 100l250 -20l-50 170l-180 0z");
    expect({ ...after, d: before.d }).toEqual(before);
    expect(b.chosenHandleAt(350, 80)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);

    b.store.undo();
    expect(b.shape()).toEqual(before);
  });

  it("an open line keeps its two ends apart from each other", () => {
    const b = board([path("M100 300L400 300L600 100")]);
    b.tap([250, 300]);
    b.drag([600, 100], [620, 140]);
    expect(dOf(b)).toBe("M100 300l300 0l220 -160");
  });

  it("relative and shorthand commands are read as corners too", () => {
    const b = board([path("m100 100 h200 v150 h-180 z", { style: RECT_STYLE })]);
    b.tap([200, 100]);
    b.drag([300, 250], [340, 300]);
    expect(dOf(b)).toBe("M100 100l200 0l40 200l-220 -50z");
  });

  it("of two corners in range, the one nearer to the press is grabbed", () => {
    const b = board([path("M100 100L110 100L110 300L101 300Z", { style: RECT_STYLE })], {
      unitsPerPixel: 1,
    });
    b.tap([105, 200]);
    b.drag([108, 96], [158, 96]);
    expect(dOf(b)).toBe("M100 100l60 0l-50 200l-9 0z");
    b.store.undo();
    b.drag([102, 96], [52, 96]);
    expect(dOf(b)).toBe("M50 100l60 0l0 200l-9 0z");
  });
});

describe("editTool: a rectangle has 8 handles", () => {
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
    const b = board(
      [path(d, { style: RECT_STYLE })],
      unitsPerPixel === undefined ? {} : { unitsPerPixel },
    );
    b.tap(inside);
    return b;
  };
  const grabsAt = (b: Board, [x, y]: XY): boolean => {
    const before = b.shape();
    b.drag([x, y], [x + 10, y + 10]);
    const after = b.shape();
    if (b.store.steps.length > 0) b.store.undo();
    return after.d !== before.d && after.transform === undefined;
  };
  const handleIsAt = (b: Board, [x, y]: XY) => b.handleAt(x, y);
  const sideHandleIsAt = (b: Board, [x, y]: XY) => b.handleAt(x, y, bluish, 4);

  it("a rectangle added with add has a handle on each corner and in the middle of each side", () => {
    const b = withRect();
    for (const at of CORNERS) expect(handleIsAt(b, at), `${at}`).toBe(true);
    for (const at of SIDES) expect(sideHandleIsAt(b, at), `${at}`).toBe(true);
  });

  // The path data shapeTool writes for a drag from one corner to the other
  for (const [name, d] of [
    ["down and right", "M100 100L300 100L300 250L100 250Z"],
    ["down and left", "M300 100L100 100L100 250L300 250Z"],
    ["up and right", "M100 250L300 250L300 100L100 100Z"],
    ["up and left", "M300 250L100 250L100 100L300 100Z"],
  ] as const) {
    it(`a rectangle drawn with shapeTool ${name} has the 8 handles too`, () => {
      const b = withRect(d, [200, 100]);
      expect(b.selected()).not.toBeNull();
      for (const at of CORNERS) expect(handleIsAt(b, at), `${at}`).toBe(true);
      for (const at of SIDES) expect(sideHandleIsAt(b, at), `${at}`).toBe(true);
    });
  }

  it("the same rectangle with its corners listed from another corner, or the other way round, has them too", () => {
    for (const d of [
      "M300 250L100 250L100 100L300 100Z",
      "M300 100L300 250L100 250L100 100Z",
      "M100 100L100 250L300 250L300 100Z",
    ]) {
      const b = withRect(d);
      for (const at of CORNERS) expect(handleIsAt(b, at), `${d} ${at}`).toBe(true);
      for (const at of SIDES) expect(sideHandleIsAt(b, at), `${d} ${at}`).toBe(true);
    }
  });

  it("a slanted four-sided shape, an open one and a shape of five points are polylines: a handle on each point only", () => {
    for (const [d, middleOfFirstSide] of [
      ["M100 100L300 100L300 250L120 250Z", [200, 100]],
      ["M100 100L300 120L300 250L100 250Z", [200, 110]],
      ["M100 100L300 100L300 250L100 250", [200, 100]],
      ["M100 100L300 100L300 250L100 250L100 100Z", [200, 100]],
    ] as const) {
      const b = withRect(d);
      expect(grabsAt(b, middleOfFirstSide), d).toBe(false);
      expect(grabsAt(b, [300, 250]), d).toBe(true);
    }
    const b = withRect("M100 100L300 100L300 250L120 250Z");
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
    const before = b.shape();
    b.drag([300, 250], [340, 290]);
    const after = b.shape();
    expect(dOf(b)).toBe(box(100, 100, 340, 290));
    expect({ ...after, d: before.d }).toEqual(before);
    expect(b.handleAt(340, 290)).toBe(true);
    b.drag([100, 100], [90, 80]);
    expect(dOf(b)).toBe(box(90, 80, 340, 290));
    b.drag([300, 200], [300, 200]);
  });

  it("the middle of a side moves that side only: the width and the other sides stay", () => {
    const b = withRect();
    b.drag([200, 100], [230, 60]);
    expect(dOf(b)).toBe(box(100, 60, 300, 250));
    b.store.undo();
    b.drag([300, 175], [340, 190]);
    expect(dOf(b)).toBe(box(100, 100, 340, 250));
    b.store.undo();
    b.drag([100, 175], [70, 160]);
    expect(dOf(b)).toBe(box(70, 100, 300, 250));
    b.store.undo();
    b.drag([200, 250], [210, 280]);
    expect(dOf(b)).toBe(box(100, 100, 300, 280));
  });

  it("the shape moves by what the pointer moved, not to where it was pressed", () => {
    const b = withRect();
    b.drag([303, 247], [323, 267]);
    expect(dOf(b)).toBe(box(100, 100, 320, 270));
  });

  it("a drag is one undo step, and an undo brings the shape back", () => {
    const b = withRect();
    const before = b.shape();
    b.drag([300, 250], [340, 290]);
    expect(b.store.steps).toEqual([[update("shape", { d: box(100, 100, 340, 290) })]]);
    b.store.undo();
    expect(b.shape()).toEqual(before);
  });

  it("the style, the order and the id stay", () => {
    const other = path("M500 100L700 100L700 250L500 250Z", {
      id: "other",
      z: "a2",
      style: RECT_STYLE,
    });
    const b = board([path(RECT, { style: RECT_STYLE }), other]);
    const before = b.store.getScene().shapes;
    b.tap([200, 175]);
    b.drag([100, 250], [60, 300]);
    const after = b.store.getScene().shapes;
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const [id, shape] of Object.entries(after)) {
      expect({ ...shape, d: "" }).toEqual({ ...before[id], d: "" });
    }
    expect(b.shape("other")).toEqual(other);
  });

  it("dragged past the other side, the rectangle turns over and grows the other way", () => {
    const b = withRect();
    b.drag([100, 175], [350, 175]);
    expect(dOf(b)).toBe(box(300, 100, 350, 250));
    b.store.undo();
    b.drag([100, 100], [320, 270]);
    expect(dOf(b)).toBe(box(300, 250, 320, 270));
    b.store.undo();
    b.drag([200, 250], [200, 20]);
    expect(dOf(b)).toBe(box(100, 20, 300, 100));
  });

  it("neither the width nor the height gets under 2", () => {
    const b = withRect();
    b.drag([300, 175], [101, 175]);
    expect(dOf(b)).toBe(box(100, 100, 102, 250));
    b.store.undo();
    b.drag([100, 175], [300, 175]);
    expect(dOf(b)).toBe(box(298, 100, 300, 250));
    b.store.undo();
    b.drag([300, 250], [100, 100]);
    expect(dOf(b)).toBe(box(100, 100, 102, 102));
    b.store.undo();
    b.drag([100, 100], [299, 249]);
    expect(dOf(b)).toBe(box(298, 248, 300, 250));
  });

  it("a rectangle that was moved: the handles are where it is, and the transform stays", () => {
    const b = withRect();
    b.drag([200, 175], [260, 215]);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(360, 290)).toBe(true);
    expect(sideHandleIsAt(b, [260, 140])).toBe(true);
    b.drag([360, 290], [400, 300]);
    expect(dOf(b)).toBe(box(100, 100, 340, 260));
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(400, 300)).toBe(true);
  });

  it("a rectangle shown at twice its size: the handles are where it is shown, at their size on screen, and a handle moves by what the pointer moved", () => {
    const twice: Matrix = [2, 0, 0, 2, 0, 0];
    const b = board(
      [path("M10 10L60 10L60 40L10 40Z", { id: "big", style: RECT_STYLE, transform: twice })],
      { selected: "big" },
    );
    expect(b.handleAt(120, 80)).toBe(true);
    expect(b.handleAt(20, 20)).toBe(true);
    b.drag([120, 80], [140, 90]);
    expect(dOf(b)).toBe("M10 10L70 10L70 45L10 45Z");
    expect(b.shape().transform).toEqual(twice);
    expect(b.handleAt(140, 90)).toBe(true);
  });

  it("a rectangle saved with a rotation is resized in its own coordinates, by what the pointer moved on the screen", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = board([
      path(box(100, -300, 200, -200), { id: "turned", style: RECT_STYLE, transform: quarterTurn }),
    ]);
    b.tap([250, 150]);
    expect(b.selected()).toBe("turned");
    for (const at of [
      [300, 100],
      [300, 200],
      [200, 200],
      [200, 100],
    ] as const) {
      expect(handleIsAt(b, at), `${at}`).toBe(true);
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
    expect(dOf(b)).toBe(box(100, -330, 210, -200));
    expect(b.shape().transform).toEqual(quarterTurn);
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
      expect(handleIsAt(b, at), `${at}`).toBe(true);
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
    expect(dOf(b)).toBe(box(80, 80, 160, 160));
    expect(b.shape().transform).toBeUndefined();
    b.store.undo();

    b.drag([123, 100], [103, 100]);
    expect(dOf(b)).toBe(box(80, 100, 160, 160));
    b.store.undo();
    b.drag([127, 100], [107, 100]);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, -20, 0]);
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
    expect(dOf(b)).toBe(box(100, 100 - 20 * unit, 300, 250));
    b.store.undo();
    b.select(null);
    b.drag([200, 100 - 13 * unit], [200, 100 - 33 * unit]);
    expect(dOf(b)).toBe(RECT);
    expect(b.shape().transform).toBeUndefined();
    expect(b.selected()).toBeNull();

    b.tap([200, 175]);
    b.drag([200, 100 - 21 * unit], [200, 100 - 41 * unit], { who: "touch" });
    expect(dOf(b)).toBe(box(100, 100 - 20 * unit, 300, 250));
  });

  it("an edited rectangle is written as a rectangle: a new editTool finds its 8 handles where it is now", () => {
    const b = withRect();
    b.drag([300, 250], [340, 290]);
    b.drag([100, 175], [400, 175]);
    expect(dOf(b)).toBe(box(340, 100, 400, 290));
    const again = board([b.shape()]);
    again.tap([370, 200]);
    for (const at of [
      [340, 100],
      [340, 290],
    ] as const) {
      expect(handleIsAt(again, at), `${at}`).toBe(true);
    }
  });
});

describe("editTool: a shape that is moved or rotated", () => {
  it("after the whole shape is moved, the handles are where the shape is, and a point moves by what the pointer moved", () => {
    const b = board([path(SKEWED, { style: RECT_STYLE })]);
    b.drag([200, 100], [260, 140]);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.handleAt(360, 140)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);

    const pressedBesideTheHandle = [366, 146] as const;
    b.drag(pressedBesideTheHandle, [
      pressedBesideTheHandle[0] + 10,
      pressedBesideTheHandle[1] + 20,
    ]);
    expect(dOf(b)).toBe("M100 100l210 20l-10 130l-180 0z");
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.chosenHandleAt(370, 160)).toBe(true);
  });

  it("a shape saved with a rotation moves its point the way the pointer moved on the screen", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    // The corners (100, -300), (200, -300) and (200, -200) turned a quarter
    const shownAt = [
      [300, 100],
      [300, 200],
      [200, 200],
    ] as const;
    const b = board([path("M100 -300L200 -300L200 -200", { id: "bent", transform: quarterTurn })]);
    b.tap([300, 150]);
    expect(b.selected()).toBe("bent");
    for (const [x, y] of shownAt) expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    b.drag([300, 200], [330, 210]);
    expect(dOf(b)).toBe("M100 -300l110 -30l-10 130");
    expect(b.shape().transform).toEqual(quarterTurn);
    expect(b.chosenHandleAt(330, 210)).toBe(true);
  });

  it("a rotated pen stroke: the point under the pointer follows it", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = board([stroke([100, -300, 200, -300, 200, -200], { transform: quarterTurn })]);
    b.tap([300, 150]);
    b.drag([300, 200], [330, 210]);
    expect(pointsOf(b)).toEqual([100, -300, 210, -330, 200, -200]);
    expect(b.shape().transform).toEqual(quarterTurn);
  });
});

describe("editTool: a shape with a curve", () => {
  // What drawing.add writes for path.arc(400, 300, 80, 0, Math.PI * 2)
  const CIRCLE = "M480 300A80 80 0 0 1 320 300A80 80 0 0 1 480 300";
  const circle = path(CIRCLE, { style: { strokeStyle: "#111111", lineWidth: 6 } });

  it("has no handles; it gets a dashed frame, and a drag moves all of it", () => {
    const b = board([circle]);
    b.tap([480, 300]);
    expect(b.selected()).toBe("shape");
    expect(b.handleAt(480, 300)).toBe(false);

    const circleTop = 300 - 80;
    const halfLineWidth = 6 / 2;
    const frameGap = 4 * b.unitsPerPixel;
    const frameTop = circleTop - halfLineWidth - frameGap;
    b.paint();
    const along = Array.from({ length: 90 }, (_, i) =>
      b.anyPixelAround(312 + i * 2, frameTop, bluish, 0),
    );
    const dashes = along.filter(Boolean).length;
    expect(dashes).toBeGreaterThan(20);
    expect(dashes).toBeLessThan(70);

    b.drag([480, 300], [520, 320]);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 40, 20]);
    expect(dOf(b)).toBe(CIRCLE);
    expect(b.selected()).toBe("shape");
    b.store.undo();
    expect(b.shape().transform).toBeUndefined();
  });

  it("the color option paints the handles and the frame", () => {
    const b = board([path(RECT, { style: RECT_STYLE })], { tool: { color: "#e11d48" } });
    b.tap([200, 100]);
    expect(b.handleAt(300, 100, reddish)).toBe(true);
    expect(b.handleAt(300, 100, bluish)).toBe(false);
  });
});

describe("editTool: selecting", () => {
  it("a press on nothing clears the selection, and starts no drag", () => {
    const b = board([path(RECT, { style: RECT_STYLE })]);
    b.tap([200, 100]);
    expect(b.selected()).toBe("shape");
    expect(b.selections).toEqual(["shape"]);

    expect(b.down([600, 500])).toBeNull();
    expect(b.active()).toBe(false);
    b.move([620, 520]);
    b.up([620, 520]);
    expect(b.selected()).toBeNull();
    expect(b.selections).toEqual(["shape", null]);
    expect(b.picked).toEqual(["shape@0", null]);
    expect(b.store.steps).toEqual([]);
    expect(b.handleAt(300, 100)).toBe(false);
  });

  it("a press on another shape selects that one, and only it has handles", () => {
    const b = board([
      path(RECT, { id: "rect", style: RECT_STYLE }),
      path("M400 400L700 400", { id: "line", z: "a2" }),
    ]);
    b.tap([200, 100]);
    expect(b.selected()).toBe("rect");
    b.tap([550, 400]);
    expect(b.selected()).toBe("line");
    expect(b.handleAt(400, 400)).toBe(true);
    expect(b.handleAt(300, 100)).toBe(false);
    expect(b.selections).toEqual(["rect", "line"]);
  });

  it("selecting writes nothing: no undo step and no change", () => {
    const b = board([path(RECT, { style: RECT_STYLE })]);
    const before = b.store.getScene();
    b.tap([200, 100]);
    b.tap([600, 500]);
    expect(b.store.steps).toEqual([]);
    expect(b.store.getScene()).toBe(before);
  });

  it("a cancelled drag writes nothing and clears the draft: of a point, and of the whole shape", () => {
    const b = board([path(RECT, { style: RECT_STYLE })]);
    const before = b.store.getScene();
    b.tap([200, 100]);

    b.down([300, 100]);
    b.move([340, 60]);
    expect(b.drafts.at(-1)).toHaveLength(1);
    b.cancel();
    expect(b.drafts.at(-1)).toEqual([]);
    expect(b.store.getScene()).toBe(before);

    b.down([200, 100]);
    b.move([260, 160]);
    expect(b.drafts.at(-1)).toHaveLength(1);
    b.cancel();
    expect(b.drafts.at(-1)).toEqual([]);
    expect(b.store.getScene()).toBe(before);
    expect(b.active()).toBe(false);
    expect(b.store.steps).toEqual([]);
  });

  it("a press on a handle without a move writes nothing, also for a long stroke", () => {
    const points = wave(200);
    const b = board([stroke(points)]);
    const at: XY = [points[0] as number, points[1] as number];
    b.tap(at);
    b.tap(at);
    expect(pointsOf(b)).toEqual(points);
    expect(b.store.steps).toEqual([]);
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
        const b = board([path(d, { style: RECT_STYLE })], { unitsPerPixel: units });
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
          expect(dOf(near.b)).not.toBe(near.d);
          expect(near.b.selected()).not.toBeNull();

          const far = setup();
          grabFrom(far.b, outside, who);
          expect(dOf(far.b)).toBe(far.d);
          expect(far.b.selected()).toBeNull();
        });
      }

      it("the point moves by what the pointer moved, in drawing units", () => {
        const { b } = setup();
        const from = cssPxFrom(corner, -3, -4);
        b.drag(from, cssPxFrom(from, 18, 9));
        const [, x, y] = /^M([\d.]+) ([\d.]+)L/.exec(dOf(b)) as string[];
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
        expect(b.shape().transform).toBeUndefined();
        expect(b.store.steps).toEqual([]);

        b.drag(onTheEdge, cssPxFrom(onTheEdge, 9, 0), { who: "touch" });
        const moved = b.shape().transform as number[];
        expect(moved[4]).toBeCloseTo(9 * units, 6);
        expect(moved[5]).toBe(0);
      });

      it("with a mouse the shape moves after 4 pixels", () => {
        const { b } = setup();
        b.drag(onTheEdge, cssPxFrom(onTheEdge, 3, 0));
        expect(b.shape().transform).toBeUndefined();
        b.drag(onTheEdge, cssPxFrom(onTheEdge, 5, 0));
        expect((b.shape().transform as number[])[4]).toBeCloseTo(5 * units, 6);
      });

      it("a finger that rests on a handle and shakes does not move the point", () => {
        const { b, d } = setup();
        b.drag(corner, cssPxFrom(corner, 4, 4), { who: "touch" });
        expect(dOf(b)).toBe(d);
      });
    });
  }
});

describe("editTool: the dashed frame around the selected shape", () => {
  const FRAME_GAP_CSS_PX = 4;
  const frameOf = (
    b: Board,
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
  const setup = (unitsPerPixel = 2) =>
    board([path(RECT, { style: RECT_STYLE })], { unitsPerPixel });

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
    const shape = b.shape();
    b.store.apply({ op: "delete", id: "shape" });
    expect(b.selected()).toBe("shape");
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
    b.store.apply({ op: "put", shape });
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
  });

  it("shows for a shape selected from outside the tool, and goes when the selection is cleared", () => {
    const b = setup();
    b.select("shape");
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(true);
    b.select(null);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX))).toBe(false);
  });

  it("is around the other shape after that one is pressed", () => {
    const b = board([
      path(RECT, { style: RECT_STYLE }),
      path("M400 400L700 400", { id: "line", z: "a2" }),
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
    const b = board([
      stroke(points),
      stroke([120, 520, 120, 520], { id: "tap", z: "a2" }),
      path("M500 450L700 450L600 560", { id: "lines", z: "a3" }),
      // What drawing.add writes for path.arc(400, 120, 60, 0, Math.PI * 2)
      path("M460 120A60 60 0 0 1 340 120A60 60 0 0 1 460 120", {
        id: "circle",
        z: "a4",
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
    expect(b.selected()).toBe("tap");
    const aroundTheDot = frameOf(b, { left: 120, top: 520, right: 120, bottom: 520, lineWidth: 4 });
    const { left, top, right, bottom } = aroundTheDot;
    expect(b.shareOfLineInColor([left, top], [right, top])).toBeGreaterThan(0.3);
    expect(b.shareOfLineInColor([left, bottom], [right, bottom])).toBeGreaterThan(0.3);
  });

  it("a rotated shape has its frame where the rotation puts it", () => {
    const quarterTurn: Matrix = [0, 1, -1, 0, 0, 0];
    const b = board([path("M100 -300L200 -300L200 -200", { id: "bent", transform: quarterTurn })]);
    b.tap([300, 150]);
    // (100, -200) and (200, -300) turned a quarter
    const [left, top, right, bottom] = [200, 100, 300, 200];
    expect(b.dashedFrameAround(frameOf(b, { left, top, right, bottom, lineWidth: 4 }))).toBe(true);
  });

  it("color paints the frame too", () => {
    const b = board([path(RECT, { style: RECT_STYLE })], { tool: { color: "#e11d48" } });
    b.tap([200, 100]);
    expect(b.dashedFrameAround(frameOf(b, RECT_BOX), reddish)).toBe(true);
  });
});

describe("editTool: shapes saved by an earlier version", () => {
  const shapes = Object.values(fixture.shapes) as Shape[];

  it("a pen stroke with its first point saved twice, and a moved triangle saved with 3 decimals, can be edited", () => {
    const b = board(shapes);
    const penStroke = "ydUEu7Of9gZuc5hqZsoQU";
    const movedTriangle = "lXXLoX8INwKvBEyYtuc1F";
    expect(pointsOf(b, penStroke)).toEqual([100, 100, 100, 100, 140, 130, 200, 120, 260, 160]);

    b.tap([200, 120]);
    b.drag([140, 130], [160, 150]);
    const strokeAfter = b.shape(penStroke) as { points: number[]; pressures: number[] };
    expect(strokeAfter.points).toEqual([100, 100, 100, 100, 160, 150, 200, 120, 260, 160]);
    expect(strokeAfter.pressures).toHaveLength(5);

    expect(b.shape(movedTriangle).transform).toEqual([1, 0, 0, 1, 60, 70]);
    b.tap([560, 370]);
    b.drag([510, 370], [490, 380]);
    expect(dOf(b, movedTriangle)).toBe("M430 310l120 -10l-50 80z");
    expect(b.shape(movedTriangle).transform).toEqual([1, 0, 0, 1, 60, 70]);
    expect(b.shapes()).toHaveLength(shapes.length);
  });
});

const POLYGON = "M100 100L300 120L280 260L90 240Z";
const OPEN_LINE = "M100 100L300 100L300 300";
const ON_THE_TOP_SIDE_OF_THE_POLYGON: XY = [200, 110];

describe("editTool: a double click on a handle removes that point", () => {
  it("a polygon of 4 points gets 3, in one undo step; a polygon of 3 keeps them all", () => {
    const b = board([path(POLYGON)]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([300, 120]);
    expect(dOf(b)).toBe("M100 100l180 160l-190 -20z");
    expect(b.store.steps).toEqual([[update("shape", { d: dOf(b) })]]);
    expect(b.selected()).toBe("shape");
    expect(b.picked.at(-1)).toBe("shape@1");

    b.pressTwice([100, 100]);
    b.pressTwice([280, 260]);
    b.pressTwice([90, 240]);
    expect(dOf(b)).toBe("M100 100l180 160l-190 -20z");
    expect(b.store.steps).toHaveLength(1);

    b.store.undo();
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("the first point and the last point of a shape can go too", () => {
    const b = board([path("M100 100L300 120L280 260L190 300L90 240Z")]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([100, 100]);
    expect(dOf(b)).toBe("M300 120l-20 140l-90 40l-100 -60z");
    b.pressTwice([90, 240]);
    expect(dOf(b)).toBe("M300 120l-20 140l-90 40z");
  });

  it("an open line of 3 points gets 2, and a line of 2 keeps both", () => {
    const b = board([path(OPEN_LINE)]);
    b.tap([200, 100]);
    b.pressTwice([300, 100]);
    expect(dOf(b)).toBe("M100 100l200 200");
    b.pressTwice([100, 100]);
    b.pressTwice([300, 300]);
    expect(dOf(b)).toBe("M100 100l200 200");
    b.store.undo();
    expect(dOf(b)).toBe(OPEN_LINE);
    expect(b.store.steps).toEqual([]);
  });

  it("a pen stroke of 200 points loses the points between the handles beside it, and their pressures", () => {
    const points = wave(200);
    const pressures = points.filter((_, i) => i % 2 === 0).map((_, i) => (i % 10) / 10);
    const kept = indicesOfHandlePoints(points, LINE.lineWidth);
    const b = board([stroke(points, { pressures } as Partial<Shape>)]);
    const at = (k: number): XY => [
      points[(kept[k] as number) * 2] as number,
      points[(kept[k] as number) * 2 + 1] as number,
    ];
    b.tap(at(3));
    b.pressTwice(at(6));

    const from = (kept[5] as number) + 1;
    const gone = (kept[7] as number) - from;
    const after = b.shape() as { points: number[]; pressures: number[] };
    expect(after.points).toEqual(points.toSpliced(from * 2, gone * 2));
    expect(after.pressures).toEqual(pressures.toSpliced(from, gone));
    expect(b.picked.at(-1)).toBe("line@1");
    b.store.undo();
    expect(pointsOf(b)).toEqual(points);
    expect((b.shape() as { pressures: number[] }).pressures).toEqual(pressures);
    expect(b.store.steps).toEqual([]);
  });

  it("a pen stroke of 3 points gets 2 and keeps those; a tap keeps its two points at one place", () => {
    const b = board([stroke([100, 100, 300, 200, 500, 100])]);
    b.tap([100, 100]);
    b.pressTwice([300, 200]);
    expect(pointsOf(b)).toEqual([100, 100, 500, 100]);
    b.pressTwice([500, 100]);
    expect(pointsOf(b)).toEqual([100, 100, 500, 100]);

    const dot = board([stroke([200, 200, 200, 200])]);
    dot.tap([200, 200]);
    dot.pressTwice([200, 200]);
    expect(pointsOf(dot)).toEqual([200, 200, 200, 200]);
    expect(dot.store.steps).toEqual([]);
  });

  it("two points saved at one place are one handle and go together", () => {
    const b = board([stroke([100, 100, 100, 100, 300, 200, 500, 100, 600, 300])]);
    b.tap([300, 200]);
    b.pressTwice([100, 100]);
    expect(pointsOf(b)).toEqual([300, 200, 500, 100, 600, 300]);
  });
});

describe("editTool: a double click on the line adds a point there", () => {
  it("a side of an open line gets a corner at the nearest place on it, and that corner can be dragged", () => {
    const b = board([path(OPEN_LINE)]);
    b.tap([150, 100]);
    b.pressTwice([200, 103]);
    expect(dOf(b)).toBe("M100 100l100 0l100 0l0 200");
    expect(b.store.steps).toHaveLength(1);
    expect(b.selected()).toBe("shape");
    expect(b.picked.at(-1)).toBe("shape@1");

    b.drag([200, 100], [200, 160]);
    expect(dOf(b)).toBe("M100 100l100 60l100 -60l0 200");
    b.store.undo();
    b.store.undo();
    expect(dOf(b)).toBe(OPEN_LINE);
    expect(b.store.steps).toEqual([]);
  });

  it("the side that closes a shape gets one too, before the Z", () => {
    const b = board([path("M100 100L300 100L200 300Z")]);
    b.tap([200, 100]);
    b.pressTwice([150, 200]);
    expect(dOf(b)).toBe("M100 100l200 0l-100 200l-50 -100z");
    b.pressTwice([250, 200]);
    expect(dOf(b)).toBe("M100 100l200 0l-50 100l-50 100l-50 -100z");
  });

  it("a press off the line adds nothing: beside it, and inside a filled shape", () => {
    const b = board([path(OPEN_LINE)]);
    b.tap([200, 100]);
    b.pressTwice([200, 110]);
    expect(dOf(b)).toBe(OPEN_LINE);

    const filled = board([path(POLYGON, { style: { ...LINE, fillStyle: "#cccccc" } })]);
    filled.tap([200, 180]);
    filled.pressTwice([200, 180]);
    expect(dOf(filled)).toBe(POLYGON);
    expect(filled.selected()).toBe("shape");
    filled.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    expect(dOf(filled)).toBe("M100 100l100 10l100 10l-20 140l-190 -20z");
  });

  it("a shape that is filled only gets a point on its edge", () => {
    const b = board([path(POLYGON, { style: { fillStyle: "#cccccc" } })]);
    b.tap([200, 180]);
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    expect(dOf(b)).toBe("M100 100l100 10l100 10l-20 140l-190 -20z");
  });

  it("a shape that was moved gets the point where the press is, in its own coordinates", () => {
    const b = board([path(OPEN_LINE, { transform: [1, 0, 0, 1, 50, 40] })]);
    b.tap([250, 140]);
    b.pressTwice([250, 141]);
    expect(dOf(b)).toBe("M100 100l100 0l100 0l0 200");
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 50, 40]);
  });

  it("the new point of a pen stroke is on its line and has the pressure of the point before it", () => {
    const b = board([
      stroke([100, 100, 300, 110, 500, 100], { pressures: [0.2, 0.4, 0.8] } as Partial<Shape>),
    ]);
    b.tap([100, 100]);
    b.pressTwice([400, 106]);
    const after = pointsOf(b);
    expect(after).toHaveLength(8);
    expect(after.toSpliced(4, 2)).toEqual([100, 100, 300, 110, 500, 100]);
    expect(after[4]).toBeCloseTo(400, 0);
    expect(Math.abs((after[5] as number) - 106)).toBeLessThan(2);
    expect((b.shape() as { pressures: number[] }).pressures).toEqual([0.2, 0.4, 0.4, 0.8]);
  });

  it("a pen stroke takes points however many it has, and each new point is a handle", () => {
    const b = board([stroke([100, 100, 500, 100])]);
    b.tap([300, 100]);
    b.pressTwice([300, 100]);
    b.pressTwice([200, 100]);
    const after = pointsOf(b);
    [100, 100, 200, 100, 300, 100, 500, 100].forEach((n, i) => {
      expect(after[i]).toBeCloseTo(n, 1);
    });

    b.drag([300, 100], [300, 200]);
    const moved = pointsOf(b);
    expect(moved.toSpliced(4, 2)).toEqual(after.toSpliced(4, 2));
    expect(moved[4]).toBeCloseTo(300, 1);
    expect(moved[5]).toBeCloseTo(200, 1);
  });
});

describe("editTool: what counts as a double click", () => {
  const corner: XY = [300, 120];
  const WITHOUT_THE_CORNER = "M100 100l180 160l-190 -20z";
  const selectedPolygon = () => {
    const b = board([path(POLYGON)]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    return b;
  };

  it("one press changes nothing, on a handle or on the line", () => {
    const b = selectedPolygon();
    b.tap(corner);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.tap(corner, { who: "touch" });
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("two presses 350 ms apart are a double click, and 351 ms apart are not", () => {
    const late = selectedPolygon();
    late.pressTwice(corner, { after: 351 });
    expect(dOf(late)).toBe(POLYGON);

    const inTime = selectedPolygon();
    inTime.pressTwice(corner, { after: 350 });
    expect(dOf(inTime)).toBe(WITHOUT_THE_CORNER);
  });

  it("two mouse presses 12 pixels apart are a double click, and 13 pixels apart are not", () => {
    const far = selectedPolygon();
    far.pressTwice([300 - 13 * far.unitsPerPixel, 120], { second: corner });
    expect(dOf(far)).toBe(POLYGON);

    const near = selectedPolygon();
    near.pressTwice([300 - 12 * near.unitsPerPixel, 120], { second: corner });
    expect(dOf(near)).toBe(WITHOUT_THE_CORNER);
  });

  it("two taps of a finger may be 24 pixels apart, and the first of them moves nothing", () => {
    const far = selectedPolygon();
    const onTheTopSide25PixelsFromTheCorner: XY = [250, 115];
    far.pressTwice(onTheTopSide25PixelsFromTheCorner, { who: "touch", second: corner });
    expect(dOf(far)).toBe(POLYGON);
    expect(far.selected()).toBe("shape");

    const b = selectedPolygon();
    const units = b.unitsPerPixel;
    const firstTap: XY = [300 + 20 * units, 120];
    const shakenBy6Pixels: XY = [firstTap[0] + 6 * units, 120];
    b.down(firstTap, { who: "touch", time: 100 });
    b.move(shakenBy6Pixels, { who: "touch", time: 150 });
    b.up(shakenBy6Pixels, { who: "touch", time: 180 });
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
    const secondTap: XY = [300 - 4 * units, 120];
    b.down(secondTap, { who: "touch", time: 300 });
    b.up(secondTap, { who: "touch", time: 340 });
    expect(dOf(b)).toBe(WITHOUT_THE_CORNER);
    expect(b.shape().transform).toBeUndefined();
    b.store.undo();
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("a double tap of a finger on the line adds a point", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON, { who: "touch" });
    expect(dOf(b)).toBe("M100 100l100 10l100 10l-20 140l-190 -20z");
  });

  it("three presses in a row are one double click: the point that was added stays", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    expect(dOf(b)).toBe("M100 100l100 10l100 10l-20 140l-190 -20z");
    b.store.undo();
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("four presses in a row are two double clicks: the point that was added goes again", () => {
    const b = selectedPolygon();
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressSoonAfter(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    expect(dOf(b)).toBe("M100 100l200 20l-20 140l-190 -20z");
    expect(b.store.steps).toHaveLength(2);
    b.store.undo();
    b.store.undo();
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("the point goes when the second press is released, not before, and a move before the release changes nothing more", () => {
    const b = selectedPolygon();
    const activeAtEachChange: boolean[] = [];
    b.store.onChange(() => activeAtEachChange.push(b.active()));
    b.tap(corner, { time: 20_000 });
    expect(b.down(corner, { time: 20_100 })).not.toBeNull();
    b.move([340, 160], { time: 20_150 });
    expect(dOf(b)).toBe(POLYGON);
    expect(activeAtEachChange).toEqual([]);

    b.up([340, 160], { time: 20_200 });
    expect(Object.keys(b.store.getScene().shapes)).toEqual(["shape"]);
    expect(b.shape()).toEqual({
      id: "shape",
      type: "path",
      z: "a1",
      d: WITHOUT_THE_CORNER,
      style: LINE,
    });
    expect(activeAtEachChange.length).toBeGreaterThan(0);
    expect(activeAtEachChange).not.toContain(true);
    expect(b.store.steps).toHaveLength(1);
  });

  it("a second press that is cancelled changes nothing", () => {
    const b = selectedPolygon();
    b.tap(corner, { time: 20_000 });
    b.down(corner, { time: 20_100 });
    b.cancel();
    expect(dOf(b)).toBe(POLYGON);
    expect(b.store.steps).toEqual([]);
  });

  it("a shape that is removed while the second press is down is left alone", () => {
    const b = selectedPolygon();
    b.tap(corner, { time: 20_000 });
    b.down(corner, { time: 20_100 });
    b.store.apply({ op: "delete", id: "shape" });
    b.up(corner, { time: 20_200 });
    expect(b.shapes()).toHaveLength(0);
    expect(b.store.steps).toEqual([[{ op: "delete", id: "shape" }]]);
    b.store.undo();
    expect(dOf(b)).toBe(POLYGON);
  });

  it("a press that moved something is not the first press of a double click", () => {
    const b = selectedPolygon();
    b.down(corner, { time: 100 });
    b.move([304, 120], { time: 150 });
    b.up([304, 120], { time: 200 });
    b.tap([304, 120], { time: 300 });
    expect(dOf(b)).toBe("M100 100l204 20l-24 140l-190 -20z");

    const moved = selectedPolygon();
    moved.down(ON_THE_TOP_SIDE_OF_THE_POLYGON, { time: 100 });
    moved.move([210, 110], { time: 150 });
    moved.up([210, 110], { time: 200 });
    moved.tap([210, 110], { time: 300 });
    expect(dOf(moved)).toBe(POLYGON);
    expect(moved.shape().transform).toEqual([1, 0, 0, 1, 10, 0]);
  });

  it("a double click on a shape that is not selected only selects it", () => {
    const b = board([path(POLYGON)]);
    b.pressTwice(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    expect(dOf(b)).toBe(POLYGON);
    expect(b.selected()).toBe("shape");
    expect(b.store.steps).toEqual([]);
  });

  it("a first press that selects another shape is not half of a double click on that shape", () => {
    const other = "M300 30L300 92L350 92";
    const b = board([path(POLYGON), path(other, { id: "other", z: "a2" })]);
    b.tap(ON_THE_TOP_SIDE_OF_THE_POLYGON);
    b.pressTwice([300, 92], { second: [300, 110] });
    expect(b.selected()).toBe("other");
    expect(dOf(b, "shape")).toBe(POLYGON);
    expect(dOf(b, "other")).toBe(other);
    expect(b.store.steps).toEqual([]);
  });

  it("the time of the presses is the time stamp of their events", () => {
    const b = selectedPolygon();
    b.tap(corner, { time: 1000 });
    b.tap(corner, { time: 1450 });
    expect(dOf(b)).toBe(POLYGON);
    b.tap(corner, { time: 1450 });
    expect(dOf(b)).toBe(WITHOUT_THE_CORNER);
  });
});

describe("editTool: shapes that get and lose no points", () => {
  it("a rectangle keeps its 4 corners, on a corner and on a side", () => {
    const b = board([path(RECT)]);
    b.tap([200, 100]);
    b.pressTwice([300, 250]);
    b.pressTwice([150, 100]);
    expect(dOf(b)).toBe(RECT);
    expect(b.store.steps).toEqual([]);
  });

  it("a shape with a curve and two parts (two M) stays as it is", () => {
    const curved = "M100 100L300 100Q400 200 300 300L100 300ZM500 100L550 150";
    const b = board([path(curved)]);
    b.tap([200, 100]);
    b.pressTwice([100, 100]);
    b.pressTwice([200, 100]);
    expect(dOf(b)).toBe(curved);
    expect(b.store.steps).toEqual([]);
  });

  it("a shape of two runs of lines stays as it is, and its corners still move", () => {
    const twoRuns = "M100 100L300 100M100 200L300 200L300 300";
    const b = board([path(twoRuns)]);
    b.tap([200, 100]);
    b.pressTwice([300, 200]);
    b.pressTwice([200, 200]);
    expect(dOf(b)).toBe(twoRuns);
    b.drag([300, 200], [340, 220]);
    expect(dOf(b)).toBe("M100 100l200 0M100 200l240 20l-40 80");
  });
});

describe("editTool: a drawing with points added and removed", () => {
  it("writes the shapes in the same format: a stroke keeps the same fields", () => {
    const points = wave(200);
    const kept = indicesOfHandlePoints(points, LINE.lineWidth);
    const b = board([
      stroke(points),
      path("M100 40L300 60L280 120L90 110Z", { z: "a2" }),
      path("M400 40L600 40L600 140", { id: "open", z: "a3" }),
    ]);
    b.tap([points[0] as number, points[1] as number]);
    b.pressTwice([
      points[(kept[4] as number) * 2] as number,
      points[(kept[4] as number) * 2 + 1] as number,
    ]);
    b.tap([200, 50]);
    b.pressTwice([300, 60]);
    b.tap([500, 40]);
    b.pressTwice([500, 40]);

    expect(dOf(b, "shape")).toBe("M100 40l180 80l-190 -10z");
    expect(dOf(b, "open")).toBe("M400 40l100 0l100 0l0 100");
    expect(pointsOf(b, "line")).toHaveLength(
      points.length - ((kept[5] as number) - (kept[3] as number) - 1) * 2,
    );
    expect(Object.keys(b.shape("line")).sort()).toEqual(["id", "points", "style", "type", "z"]);
    expect(b.store.steps).toHaveLength(3);
  });
});

describe("editTool: a part of a line of straight parts bends like a part of a curve", () => {
  const OPEN = "M100 100L300 100L300 300L500 300";

  it("an open line: a part that is chosen and dragged follows the pointer where it was pressed and becomes a c", () => {
    const b = board([path(OPEN, { id: "line", style: { strokeStyle: "#111111", lineWidth: 4 } })]);
    b.tap([200, 100]);
    b.tap([300, 200]);
    expect(dOf(b)).toBe(OPEN);
    b.drag([300, 200], [360, 220]);
    // The same nodes; the c from (300, 100) to (300, 300) goes through (360, 220) halfway
    expect(dOf(b)).toBe("M100 100l200 0c80 93.33 80 160 0 200l200 0");
    b.store.undo();
    expect(dOf(b)).toBe(OPEN);
  });

  it("a part that is not chosen moves the whole line, as on a curve", () => {
    const b = board([path(OPEN, { id: "line", style: { strokeStyle: "#111111", lineWidth: 4 } })]);
    b.tap([200, 100]);
    b.drag([300, 200], [360, 220]);
    expect(dOf(b)).toBe(OPEN);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 20]);
  });

  it("a closed shape: a side bends, the side that closes it too, and it stays closed", () => {
    const b = board([path(POLYGON, { style: { strokeStyle: "#111111", lineWidth: 4 } })]);
    b.tap([200, 110]);
    b.tap([200, 110]);
    b.drag([200, 110], [210, 60]);
    // The first side is a c through (210, 60) halfway
    const once = dOf(b);
    expect(once).toBe("M100 100c80 -60 146.67 -53.33 200 20l-20 140l-190 -20z");

    b.tap([95, 170]);
    b.drag([95, 170], [40, 175]);
    // The side that closes it is a c back to (100, 100) through (40, 175) halfway, before the z
    expect(dOf(b)).toBe(
      "M100 100c80 -60 146.67 -53.33 200 20l-20 140l-190 -20c-70 -40 -66.67 -86.67 10 -140z",
    );
    expect(dOf(b).startsWith(once.slice(0, once.indexOf("l")))).toBe(true);
  });

  it("a point and the side that closes the shape: the point moves, the closing side follows, and nothing else changes", () => {
    const b = board([path(POLYGON, { style: { strokeStyle: "#111111", lineWidth: 4 } })]);
    b.tap([200, 110]);
    b.drag([90, 240], [70, 280]);
    expect(dOf(b)).toBe("M100 100l200 20l-20 140l-210 20z");
  });

  it("a smooth point at the end of the part turns the control point beside it, as on a curve", () => {
    const b = board([
      path("M100 300L300 300L500 300", { style: { strokeStyle: "#111111", lineWidth: 4 } }),
    ]);
    b.tap([200, 300]);
    b.tap([200, 300]);
    b.drag([200, 300], [200, 240]);
    expect(dOf(b)).toBe("M100 300c66.67 -80 133.33 -80 200 0l200 0");
    // The second control point of the c is at (233.33, 220)
    b.drag([233.33, 220], [250, 300]);
    expect(dOf(b)).toBe("M100 300c66.67 -80 150 0 200 0l200 0");

    b.tap([400, 300]);
    b.drag([400, 300], [400, 360]);
    // Both parts are c; at (300, 300) the second control point of the first and the first of the
    // second are on one line, on both sides, and the first stays 50 from it
    expect(dOf(b)).toBe("M100 300c66.67 -80 167.99 -38.41 200 0c66.67 80 133.33 80 200 0");
  });

  it("a line saved by an earlier version (absolute, 3 decimals) bends", () => {
    const triangle = "lXXLoX8INwKvBEyYtuc1F";
    const b = board(Object.values(fixture.shapes) as Shape[]);
    b.tap([560, 370]);
    b.tap([560, 370]);
    b.drag([560, 370], [560, 420]);
    expect(dOf(b, triangle)).toBe("M450 300c33.33 66.67 66.67 66.67 100 0l-50 80z");
  });
});

describe("editTool: a pen stroke saved by an earlier version keeps its points", () => {
  const GRAB_RANGE = 12 * 2;
  const points = (handDrawn.wave as number[]).map((n) => n * 2);
  const count = points.length / 2;
  const pressures = Array.from({ length: count }, (_, i) => (i % 10) / 10);
  const handles = indicesOfHandlePoints(points, LINE.lineWidth);
  const xyOf = (list: readonly number[], i: number): XY => [
    list[i * 2] as number,
    list[i * 2 + 1] as number,
  ];
  const along = [0];
  for (let i = 1; i < count; i++) {
    const [x, y] = xyOf(points, i);
    const [px, py] = xyOf(points, i - 1);
    along.push((along[i - 1] as number) + Math.hypot(x - px, y - py));
  }
  const theLongestPart = handles
    .slice(1)
    .map((to, k) => ({ k, from: handles[k] as number, to }))
    .reduce((a, b) =>
      (along[b.to] as number) - (along[b.from] as number) >
      (along[a.to] as number) - (along[a.from] as number)
        ? b
        : a,
    );
  const theMiddleOf = ({ from, to }: { from: number; to: number }): number => {
    const half = ((along[from] as number) + (along[to] as number)) / 2;
    let middle = from;
    for (let i = from; i <= to; i++) {
      if (Math.abs((along[i] as number) - half) < Math.abs((along[middle] as number) - half)) {
        middle = i;
      }
    }
    return middle;
  };
  const expectTheSame = (
    after: readonly number[],
    before: readonly number[],
    from: number,
    to: number,
  ) => {
    for (let i = from; i < to; i++) {
      expect(xyOf(after, i), `point ${i}`).toEqual(xyOf(before, i));
    }
  };
  const withPressures = () => board([stroke(points, { pressures } as Partial<Shape>)]);
  const savedOf = (b: Board) =>
    b.shape() as { type: string; points: number[]; pressures?: number[]; transform?: Matrix };

  it("the stroke has more than 60 points and its handles are some of them", () => {
    expect(count).toBeGreaterThan(60);
    expect(handles.length).toBeGreaterThan(10);
    expect(handles.length).toBeLessThanOrEqual(40);
  });

  it("a drag on a handle moves the points between the handles before and after it, and no other point", () => {
    const b = withPressures();
    const k = handles.length >> 1;
    const [before, self, after] = [handles[k - 1], handles[k], handles[k + 1]] as number[];
    const at = xyOf(points, self as number);
    b.tap(at);
    b.drag(at, [at[0] + 17, at[1] - 23]);

    const saved = savedOf(b);
    expect(saved.type).toBe("stroke");
    expect(saved.points).toHaveLength(points.length);
    expect(saved.pressures).toEqual(pressures);
    expectTheSame(saved.points, points, 0, (before as number) + 1);
    expectTheSame(saved.points, points, after as number, count);
    const [x, y] = xyOf(saved.points, self as number);
    expect(x).toBeCloseTo(at[0] + 17, 6);
    expect(y).toBeCloseTo(at[1] - 23, 6);
    for (let i = (before as number) + 1; i < (after as number); i++) {
      const share = ((xyOf(saved.points, i)[0] - xyOf(points, i)[0]) as number) / 17;
      expect(share, `point ${i}`).toBeGreaterThan(0);
      expect(share, `point ${i}`).toBeLessThanOrEqual(1);
      expect(xyOf(saved.points, i)[1] - xyOf(points, i)[1]).toBeCloseTo(-23 * share, 6);
    }

    expect(b.store.steps).toHaveLength(1);
    b.store.undo();
    expect(savedOf(b).points).toEqual(points);
    expect(savedOf(b).pressures).toEqual(pressures);
  });

  it("a drag on the chosen part bends it: the pressed point moves 10 units, and its two handles stay", () => {
    const b = withPressures();
    const { from, to } = theLongestPart;
    const middle = theMiddleOf(theLongestPart);
    const spot = xyOf(points, middle);
    for (const handle of [from, to]) {
      const [hx, hy] = xyOf(points, handle);
      expect(Math.hypot(hx - spot[0], hy - spot[1])).toBeGreaterThan(GRAB_RANGE);
    }
    b.tap(xyOf(points, from));
    b.tap(spot);
    b.drag(spot, [spot[0], spot[1] + 10]);

    const saved = savedOf(b);
    expect(saved.type).toBe("stroke");
    expect(saved.transform).toBeUndefined();
    const [x, y] = xyOf(saved.points, middle);
    expect(Math.abs(x - spot[0])).toBeLessThan(0.05);
    expect(Math.abs(y - (spot[1] + 10))).toBeLessThan(0.05);
    expectTheSame(saved.points, points, 0, from + 1);
    expectTheSame(saved.points, points, to, count);
    for (let i = from + 1; i < to; i++) {
      expect(xyOf(saved.points, i)[1], `point ${i}`).toBeGreaterThan(xyOf(points, i)[1]);
    }

    b.store.undo();
    expect(savedOf(b).points).toEqual(points);
  });

  it("a double press on the line adds a point there between the two points beside it, and it is a handle", () => {
    const b = withPressures();
    const { from, to } = theLongestPart;
    const i = theMiddleOf(theLongestPart);
    const [ax, ay] = xyOf(points, i);
    const [bx, by] = xyOf(points, i + 1);
    const pressed: XY = [(ax + bx) / 2, (ay + by) / 2];
    b.tap(xyOf(points, from));
    b.pressTwice(pressed);

    const saved = savedOf(b);
    expect(saved.type).toBe("stroke");
    expect(saved.points).toHaveLength(points.length + 2);
    expect(saved.points.toSpliced(i * 2 + 2, 2)).toEqual(points);
    const added = xyOf(saved.points, i + 1);
    expect(Math.hypot(added[0] - pressed[0], added[1] - pressed[1])).toBeLessThan(1);
    expect(saved.pressures).toEqual(pressures.toSpliced(i + 1, 0, pressures[i] as number));

    b.drag(added, [added[0] + 12, added[1] + 9]);
    const moved = savedOf(b).points;
    expect(xyOf(moved, i + 1)[0]).toBeCloseTo(added[0] + 12, 6);
    expect(xyOf(moved, i + 1)[1]).toBeCloseTo(added[1] + 9, 6);
    expectTheSame(moved, saved.points, 0, from + 1);
    expectTheSame(moved, saved.points, to + 1, count + 1);

    b.store.undo();
    b.store.undo();
    expect(savedOf(b).points).toEqual(points);
    expect(savedOf(b).pressures).toEqual(pressures);
    expect(b.store.steps).toEqual([]);
  });

  it("a double press on a handle removes the points between the handles before and after it", () => {
    const b = withPressures();
    const k = handles.length >> 1;
    const [before, after] = [handles[k - 1], handles[k + 1]] as number[];
    b.tap(xyOf(points, handles[0] as number));
    b.pressTwice(xyOf(points, handles[k] as number));

    const gone = (after as number) - (before as number) - 1;
    const saved = savedOf(b);
    expect(saved.type).toBe("stroke");
    expect(saved.points).toEqual(points.toSpliced(((before as number) + 1) * 2, gone * 2));
    expect(saved.pressures).toEqual(pressures.toSpliced((before as number) + 1, gone));

    b.store.undo();
    expect(savedOf(b).points).toEqual(points);
    expect(savedOf(b).pressures).toEqual(pressures);
    expect(b.store.steps).toEqual([]);
  });

  it("a stroke of points at one place (a tap) has no handles: it moves whole", () => {
    const tap = [200, 200, 200, 200];
    const b = board([stroke(tap, { pressures: [0.5, 0.5] } as Partial<Shape>)]);
    b.tap([200, 200]);
    b.pressTwice([200, 200]);
    expect(b.store.steps).toEqual([]);
    b.drag([200, 200], [260, 240]);
    expect(savedOf(b).points).toEqual(tap);
    expect(savedOf(b).transform).toEqual([1, 0, 0, 1, 60, 40]);
  });
});

const CURVE_LINE = { strokeStyle: "#111111", lineWidth: 4 };
const curve = (d: string, more: Partial<Shape> = {}) => path(d, { style: CURVE_LINE, ...more });
const tokensOf = (d: string): string[] => d.match(/[a-zA-Z][^a-zA-Z]*/g) ?? [];
const lettersOf = (d: string): string =>
  tokensOf(d)
    .map((t) => t[0])
    .join("");
const numbersOf = (token: string): number[] => token.slice(1).split(" ").map(Number);
const changedTokens = (before: string, after: string): number[] =>
  tokensOf(after).flatMap((t, i) => (t === tokensOf(before)[i] ? [] : [i]));

// A line the pen drew with a mouse: penTool writes a c for each part
const PEN_WAVE =
  "M100 300c6.67 24.25 13.33 48.49 20 72.74c40.53 -26.55 64.18 -70.13 94.63 -106.58c15.18 -18.18 34.99 -41.73 60 -45.55c26.88 -4.1 48.35 14.75 65.37 33.13c28.82 31.13 49.92 68.8 80 98.82c13.4 13.37 30.08 27.06 50 27.62c22.27 0.62 40.84 -15.53 55.38 -30.49c33.22 -34.17 68.33 -101.78 109.25 -122.91c20.2 -10.43 31.17 -6.23 51.44 -0.41c3.65 1.05 7.91 1.45 10.65 4.62c4.55 5.26 4.33 12.91 4.57 19.25c0.61 16.54 -0.76 33.22 -1.29 49.76";
const PEN_WAVE_NODES: readonly XY[] = [
  [100, 300],
  [120, 372.74],
  [214.63, 266.16],
  [274.63, 220.61],
  [340, 253.74],
  [420, 352.56],
  [470, 380.18],
  [525.38, 349.69],
  [634.63, 226.78],
  [686.07, 226.37],
  [696.72, 230.99],
  [701.29, 250.24],
  [700, 300],
];

describe("editTool: the points of a pen line (c) move directly", () => {
  it("a drag changes the two curves beside the point and no other number, however many times", () => {
    const b = board([curve(PEN_WAVE)]);
    const nodes = PEN_WAVE_NODES.map(([x, y]): [number, number] => [x, y]);
    const count = nodes.length;
    expect(count).toBeGreaterThan(12);
    b.tap(nodes[count >> 1] as XY);

    let before = PEN_WAVE;
    for (const k of [count >> 1, 3, count - 4, count >> 1]) {
      const at = nodes[k] as [number, number];
      const [dx, dy] = [17, -23];
      b.drag(at, [at[0] + dx, at[1] + dy]);
      const after = dOf(b);
      expect(tokensOf(after)).toHaveLength(tokensOf(before).length);
      expect(changedTokens(before, after)).toEqual([k, k + 1]);
      const [ending, starting] = [k, k + 1].map((i) => numbersOf(tokensOf(after)[i] as string));
      const [endingWas, startingWas] = [k, k + 1].map((i) =>
        numbersOf(tokensOf(before)[i] as string),
      );
      const secondControlAndEndMoveWithThePoint = [0, 0, dx, dy, dx, dy];
      const writtenFromThePointSoAllButTheFirstControlMoveBack = [0, 0, -dx, -dy, -dx, -dy];
      secondControlAndEndMoveWithThePoint.forEach((shift, i) => {
        expect(ending?.[i], `${k} ${i}`).toBeCloseTo((endingWas?.[i] as number) + shift, 1);
      });
      writtenFromThePointSoAllButTheFirstControlMoveBack.forEach((shift, i) => {
        expect(starting?.[i], `${k + 1} ${i}`).toBeCloseTo((startingWas?.[i] as number) + shift, 1);
      });
      at[0] += dx;
      at[1] += dy;
      before = after;
    }
    expect(lettersOf(before)).toBe(lettersOf(PEN_WAVE));
  });

  it("one undo gives back the d from before the drag", () => {
    const b = board([curve(PEN_WAVE)]);
    const at = PEN_WAVE_NODES[5] as XY;
    b.tap(at);
    b.drag(at, [at[0] + 30, at[1] + 30]);
    expect(dOf(b)).not.toBe(PEN_WAVE);
    expect(b.store.steps).toHaveLength(1);
    b.store.undo();
    expect(dOf(b)).toBe(PEN_WAVE);
  });
});

describe("editTool: a path of C and Q from add", () => {
  const D = "M100 300C150 100 250 100 300 300Q400 500 500 300Q600 100 700 300Q720 200 760 300";

  it("a drag moves a point of C and Q; the Q that was touched becomes C, the others stay Q", () => {
    const b = board([curve(D)]);
    b.tap([300, 300]);
    b.drag([300, 300], [320, 340]);
    expect(dOf(b)).toBe(
      "M100 300c50 -200 170 -160 220 40c66.67 133.33 113.33 93.33 180 -40q100 -200 200 0q20 -100 60 0",
    );
  });

  it("a Q at the end of a line becomes a C that ends at the new point and keeps the other end", () => {
    const b = board([curve("M100 300Q300 100 500 300")]);
    b.tap([300, 200]);
    b.drag([500, 300], [560, 340]);
    expect(dOf(b)).toBe("M100 300c133.33 -133.33 326.67 -93.33 460 40");
  });

  it("a straight part (L) after a curve keeps its end when the point between them moves", () => {
    const b = board([curve("M100 300C150 100 250 100 300 300L400 400L500 300")]);
    b.tap([300, 300]);
    b.drag([300, 300], [320, 340]);
    expect(dOf(b)).toBe("M100 300c50 -200 170 -160 220 40l80 60l100 -100");
  });

  it("an arc has no handles: a drag where one would be moves the whole shape", () => {
    // What drawing.add writes for path.arc(400, 300, 80, 0, Math.PI * 2)
    const d = "M480 300A80 80 0 0 1 320 300A80 80 0 0 1 480 300";
    const b = board([curve(d)]);
    b.tap([480, 300]);
    b.drag([480, 300], [520, 320]);
    expect(dOf(b)).toBe(d);
    expect(b.shape().transform).toEqual([1, 0, 0, 1, 40, 20]);
  });

  it("a double press on a shape of two parts (two M) adds and removes nothing", () => {
    const twoParts = `${D}M100 500C150 450 250 450 300 500`;
    const b = board([curve(twoParts)]);
    b.tap([400, 400]);
    b.pressTwice([300, 300]);
    b.pressTwice([200, 450]);
    expect(dOf(b)).toBe(twoParts);
    expect(b.store.steps).toEqual([]);
  });
});

describe("editTool: a double press adds and removes a point of a curve", () => {
  const selectedWave = () => {
    const b = board([curve(PEN_WAVE)]);
    b.tap(PEN_WAVE_NODES[4] as XY);
    return b;
  };
  // 0.4 of the way along the part from node 7 to node 8
  const ON_PART_7: XY = [566.4, 297.75];

  it("on the line it adds a point that keeps the shape, and changes only the part it split", () => {
    const b = selectedWave();
    const k = 7;
    b.pressTwice(ON_PART_7);
    const after = dOf(b);
    const [was, now] = [tokensOf(PEN_WAVE), tokensOf(after)];
    expect(now).toHaveLength(was.length + 1);
    expect(now.slice(0, k + 1)).toEqual(was.slice(0, k + 1));
    expect(now.slice(k + 3)).toEqual(was.slice(k + 2));
    // The part "c33.22 -34.17 68.33 -101.78 109.25 -122.91", split in two at 0.4 of the way
    expect(now.slice(k + 1, k + 3)).toEqual([
      "c13.29 -13.67 26.88 -32.69 41.02 -51.94",
      "c21.22 -28.88 43.68 -58.29 68.23 -70.97",
    ]);
    expect(b.shape().transform).toBeUndefined();
  });

  it("the point it adds is the chosen one: its control points show and a drag moves one of them", () => {
    const b = selectedWave();
    const k = 7;
    b.pressTwice(ON_PART_7);
    const before = dOf(b);
    expect(b.chosenHandleAt(566.4, 297.75)).toBe(true);
    // The second control point of the part that ends at the new point: (525.38 + 26.88, 349.69 - 32.69)
    const control: XY = [552.26, 317];
    b.drag(control, [control[0], control[1] + 30]);
    const after = dOf(b);
    expect(b.shape().transform).toBeUndefined();
    expect(changedTokens(before, after)).toEqual([k + 1, k + 2]);
  });

  it("on a straight part (l) it adds a point and both halves stay straight", () => {
    const b = board([curve("M100 300C150 100 250 100 300 300L500 300")]);
    b.tap([400, 300]);
    b.pressTwice([420, 300]);
    expect(dOf(b)).toBe("M100 300c50 -200 150 -200 200 0l120 0l80 0");
  });

  it("on a node it removes that point and the two parts beside it become one c", () => {
    const b = selectedWave();
    const k = 8;
    b.pressTwice(PEN_WAVE_NODES[k] as XY);
    const after = dOf(b);
    const [was, now] = [tokensOf(PEN_WAVE), tokensOf(after)];
    expect(now).toHaveLength(was.length - 1);
    expect(now.slice(0, k)).toEqual(was.slice(0, k));
    expect(now.slice(k + 1)).toEqual(was.slice(k + 2));
    expect(lettersOf(after)).toBe(lettersOf(PEN_WAVE).slice(0, -1));
    // One c from node 7 to node 9
    expect(now[k]).toBe("c46.28 -47.61 80.77 -146.27 160.69 -123.32");
  });

  it("the two parts are joined with the outer control points kept in direction", () => {
    const b = board([curve("M100 300C150 100 250 100 300 300C350 500 450 500 500 300")]);
    b.tap([100, 300]);
    b.pressTwice([300, 300]);
    // The first control point is on the line of slope -4 from (100, 300), the second on the one
    // from (500, 300)
    expect(dOf(b)).toBe("M100 300c120.15 -480.61 279.85 480.61 400 0");
  });

  it("the end of an open line goes with its part; a line of 2 points keeps both", () => {
    const b = board([curve("M100 300C150 100 250 100 300 300C350 500 450 500 500 300")]);
    b.tap([100, 300]);
    b.pressTwice([500, 300]);
    expect(dOf(b)).toBe("M100 300c50 -200 150 -200 200 0");
    b.pressTwice([300, 300]);
    b.pressTwice([100, 300]);
    expect(dOf(b)).toBe("M100 300c50 -200 150 -200 200 0");
    b.store.undo();
    expect(dOf(b)).toBe("M100 300C150 100 250 100 300 300C350 500 450 500 500 300");
  });

  it("the first point of an open line is removed with its part, and M moves to the next point", () => {
    const b = board([curve("M100 300C150 100 250 100 300 300C350 500 450 500 500 300")]);
    b.tap([300, 300]);
    b.pressTwice([100, 300]);
    expect(dOf(b)).toBe("M300 300c50 200 150 200 200 0");
  });

  describe("a closed curve", () => {
    const FOUR =
      "M100 100C150 50 250 50 300 100C350 150 350 250 300 300C250 350 150 350 100 300C50 250 50 150 100 100z";
    const THREE = "M100 100C150 50 250 50 300 100C300 200 250 250 200 300C150 250 100 200 100 100z";

    it("a point is removed, including the first one (M moves), until 3 are left", () => {
      const b = board([curve(FOUR)]);
      b.tap([300, 100]);
      b.pressTwice([100, 100]);
      const after = dOf(b);
      expect(lettersOf(after)).toBe("Mcccz");
      expect(after).toBe(
        "M300 100c50 50 50 150 0 200c-50 50 -150 50 -200 0c-127.16 -127.16 72.84 -327.16 200 -200z",
      );
      b.pressTwice([300, 300]);
      expect(dOf(b)).toBe(after);
    });

    it("a closed shape of 3 points keeps all of them, and a point can be added", () => {
      const b = board([curve(THREE)]);
      b.tap([300, 100]);
      b.pressTwice([300, 100]);
      b.pressTwice([200, 300]);
      expect(dOf(b)).toBe(THREE);
      // Halfway along the part from (200, 300) back to (100, 100)
      b.pressTwice([131.25, 218.75]);
      expect(lettersOf(dOf(b))).toBe("Mccccz");
    });
  });
});

describe("editTool: a closed curve", () => {
  it("the last point at the first point is one handle: M and the end of the last c move together", () => {
    const b = board([curve("M300 200c100 0 100 200 0 200c-100 0 -100 -200 0 -200z")]);
    b.tap([300, 200]);
    b.drag([300, 200], [330, 170]);
    expect(dOf(b)).toBe("M330 170c100 0 70 230 -30 230c-100 0 -70 -230 30 -230z");
  });
});

describe("editTool: the control points of the chosen node or segment", () => {
  const WAVE_D =
    "M40 300C75 100 145 100 180 300C215 500 285 500 320 300C355 100 425 100 460 300C495 500 565 500 600 300C635 100 705 100 740 300";
  // WAVE_D as editTool writes it
  const WAVE_WRITTEN =
    "M40 300c35 -200 105 -200 140 0c35 200 105 200 140 0c35 -200 105 -200 140 0c35 200 105 200 140 0c35 -200 105 -200 140 0";
  const nodeOfWave = (k: number): XY => [40 + 140 * k, 300];
  const selectedShape = (d: string) => board([curve(d)]);
  const handleCountsOn = (b: Board) => {
    const radii: number[] = [];
    const arc = b.ctx.arc;
    b.ctx.arc = (...args: Parameters<CanvasRenderingContext2D["arc"]>) => {
      radii.push(args[2]);
      arc.apply(b.ctx, args);
    };
    try {
      b.paint();
    } finally {
      b.ctx.arc = arc;
    }
    const near = (r: number) => radii.filter((c) => Math.abs(c - r) < 1e-6).length;
    return { nodes: near(5 * b.unitsPerPixel), controls: near(3.5 * b.unitsPerPixel) };
  };

  it("a node in the middle shows 4 control points, an end node 2, and nothing is shown before", () => {
    const b = selectedShape(WAVE_D);
    b.tap(nodeOfWave(2));
    expect(handleCountsOn(b)).toEqual({ nodes: 6, controls: 0 });
    b.tap(nodeOfWave(2));
    expect(handleCountsOn(b)).toEqual({ nodes: 6, controls: 4 });
    b.tap(nodeOfWave(0));
    expect(handleCountsOn(b)).toEqual({ nodes: 6, controls: 2 });
    b.tap(nodeOfWave(5));
    expect(handleCountsOn(b)).toEqual({ nodes: 6, controls: 2 });
  });

  it("a press on nothing clears the node and the controls", () => {
    const b = selectedShape(WAVE_D);
    b.tap(nodeOfWave(2));
    b.tap(nodeOfWave(2));
    b.tap([400, 560]);
    expect(handleCountsOn(b)).toEqual({ nodes: 0, controls: 0 });
    b.tap(nodeOfWave(2));
    expect(handleCountsOn(b).controls).toBe(0);
  });

  it("a press on the line of the selected shape (not the first press) chooses the nearest segment", () => {
    const b = selectedShape(WAVE_D);
    // Halfway along segment 3
    const on: XY = [530, 450];
    b.tap(on);
    expect(handleCountsOn(b).controls).toBe(0);
    b.tap(on);
    expect(handleCountsOn(b).controls).toBe(2);
  });

  describe("dragging a control point", () => {
    it("a smooth node: the control point moves, the other side turns to line up and keeps its length", () => {
      const b = selectedShape(WAVE_D);
      const k = 2;
      b.tap(nodeOfWave(k));
      b.tap(nodeOfWave(k));
      // The second control point of segment 1, before node 2
      const control: XY = [285, 500];
      b.drag(control, [control[0] - 30, control[1] + 25]);
      const after = dOf(b);
      expect(changedTokens(WAVE_WRITTEN, after)).toEqual([k, k + 1]);
      // It moved 30 left and 25 down; the first control point after node 2 is on the other side
      // of the node on the same line, as far from it as before (35 · √(1 + (200/35)²) = 203.04)
      expect(tokensOf(after).slice(k, k + 2)).toEqual([
        "c35 200 75 225 140 0",
        "c56.35 -195.06 105 -200 140 0",
      ]);
    });

    it("a corner node: the other side does not move", () => {
      const d = "M100 300C150 100 250 100 300 300C300 500 450 500 500 300";
      const b = selectedShape(d);
      b.tap([300, 300]);
      b.tap([300, 300]);
      b.drag([250, 100], [220, 90]);
      expect(changedTokens("M100 300c50 -200 150 -200 200 0c0 200 150 200 200 0", dOf(b))).toEqual([
        1,
      ]);
    });

    it("at the same distance, a control point is grabbed before a node", () => {
      const b = selectedShape("M100 300C150 100 250 100 300 300C340 300 440 500 500 300");
      b.tap([300, 300]);
      b.tap([300, 300]);
      b.drag([320, 300], [320, 340]);
      // The node stays at (300, 300); the control point (340, 300) moved to (340, 340)
      expect(dOf(b)).toBe("M100 300c50 -200 150 -200 200 0c40 40 140 200 200 0");
    });
  });

  describe("dragging the chosen segment bends it", () => {
    it("the point at t = 0.5 follows the pointer; only the segment and its smooth neighbours change", () => {
      const b = selectedShape(WAVE_D);
      const k = 2;
      const on: XY = [390, 150];
      b.tap(on);
      b.tap(on);
      b.drag(on, [on[0] + 6, on[1] + 8]);
      const after = dOf(b);
      expect(changedTokens(WAVE_WRITTEN, after)).toEqual([k, k + 1, k + 2]);
      // Segment 2 goes through (396, 158) halfway; the nodes stay, and the nodes at its ends stay
      // smooth
      expect(tokensOf(after).slice(k, k + 3)).toEqual([
        "c35 200 95.03 198 140 0",
        "c43 -189.33 113 -189.33 140 0",
        "c28.66 201.01 105 200 140 0",
      ]);
    });

    it("a straight part (l) becomes a c when it is bent", () => {
      const b = selectedShape("M100 300L300 300C400 100 500 500 600 300");
      b.tap([200, 300]);
      b.tap([200, 300]);
      expect(handleCountsOn(b).controls).toBe(0);
      b.drag([200, 300], [200, 330]);
      // A c from (100, 300) to (300, 300) through (200, 330) halfway
      expect(dOf(b)).toBe("M100 300c66.67 40 133.33 40 200 0c100 -200 200 200 300 0");
    });

    it("a segment that is not the chosen one moves the whole shape", () => {
      const b = selectedShape(WAVE_D);
      const chosen: XY = [250, 450];
      b.tap(chosen);
      b.tap(chosen);
      const other: XY = [670, 150];
      b.drag(other, [other[0] + 30, other[1] + 20]);
      expect(dOf(b)).toBe(WAVE_D);
      expect(b.shape().transform).toEqual([1, 0, 0, 1, 30, 20]);
    });
  });

  describe("the grab range of a finger", () => {
    const at18CssPx: XY = [nodeOfWave(2)[0] - 18 * 2, 300];

    it("a finger grabs a node 18 px away", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2), { who: "touch" });
      b.drag(at18CssPx, [at18CssPx[0] + 40, at18CssPx[1]], { who: "touch" });
      expect(changedTokens(WAVE_WRITTEN, dOf(b))).toEqual([2, 3]);
      // Node 2 is at (360, 300)
      expect(tokensOf(dOf(b)).slice(2, 4)).toEqual([
        "c35 200 145 200 180 0",
        "c35 -200 65 -200 100 0",
      ]);
    });

    it("a mouse does not", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2));
      b.drag(at18CssPx, [at18CssPx[0] + 40, at18CssPx[1]]);
      expect(dOf(b)).toBe(WAVE_D);
    });

    it("a finger moves nothing before 8 px", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2), { who: "touch" });
      b.drag(nodeOfWave(2), [nodeOfWave(2)[0] + 7 * 2, 300], { who: "touch" });
      expect(dOf(b)).toBe(WAVE_D);
    });
  });
});

describe("editTool: arcs", () => {
  const STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };
  const ELLIPSE = "M300 175A100 75 0 0 1 100 175A100 75 0 0 1 300 175Z";
  const ROUND =
    "M120 100L280 100A20 20 0 0 1 300 120L300 230A20 20 0 0 1 280 250L120 250A20 20 0 0 1 100 230L100 120A20 20 0 0 1 120 100Z";
  const ellipseIn = (x0: number, y0: number, x1: number, y1: number) => {
    const [rx, ry] = [(x1 - x0) / 2, (y1 - y0) / 2];
    const cy = (y0 + y1) / 2;
    return `M${x1} ${cy}A${rx} ${ry} 0 0 1 ${x0} ${cy}A${rx} ${ry} 0 0 1 ${x1} ${cy}Z`;
  };
  const roundIn = (x0: number, y0: number, x1: number, y1: number, r: number) =>
    `M${x0 + r} ${y0}L${x1 - r} ${y0}A${r} ${r} 0 0 1 ${x1} ${y0 + r}L${x1} ${y1 - r}A${r} ${r} 0 0 1 ${x1 - r} ${y1}L${x0 + r} ${y1}A${r} ${r} 0 0 1 ${x0} ${y1 - r}L${x0} ${y0 + r}A${r} ${r} 0 0 1 ${x0 + r} ${y0}Z`;
  const lettersOfD = (d: string) => d.replace(/[^a-z]/gi, "");

  const DIAMOND_PX = 6;
  const blueAt = (b: Board, x: number, y: number): boolean => bluish(b.pixelAt(x, y));
  const radiusHandleAt = (b: Board, x: number, y: number): boolean => {
    b.paint();
    if (!white(b.pixelAt(x, y))) return false;
    const tip = (DIAMOND_PX - 0.5) * b.unitsPerPixel;
    const past = (DIAMOND_PX + 1) * b.unitsPerPixel * Math.SQRT1_2;
    const tips = [
      [tip, 0],
      [0, tip],
      [-tip, 0],
      [0, -tip],
    ] as const;
    return (
      tips.every(([dx, dy]) => blueAt(b, x + dx, y + dy)) &&
      !blueAt(b, x + past * Math.SQRT1_2, y + past * Math.SQRT1_2)
    );
  };
  const grabsAt = (b: Board, x: number, y: number): boolean => {
    const before = b.shape();
    b.drag([x, y], [x + 10, y + 10]);
    const after = b.shape();
    if (b.store.steps.length > 0) b.store.undo();
    return after.d !== before.d && after.transform === undefined;
  };
  const withShape = (d: string, inside: XY = [200, 175], more: Partial<Shape> = {}) => {
    const b = board([path(d, { style: STYLE, ...more })]);
    b.tap(inside);
    return b;
  };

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

  type Box = (x0: number, y0: number, x1: number, y1: number) => string;
  const FORMS: readonly [name: string, d: string, box: Box][] = [
    ["an ellipse", ELLIPSE, ellipseIn],
    [
      "a rounded rectangle",
      ROUND,
      (x0, y0, x1, y1) =>
        roundIn(x0, y0, x1, y1, Math.min(20, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2)),
    ],
  ];

  for (const [name, d, box] of FORMS) {
    describe(`${name} has 8 handles`, () => {
      it("a handle on each corner of the box and in the middle of each side", () => {
        const b = withShape(d);
        for (const [x, y] of CORNERS) expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
        for (const [x, y] of SIDES) expect(b.handleAt(x, y, bluish, 4), `${x},${y}`).toBe(true);
      });

      it("a corner moves in both directions, and the corner across from it stays", () => {
        const b = withShape(d);
        const before = b.shape();
        b.drag([300, 250], [340, 290]);
        const after = b.shape();
        expect(dOf(b)).toBe(box(100, 100, 340, 290));
        expect({ ...after, d: before.d }).toEqual(before);
        expect(b.handleAt(340, 290)).toBe(true);
        b.drag([100, 100], [90, 80]);
        expect(dOf(b)).toBe(box(90, 80, 340, 290));
      });

      it("the middle of a side moves that side only", () => {
        const b = withShape(d);
        b.drag([200, 100], [230, 60]);
        expect(dOf(b)).toBe(box(100, 60, 300, 250));
        b.store.undo();
        b.drag([300, 175], [340, 190]);
        expect(dOf(b)).toBe(box(100, 100, 340, 250));
      });

      it("dragged past the other side, the shape turns over and grows the other way", () => {
        const b = withShape(d);
        b.drag([100, 175], [350, 175]);
        expect(dOf(b)).toBe(box(300, 100, 350, 250));
        b.store.undo();
        b.drag([100, 100], [320, 270]);
        expect(dOf(b)).toBe(box(300, 250, 320, 270));
      });

      it("is never narrower or lower than 2", () => {
        const b = withShape(d);
        b.drag([300, 175], [101, 175]);
        expect(dOf(b)).toBe(box(100, 100, 102, 250));
      });

      it("a drag is one undo step, and an undo brings the shape back", () => {
        const b = withShape(d);
        const before = b.shape();
        b.drag([300, 250], [340, 290]);
        expect(b.store.steps).toEqual([[update("shape", { d: box(100, 100, 340, 290) })]]);
        b.store.undo();
        expect(b.shape()).toEqual(before);
      });

      it("a shape that was moved: the handles are where it is, and the transform stays", () => {
        const b = withShape(d);
        b.drag([200, 175], [260, 215]);
        expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
        expect(b.handleAt(360, 290)).toBe(true);
        b.drag([360, 290], [400, 300]);
        expect(dOf(b)).toBe(box(100, 100, 340, 260));
        expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
      });

      it("an edited shape is written in the same form", () => {
        const b = withShape(d);
        b.drag([300, 250], [340, 290]);
        expect(lettersOfD(dOf(b))).toBe(lettersOfD(d));
      });
    });
  }

  describe("the shape stays what it was", () => {
    it("an ellipse stays two arcs, a circle stays round", () => {
      const b = withShape("M200 150A50 50 0 0 1 100 150A50 50 0 0 1 200 150Z", [150, 150]);
      b.drag([200, 200], [260, 200]);
      expect(dOf(b)).toBe(ellipseIn(100, 100, 260, 200));
      expect(lettersOfD(dOf(b))).toBe("MAAZ");
    });

    it("a rounded rectangle keeps its radius: it is not 20% of the shorter side again", () => {
      const b = withShape(roundIn(100, 100, 300, 250, 12));
      b.drag([300, 250], [340, 330]);
      expect(dOf(b)).toBe(roundIn(100, 100, 340, 330, 12));
      expect(lettersOfD(dOf(b))).toBe("MLALALALAZ");
    });

    it("a rounded rectangle made smaller than two radii gets smaller corners", () => {
      const b = withShape(ROUND);
      b.drag([200, 250], [200, 102]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 102, 1));
    });

    it("an ellipse and a rounded rectangle drawn with shapeTool have the handles", () => {
      // The path data shapeTool writes for a drag from (100, 100) to (300, 250)
      for (const [d, onTheLine] of [
        [ELLIPSE, [100, 175]],
        [
          "M130 100L270 100A30 30 0 0 1 300 130L300 220A30 30 0 0 1 270 250L130 250A30 30 0 0 1 100 220L100 130A30 30 0 0 1 130 100Z",
          [200, 100],
        ],
      ] as const) {
        const b = withShape(d, onTheLine);
        for (const [x, y] of CORNERS) expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
        expect(grabsAt(b, 300, 250)).toBe(true);
      }
    });
  });

  describe("arcs that are not an ellipse or a rounded rectangle have no handles", () => {
    const TURNED = "M300 175A100 75 30 0 1 100 175A100 75 30 0 1 300 175Z";
    const ONE_ARC = "M100 250A100 100 0 0 1 300 250";
    const UNEVEN = roundIn(100, 100, 300, 250, 20).replace(
      "A20 20 0 0 1 300 120",
      "A30 30 0 0 1 300 130",
    );
    const OPEN = "M300 175A100 75 0 0 1 100 175A100 75 0 0 1 300 175";
    const LONG_HALF = "M300 175A100 80 0 0 1 100 175A100 75 0 0 1 300 175Z";

    for (const [name, d, inside] of [
      ["an ellipse turned", TURNED, [200, 175]],
      ["a single arc", ONE_ARC, [200, 150]],
      ["a rounded rectangle with corners of different radii", UNEVEN, [200, 175]],
      ["two arcs of different radii", LONG_HALF, [200, 175]],
    ] as const) {
      it(`${name}: none of the 8 spots is a handle, and the shape can be moved`, () => {
        const b = withShape(d, inside);
        for (const [x, y] of [...CORNERS, ...SIDES]) {
          expect(grabsAt(b, x, y), `${x},${y}`).toBe(false);
        }
        b.drag(inside, [inside[0] + 40, inside[1] + 30]);
        expect(b.shape().transform).toEqual([1, 0, 0, 1, 40, 30]);
        expect(dOf(b)).toBe(d);
      });
    }

    it("an open pair of arcs (no Z) is not an ellipse either", () => {
      const b = withShape(OPEN);
      expect(grabsAt(b, 300, 250)).toBe(false);
    });
  });

  describe("the radius handle of a rounded rectangle", () => {
    const R40 = roundIn(100, 100, 300, 250, 40);

    it("sits on the center of the top-left corner, beside the 8 handles", () => {
      const b = withShape(R40);
      expect(radiusHandleAt(b, 140, 140)).toBe(true);
      for (const [x, y] of CORNERS) expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
    });

    it("a small radius has its handle 16 pixels inside the corner, not on the corner handle", () => {
      const b = withShape(ROUND);
      expect(radiusHandleAt(b, 132, 132)).toBe(true);
      b.drag([132, 132], [142, 142]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 30));
    });

    it("a drag changes the four corners alike, and the box stays", () => {
      const b = withShape(R40);
      b.drag([140, 140], [160, 160]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 60));
      expect(radiusHandleAt(b, 160, 160)).toBe(true);
      b.store.undo();
      b.drag([140, 140], [180, 140]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 60));
      b.store.undo();
      b.drag([140, 140], [130, 130]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 30));
    });

    it("is never more than half the shorter side, nor less than 1", () => {
      const b = withShape(R40);
      b.drag([140, 140], [400, 400]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 75));
      b.store.undo();
      b.drag([140, 140], [20, 20]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 1));
      expect(lettersOfD(dOf(b))).toBe("MLALALALAZ");
    });

    it("a drag is one undo step, and an undo brings the radius back", () => {
      const b = withShape(R40);
      const before = b.shape();
      b.drag([140, 140], [160, 160]);
      expect(b.store.steps).toEqual([[update("shape", { d: roundIn(100, 100, 300, 250, 60) })]]);
      b.store.undo();
      expect(b.shape()).toEqual(before);
    });

    it("after the radius changes, the 8 handles resize it with the new radius", () => {
      const b = withShape(R40);
      b.drag([140, 140], [150, 150]);
      b.drag([300, 250], [340, 290]);
      expect(dOf(b)).toBe(roundIn(100, 100, 340, 290, 50));
      expect(radiusHandleAt(b, 150, 150)).toBe(true);
    });

    it("a shape that was moved: the handle is where it is, and the transform stays", () => {
      const b = withShape(R40);
      b.drag([200, 175], [260, 215]);
      expect(radiusHandleAt(b, 200, 180)).toBe(true);
      b.drag([200, 180], [220, 200]);
      expect(dOf(b)).toBe(roundIn(100, 100, 300, 250, 60));
      expect(b.shape().transform).toEqual([1, 0, 0, 1, 60, 40]);
    });

    it("a shape that was scaled: the drag is in the units of the shape", () => {
      const b = withShape(roundIn(50, 50, 150, 125, 20), [200, 175], {
        transform: [2, 0, 0, 2, 0, 0],
      });
      expect(radiusHandleAt(b, 140, 140)).toBe(true);
      b.drag([140, 140], [160, 160]);
      expect(dOf(b)).toBe(roundIn(50, 50, 150, 125, 30));
      expect(b.shape().transform).toEqual([2, 0, 0, 2, 0, 0]);
    });

    it("a rounded rectangle under 44 pixels on a side has no radius handle", () => {
      const b = withShape(roundIn(100, 100, 180, 250, 10), [140, 175]);
      expect(radiusHandleAt(b, 132, 132)).toBe(false);
      expect(grabsAt(b, 132, 132)).toBe(false);
    });

    for (const [name, d] of [
      ["an ellipse", ELLIPSE],
      ["a rectangle", RECT],
      ["a polygon", "M100 100L300 100L300 250L100 250L120 180Z"],
    ] as const) {
      it(`${name} has no radius handle`, () => {
        const b = withShape(d);
        for (const at of [132, 140]) {
          expect(radiusHandleAt(b, at, at), `${at}`).toBe(false);
          expect(grabsAt(b, at, at), `${at}`).toBe(false);
        }
      });
    }
  });
});

describe("editTool: the lines lineTool and polylineTool write", () => {
  const BLUE_LINE = {
    strokeStyle: "#1d4ed8",
    lineWidth: 12,
    lineCap: "round",
    lineJoin: "round",
  } as const;

  it("a line of lineTool: editTool selects it and moves one end only", () => {
    const b = board([path("M100 100L500 100", { id: "line", style: BLUE_LINE })]);
    b.tap([300, 100]);
    expect(b.selected()).toBe("line");
    b.drag([500, 100], [500, 250]);
    expect(dOf(b)).toBe("M100 100l400 150");
    expect(b.shape().style).toEqual(BLUE_LINE);
    expect(b.selected()).toBe("line");

    b.drag([100, 100], [50, 60]);
    expect(dOf(b)).toBe("M50 60l450 190");
    expect(b.shape().style).toEqual(BLUE_LINE);
    expect(b.shapes()).toHaveLength(1);

    b.store.undo();
    expect(dOf(b)).toBe("M100 100l400 150");
    b.store.undo();
    expect(dOf(b)).toBe("M100 100L500 100");
  });

  it("a line of polylineTool: move a corner, add one with a double click, take one away", () => {
    const b = board([
      path("M100 100L400 100L400 400L100 400", {
        id: "line",
        style: { ...BLUE_LINE, lineWidth: 8 },
      }),
    ]);
    b.tap([250, 100]);
    b.drag([400, 100], [450, 150]);
    expect(dOf(b)).toBe("M100 100l350 50l-50 250l-300 0");
    b.pressTwice([425, 275]);
    expect(b.shapes()).toHaveLength(1);
    expect(dOf(b)).toBe("M100 100l350 50l-25 125l-25 125l-300 0");
    b.pressTwice([450, 150]);
    expect(dOf(b)).toBe("M100 100l325 175l-25 125l-300 0");
  });
});

describe("editTool and two fingers", () => {
  it("lets two fingers resize the selected shape", () => {
    expect(resizesWithTwoFingers(editTool())).toBe(true);
  });
});

describe("editTool: a selected shape that is locked or hidden", () => {
  it("gets no frame and no handles", () => {
    const square: AnyShape = {
      type: "path",
      id: "square",
      z: "a1",
      d: "M100 100L300 100L300 300L100 300Z",
      style: { fillStyle: "#3366cc" },
    };
    const scene = (more: Partial<Shape>) => ({
      schema: 1 as const,
      width: 800,
      height: 600,
      shapes: { square: { ...square, ...more } as Shape },
    });
    const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    let marks = 0;
    ctx.arc = () => void marks++;
    ctx.strokeRect = () => void marks++;
    const { overlay } = toolParts(editTool());
    const env = { selected: () => "square", unitsPerPixel: () => 1 };
    overlay?.(ctx, scene({}), env);
    expect(marks).toBeGreaterThan(0);
    marks = 0;
    overlay?.(ctx, scene({ locked: true }), env);
    overlay?.(ctx, scene({ hidden: true }), env);
    expect(marks).toBe(0);
  });
});

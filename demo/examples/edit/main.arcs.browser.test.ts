import { describe, expect, it } from "vitest";
import {
  type Board,
  bluish,
  editBoard,
  path,
  RECT_STYLE,
  sameD,
  white,
  type XY,
} from "../../testing/edit-board.ts";
import { absoluteD } from "../../testing/path-d.ts";

const STYLE = RECT_STYLE;
const RECT = "M100 100L300 100L300 250L100 250Z";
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

const withShape = (d: string, inside: XY = [200, 175]) => {
  const b = editBoard([path(d, { style: STYLE })]);
  b.tap(inside);
  return b;
};
const grabsAt = (b: Board, x: number, y: number): boolean => {
  const before = b.d();
  b.drag([x, y], [x + 10, y + 10]);
  const grabbed = absoluteD(b.d()) !== absoluteD(before) && !b.isMoved();
  if (b.drawing.canUndo) b.drawing.undo();
  return grabbed;
};

describe("editTool: a shape with a curve", () => {
  // What drawing.add writes for path.arc(400, 300, 80, 0, Math.PI * 2)
  const CIRCLE = "M480 300A80 80 0 0 1 320 300A80 80 0 0 1 480 300";

  it("has no handles; it gets a dashed frame, and a drag moves all of it", () => {
    const b = editBoard([path(CIRCLE, { style: { strokeStyle: "#111111", lineWidth: 6 } })]);
    b.tap([480, 300]);
    expect(b.selected()).toBe(0);
    expect(b.handleAt(480, 300)).toBe(false);

    const frameTop = 300 - 80 - 6 / 2 - 4 * b.unitsPerPixel;
    b.paint();
    const along = Array.from({ length: 90 }, (_, i) =>
      b.anyPixelAround(312 + i * 2, frameTop, bluish, 0),
    );
    const dashes = along.filter(Boolean).length;
    expect(dashes).toBeGreaterThan(20);
    expect(dashes).toBeLessThan(70);

    b.drag([480, 300], [520, 320]);
    expect(b.matrix()).toEqual([1, 0, 0, 1, 40, 20]);
    sameD(b, CIRCLE);
    expect(b.selected()).toBe(0);
    b.drawing.undo();
    expect(b.isMoved()).toBe(false);
  });
});

describe("editTool: an ellipse and a rounded rectangle have the 8 handles of a rectangle", () => {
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

  it("a handle on each corner of the box and in the middle of each side", () => {
    for (const [name, d] of FORMS) {
      const b = withShape(d);
      for (const [x, y] of CORNERS) expect(b.handleAt(x, y), `${name} ${x},${y}`).toBe(true);
      for (const [x, y] of SIDES)
        expect(b.handleAt(x, y, bluish, 4), `${name} ${x},${y}`).toBe(true);
    }
  });

  it("a corner moves in both directions, and the corner across from it stays", () => {
    for (const [name, d, box] of FORMS) {
      const b = withShape(d);
      const style = b.drawing.get(b.pathOf(0))?.style;
      b.drag([300, 250], [340, 290]);
      sameD(b, box(100, 100, 340, 290));
      expect(b.drawing.get(b.pathOf(0))?.style, name).toEqual(style);
      expect(b.handleAt(340, 290), name).toBe(true);
      b.drag([100, 100], [90, 80]);
      sameD(b, box(90, 80, 340, 290));
    }
  });

  it("the middle of a side moves that side only", () => {
    for (const [, d, box] of FORMS) {
      const b = withShape(d);
      b.drag([200, 100], [230, 60]);
      sameD(b, box(100, 60, 300, 250));
      b.drawing.undo();
      b.drag([300, 175], [340, 190]);
      sameD(b, box(100, 100, 340, 250));
    }
  });

  it("dragged past the other side, the shape turns over and grows the other way", () => {
    for (const [, d, box] of FORMS) {
      const b = withShape(d);
      b.drag([100, 175], [350, 175]);
      sameD(b, box(300, 100, 350, 250));
      b.drawing.undo();
      b.drag([100, 100], [320, 270]);
      sameD(b, box(300, 250, 320, 270));
    }
  });

  it("is never narrower or lower than 2", () => {
    for (const [, d, box] of FORMS) {
      const b = withShape(d);
      b.drag([300, 175], [101, 175]);
      sameD(b, box(100, 100, 102, 250));
    }
  });

  it("a drag is one undo step, and an undo brings the shape back", () => {
    for (const [, d, box] of FORMS) {
      const b = withShape(d);
      b.drag([300, 250], [340, 290]);
      expect(b.steps()).toBe(1);
      sameD(b, box(100, 100, 340, 290));
      b.drawing.undo();
      sameD(b, d);
    }
  });

  it("a shape that was moved: the handles are where it is, and the transform stays", () => {
    for (const [, d, box] of FORMS) {
      const b = withShape(d);
      b.drag([200, 175], [260, 215]);
      expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
      expect(b.handleAt(360, 290)).toBe(true);
      b.drag([360, 290], [400, 300]);
      sameD(b, box(100, 100, 340, 260));
      expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    }
  });

  it("an edited shape is written in the same form", () => {
    for (const [, d] of FORMS) {
      const b = withShape(d);
      b.drag([300, 250], [340, 290]);
      expect(lettersOfD(b.d())).toBe(lettersOfD(absoluteD(d)));
    }
  });

  it("an ellipse stays two arcs, a circle stays round", () => {
    const b = withShape("M200 150A50 50 0 0 1 100 150A50 50 0 0 1 200 150Z", [150, 150]);
    b.drag([200, 200], [260, 200]);
    sameD(b, ellipseIn(100, 100, 260, 200));
    expect(lettersOfD(b.d())).toBe("MAAZ");
  });

  it("a rounded rectangle keeps its radius: it is not 20% of the shorter side again", () => {
    const b = withShape(roundIn(100, 100, 300, 250, 12));
    b.drag([300, 250], [340, 330]);
    sameD(b, roundIn(100, 100, 340, 330, 12));
    expect(lettersOfD(b.d())).toBe("MLALALALAZ");
  });

  it("a rounded rectangle made smaller than two radii gets smaller corners", () => {
    const b = withShape(ROUND);
    b.drag([200, 250], [200, 102]);
    sameD(b, roundIn(100, 100, 300, 102, 1));
  });

  it("an ellipse and a rounded rectangle as shapeTool draws them have the handles", () => {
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

describe("editTool: arcs that are not an ellipse or a rounded rectangle have no handles", () => {
  const TURNED = "M300 175A100 75 30 0 1 100 175A100 75 30 0 1 300 175Z";
  const ONE_ARC = "M100 250A100 100 0 0 1 300 250";
  const UNEVEN = roundIn(100, 100, 300, 250, 20).replace(
    "A20 20 0 0 1 300 120",
    "A30 30 0 0 1 300 130",
  );
  const OPEN = "M300 175A100 75 0 0 1 100 175A100 75 0 0 1 300 175";
  const LONG_HALF = "M300 175A100 80 0 0 1 100 175A100 75 0 0 1 300 175Z";

  it("none of the 8 spots is a handle, and the shape can be moved", () => {
    for (const [name, d, inside] of [
      ["an ellipse turned", TURNED, [200, 175]],
      ["a single arc", ONE_ARC, [200, 150]],
      ["a rounded rectangle with corners of different radii", UNEVEN, [200, 175]],
      ["two arcs of different radii", LONG_HALF, [200, 175]],
    ] as const) {
      const b = withShape(d, inside);
      for (const [x, y] of [...CORNERS, ...SIDES]) {
        expect(grabsAt(b, x, y), `${name} ${x},${y}`).toBe(false);
      }
      b.drag(inside, [inside[0] + 40, inside[1] + 30]);
      expect(b.matrix(), name).toEqual([1, 0, 0, 1, 40, 30]);
      sameD(b, d);
    }
  });

  it("an open pair of arcs (no Z) is not an ellipse either", () => {
    const b = withShape(OPEN);
    expect(grabsAt(b, 300, 250)).toBe(false);
  });
});

describe("editTool: the radius handle of a rounded rectangle", () => {
  const R40 = roundIn(100, 100, 300, 250, 40);
  const DIAMOND_PX = 6;
  const radiusHandleAt = (b: Board, x: number, y: number): boolean => {
    b.paint();
    if (!white(b.pixelAt(x, y))) return false;
    const tip = (DIAMOND_PX - 0.5) * b.unitsPerPixel;
    const past = (DIAMOND_PX + 1) * b.unitsPerPixel * Math.SQRT1_2;
    const blueAt = (px: number, py: number) => bluish(b.pixelAt(px, py));
    return (
      (
        [
          [tip, 0],
          [0, tip],
          [-tip, 0],
          [0, -tip],
        ] as const
      ).every(([dx, dy]) => blueAt(x + dx, y + dy)) &&
      !blueAt(x + past * Math.SQRT1_2, y + past * Math.SQRT1_2)
    );
  };

  it("sits on the center of the top-left corner, beside the 8 handles", () => {
    const b = withShape(R40);
    expect(radiusHandleAt(b, 140, 140)).toBe(true);
    for (const [x, y] of CORNERS) expect(b.handleAt(x, y), `${x},${y}`).toBe(true);
  });

  it("a small radius has its handle 16 pixels inside the corner, not on the corner handle", () => {
    const b = withShape(ROUND);
    expect(radiusHandleAt(b, 132, 132)).toBe(true);
    b.drag([132, 132], [142, 142]);
    sameD(b, roundIn(100, 100, 300, 250, 30));
  });

  it("a drag changes the four corners alike, and the box stays", () => {
    const b = withShape(R40);
    b.drag([140, 140], [160, 160]);
    sameD(b, roundIn(100, 100, 300, 250, 60));
    expect(radiusHandleAt(b, 160, 160)).toBe(true);
    b.drawing.undo();
    b.drag([140, 140], [180, 140]);
    sameD(b, roundIn(100, 100, 300, 250, 60));
    b.drawing.undo();
    b.drag([140, 140], [130, 130]);
    sameD(b, roundIn(100, 100, 300, 250, 30));
  });

  it("is never more than half the shorter side, nor less than 1", () => {
    const b = withShape(R40);
    b.drag([140, 140], [400, 400]);
    sameD(b, roundIn(100, 100, 300, 250, 75));
    b.drawing.undo();
    b.drag([140, 140], [20, 20]);
    sameD(b, roundIn(100, 100, 300, 250, 1));
    expect(lettersOfD(b.d())).toBe("MLALALALAZ");
  });

  it("a drag is one undo step, and an undo brings the radius back", () => {
    const b = withShape(R40);
    b.drag([140, 140], [160, 160]);
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    sameD(b, R40);
  });

  it("after the radius changes, the 8 handles resize it with the new radius", () => {
    const b = withShape(R40);
    b.drag([140, 140], [150, 150]);
    b.drag([300, 250], [340, 290]);
    sameD(b, roundIn(100, 100, 340, 290, 50));
    expect(radiusHandleAt(b, 150, 150)).toBe(true);
  });

  it("a shape that was moved: the handle is where it is, and the transform stays", () => {
    const b = withShape(R40);
    b.drag([200, 175], [260, 215]);
    expect(radiusHandleAt(b, 200, 180)).toBe(true);
    b.drag([200, 180], [220, 200]);
    sameD(b, roundIn(100, 100, 300, 250, 60));
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
  });

  it("a shape that was scaled: the drag is in the units of the shape", () => {
    const b = editBoard([
      path(roundIn(50, 50, 150, 125, 20), { style: STYLE, transform: [2, 0, 0, 2, 0, 0] }),
    ]);
    b.tap([200, 175]);
    expect(radiusHandleAt(b, 140, 140)).toBe(true);
    b.drag([140, 140], [160, 160]);
    sameD(b, roundIn(50, 50, 150, 125, 30));
    expect(b.matrix()).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it("a rounded rectangle under 44 pixels on a side has no radius handle", () => {
    const b = withShape(roundIn(100, 100, 180, 250, 10), [140, 175]);
    expect(radiusHandleAt(b, 132, 132)).toBe(false);
    expect(grabsAt(b, 132, 132)).toBe(false);
  });

  it("an ellipse, a rectangle and a polygon have no radius handle", () => {
    for (const d of [ELLIPSE, RECT, "M100 100L300 100L300 250L100 250L120 180Z"]) {
      const b = withShape(d);
      for (const at of [132, 140]) {
        expect(radiusHandleAt(b, at, at), `${d} ${at}`).toBe(false);
        expect(grabsAt(b, at, at), `${d} ${at}`).toBe(false);
      }
    }
  });
});

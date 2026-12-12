// eraserTool({ part: true }): the piece of a line the eraser touches goes, and the rest stays as it was.
import { eraserTool, penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import {
  type Board,
  board,
  HEIGHT,
  isBlack,
  isBlue,
  isRed,
  isWhite,
  LINE_STYLE,
  type Xy,
} from "../../testing/eraser-board.ts";
import {
  distanceToLines,
  pointsOnTheOutline,
  sampledLines,
} from "../../testing/eraser-geometry.ts";
import { awayFrom, changed, expectSameAsSvg } from "../../testing/eraser-pixels.ts";
import { bestOfRounds, MOVE_LIMITS } from "../../testing/speed.ts";

const RADIUS = 10;
const LINE_WIDTH = 6;
const THICK_LINE_WIDTH = 12;
const REACH = RADIUS + LINE_WIDTH / 2;
const THICK_REACH = RADIUS + THICK_LINE_WIDTH / 2;
const LINE_Y = 300;
const LINE = `M100 ${LINE_Y}L700 ${LINE_Y}`;
const BLUE = "#0000e0";
const RED = "#e00000";

const partEraser = (radius: number | ((event: PointerEvent) => number) = RADIUS) =>
  eraserTool({ part: true, radius });
const start = () => board(partEraser());
const across = (x: number, y = LINE_Y, reach = 30): [Xy, Xy] => [
  [x, y - reach],
  [x, y + reach],
];

/** The line a mouse draws with penTool, which the drawing keeps as a path of curves. */
function penLine(b: Board, lineWidth: number, ...points: Xy[]) {
  b.drawing.tool = penTool({ lineWidth, strokeStyle: "#111111" });
  b.drag(...points);
  b.drawing.tool = partEraser();
  return b.drawing.paths.at(-1) as Path2D;
}

function wave(y: number, step: number, from = 100, to = 700): string {
  const points: string[] = [];
  for (let x = from; x <= to; x += step) {
    points.push(
      `${points.length ? "L" : "M"}${x} ${(y + 60 * Math.sin((x - from) / 60)).toFixed(2)}`,
    );
  }
  return points.join("");
}

describe("the part eraser on a line", () => {
  it("does not cut a hidden or a locked line, and writes nothing", () => {
    const b = start();
    b.line(LINE, { lineWidth: LINE_WIDTH });
    b.drawing.update(b.drawing.paths[0] as Path2D, { hidden: true });
    b.line(LINE);
    b.drawing.update(b.drawing.paths[1] as Path2D, { locked: true });
    const before = b.ds();
    const changes = b.changes();
    b.drag(...across(400));
    expect(b.ds()).toEqual(before);
    expect(b.changes()).toBe(changes);
  });

  it("erased in the middle, it becomes two lines, and only the erased place loses its pixels", async () => {
    const b = start();
    b.line(LINE);
    const before = b.image();
    b.drag(...across(400));
    const [left, right] = b.shapes();
    expect(b.ds()).toEqual([
      `M100 ${LINE_Y}L${400 - REACH} ${LINE_Y}`,
      `M${400 + REACH} ${LINE_Y}L700 ${LINE_Y}`,
    ]);
    expect(left?.style).toEqual(right?.style);
    expect(left?.style).toEqual(LINE_STYLE);

    const after = b.image();
    expect(isWhite(b.colorAt(after, 400, LINE_Y))).toBe(true);
    expect(isWhite(b.colorAt(after, 400 - RADIUS + 1, LINE_Y))).toBe(true);
    expect(isBlack(b.colorAt(after, 400 - REACH - 4, LINE_Y))).toBe(true);
    expect(isBlack(b.colorAt(after, 400 + REACH + 4, LINE_Y))).toBe(true);
    expect(changed(before, after, awayFrom(REACH + 5, [400, LINE_Y]))).toBe(0);
    await expectSameAsSvg("part-eraser.middle", b);
  });

  it("erased at an end, it is one shorter line", () => {
    const b = start();
    b.line(LINE);
    b.drag([690, LINE_Y - 30], [690, LINE_Y + 30], [720, LINE_Y]);
    expect(b.ds()).toEqual([`M100 ${LINE_Y}L${690 - REACH} ${LINE_Y}`]);
  });

  it("erased from end to end, it is gone", () => {
    const b = start();
    b.line(LINE);
    b.drag([90, LINE_Y], [710, LINE_Y]);
    expect(b.ds()).toEqual([]);
    expect(isWhite(b.pixel(400, LINE_Y))).toBe(true);
  });

  it("a press without a move erases what is under the pointer", () => {
    const b = start();
    b.line(LINE);
    b.tap([400, LINE_Y]);
    expect(b.ds()).toEqual([
      `M100 ${LINE_Y}L${400 - REACH} ${LINE_Y}`,
      `M${400 + REACH} ${LINE_Y}L700 ${LINE_Y}`,
    ]);
  });

  it.each([
    ["a line with a point every 4 units", wave(300, 4)],
    ["a line of two long curves", "M100 300C200 100 300 500 400 300C500 100 600 500 700 300"],
  ])("what is left of %s is drawn where it was", async (name, d) => {
    const b = start();
    b.line(d);
    const before = b.image();
    for (const x of [250, 450]) b.drag([x, 220], [x, 340]);
    expect(b.drawing.paths).toHaveLength(3);

    const after = b.image();
    const column = (x: number): [number, number][] =>
      Array.from({ length: 13 }, (_, i): [number, number] => [x, 220 + i * 10]);
    const far = awayFrom(REACH + 5, ...column(250), ...column(450));
    // Chromium and Firefox draw a long curve and the same curve in pieces a fraction of a pixel apart (WebKit draws
    // both the same): an edge may move half a pixel, but the line may not move
    const halfAPixelOnAnEdge = 128;
    expect(changed(before, after, far, halfAPixelOnAnEdge)).toBe(0);
    let inked = 0;
    for (let i = 0; i < before.data.length; i += 4) if ((before.data[i] as number) < 128) inked++;
    // Up to this share of the inked pixels may differ by more than one channel threshold
    const shareThatBrowsersDrawDifferently = 0.15;
    console.log(
      `part eraser, ${name}: ${changed(before, after, far)} of ${inked} inked pixels differ away from the eraser`,
    );
    expect(inked).toBeGreaterThan(3000);
    expect(changed(before, after, far)).toBeLessThan(inked * shareThatBrowsersDrawDifferently);
    expect(changed(before, after, (x) => Math.abs(x - 250) < RADIUS - 2)).toBeGreaterThan(0);
    let ink = 0;
    for (let y = 0; y < HEIGHT; y++) if (!isWhite(b.colorAt(after, 250, y))) ink++;
    expect(ink).toBe(0);
    await expectSameAsSvg("part-eraser.left", b);
  });

  it("a dot (a tap of the pen) is erased whole", () => {
    const b = start();
    b.drawing.tool = penTool({ lineWidth: LINE_WIDTH });
    b.tap([300, 200]);
    b.drawing.tool = partEraser();
    expect(b.drawing.paths).toHaveLength(1);
    b.tap([305, 205]);
    expect(b.drawing.paths).toHaveLength(0);
  });

  it("a line the pen drew splits in two in the middle, and the parts keep its width", () => {
    const b = start();
    const points: Xy[] = Array.from({ length: 31 }, (_, i): Xy => [100 + i * 20, 100]);
    const pen = penLine(b, 10, ...points);
    const style = b.drawing.get(pen)?.style;
    b.drag([400, 60], [400, 140]);
    expect(b.ds()).toHaveLength(2);
    for (const part of b.shapes()) expect(part.style).toEqual(style);
  });

  it("a wave drawn with the pen is split in two by rubbing out its middle", () => {
    const b = start();
    const points: Xy[] = Array.from(
      { length: 41 },
      (_, i): Xy => [100 + i * 15, 300 + 100 * Math.sin(i / 5)],
    );
    penLine(b, 10, ...points);
    b.drag([400, 200], [400, 300], [400, 400]);
    expect(b.ds()).toHaveLength(2);
  });
});

describe("the part eraser on an outline of straight lines", () => {
  it("a polyline becomes open polylines, one shape for each part", () => {
    const b = start();
    b.line("M100 100L300 100L300 300");
    b.drag([200, 70], [200, 130]);
    expect(b.ds()).toEqual([`M100 100L${200 - REACH} 100`, `M${200 + REACH} 100L300 100L300 300`]);
  });

  it("a rectangle becomes one open polyline that starts and ends at the cut", () => {
    const rect = { strokeStyle: "#111111", lineWidth: 6, lineJoin: "round" } as const;
    const b = start();
    b.add("M100 100L300 100L300 250L100 250Z", rect);
    b.drag([270, 175], [330, 175]);
    expect(b.shapes()).toHaveLength(1);
    expect(b.shapes()[0]?.style).toEqual(rect);
    expect(b.ds()).toEqual([
      `M300 ${175 + REACH}L300 250L100 250L100 100L300 100L300 ${175 - REACH}`,
    ]);
    expect(isWhite(b.pixel(300, 175))).toBe(true);
    expect(isBlack(b.pixel(100, 100))).toBe(true);
    // The outer edge of the join at the first corner
    expect(isBlack(b.pixel(100 - 2, 100 - 2))).toBe(true);
  });

  it("a rectangle cut in two places becomes two polylines", async () => {
    const b = start();
    b.line("M100 100L300 100L300 250L100 250Z");
    b.drag([200, 60], [200, 290]);
    expect(b.ds()).toEqual([
      `M${200 + REACH} 100L300 100L300 250L${200 + REACH} 250`,
      `M${200 - REACH} 250L100 250L100 100L${200 - REACH} 100`,
    ]);
    await expectSameAsSvg("part-eraser.rect", b);
  });

  it("the part of a closed outline that is not touched stays closed", () => {
    const b = start();
    b.line("M100 100L200 100L200 200L100 200ZM400 100L500 100L500 200Z");
    b.drag([150, 70], [150, 130]);
    expect(b.ds()).toEqual([
      `M${150 + REACH} 100L200 100L200 200L100 200L100 100L${150 - REACH} 100`,
      "M400 100L500 100L500 200Z",
    ]);
  });

  it("the end of a line with flat ends is erased as soon as the eraser reaches it", () => {
    const b = start();
    b.line(LINE, { lineCap: "butt" });
    const eraserPastTheEndOfTheLine = 700 + RADIUS;
    b.tap([eraserPastTheEndOfTheLine, LINE_Y]);
    expect(b.ds()).toEqual([`M100 300L${eraserPastTheEndOfTheLine - REACH} 300`]);
  });
});

describe("the part eraser on a curve", () => {
  const BEND = "M100 300C200 100 400 500 500 300";
  const CROSSING: [Xy, Xy] = [
    [300, 220],
    [300, 380],
  ];

  /** Every part is on the curve the line had, and clear of the circle of the eraser. */
  function expectTheRestIsTheSameCurve(d: string, ds: string[]): void {
    const original = sampledLines(d, 4000);
    let parts = 0;
    for (const part of ds) {
      for (const line of sampledLines(part, 64)) {
        parts++;
        for (const p of line) {
          expect(distanceToLines(p, original)).toBeLessThanOrEqual(0.01);
          expect(distanceToLines(p, [CROSSING])).toBeGreaterThanOrEqual(REACH - 0.5);
        }
      }
    }
    expect(parts).toBe(ds.length);
  }

  it("a curve erased in the middle becomes two shapes of the same curve, and nothing is left inside the circle", () => {
    const b = start();
    b.line(BEND);
    b.drag(...CROSSING);
    expect(b.ds()).toHaveLength(2);
    for (const shape of b.shapes()) {
      expect(shape.d).toMatch(/^M[\d.]+ [\d.]+C[-\d. C]+$/);
      expect(shape.style).toEqual(LINE_STYLE);
    }
    expectTheRestIsTheSameCurve(BEND, b.ds());
  });

  it("a curve written with a relative c is cut the same way", () => {
    const relative = "M100 300c100 -200 300 200 400 0";
    const b = start();
    b.line(relative);
    b.drag(...CROSSING);
    expect(b.ds()).toHaveLength(2);
    expectTheRestIsTheSameCurve(relative, b.ds());
  });

  it("a curve of Q is cut, and what is left is written as a cubic curve", () => {
    const b = start();
    b.line("M100 300Q300 100 500 300");
    b.drag([300, 150], [300, 250]);
    expect(b.ds()).toHaveLength(2);
    for (const d of b.ds()) expect(d).toMatch(/C/);
    const asCubic = sampledLines("M100 300C233.33 166.67 366.67 166.67 500 300", 4000);
    for (const d of b.ds()) {
      for (const line of sampledLines(d, 64)) {
        for (const p of line) expect(distanceToLines(p, asCubic)).toBeLessThanOrEqual(0.02);
      }
    }
    expect(b.ds()[0]).not.toContain("Q");
  });

  it("a curve that the eraser crosses twice becomes three shapes, and the one at the end keeps its end", () => {
    const b = start();
    b.line(BEND);
    b.drag([200, 100], [200, 400], [400, 400], [400, 100]);
    expect(b.ds().length).toBeGreaterThanOrEqual(3);
    expect(b.ds()[0]).toMatch(/^M100 300C/);
  });

  it("a closed outline with curves becomes one open line that starts and ends at the cut", () => {
    const b = start();
    b.line("M100 300C100 150 300 150 300 300C300 450 100 450 100 300Z");
    b.drag([200, 100], [200, 190]);
    expect(b.ds()).toHaveLength(1);
    expect(b.ds()[0]).not.toMatch(/z$/i);
    const openLine = sampledLines(b.ds()[0] as string, 2)[0] as Xy[];
    for (const p of [openLine[0] as Xy, openLine.at(-1) as Xy]) {
      expect(Math.hypot(p[0] - 200, p[1] - 190)).toBeGreaterThan(REACH - 1);
    }
  });

  it("a part that is only straight lines is written as lines, and a part with a curve with C", () => {
    const b = start();
    b.line("M100 300L200 300C250 100 350 100 400 300");
    b.drag([150, 270], [150, 330]);
    const [left, right] = b.ds();
    expect(left).toBe(`M100 300L${150 - REACH} 300`);
    expect(right).toMatch(new RegExp(`^M${150 + REACH} 300L200 300C`));
  });

  it("one drag over a curve is one undo step", () => {
    const b = start();
    b.line(BEND);
    const before = b.ds();
    b.drag([200, 100], [200, 400], [400, 400], [400, 100]);
    expect(b.ds().length).toBeGreaterThan(1);
    expect(b.changes()).toBe(2);
    b.drawing.undo();
    expect(b.ds()).toEqual(before);
  });

  it("the parts of a curve are drawn, and the middle is white", () => {
    const b = start();
    b.line(BEND);
    b.drag(...CROSSING);
    const picture = b.image();
    expect(isWhite(b.colorAt(picture, 300, 300))).toBe(true);
    const curve = [100, 300, 200, 100, 400, 500, 500, 300];
    for (const t of [0.05, 0.95]) {
      const u = 1 - t;
      const x = u ** 3 * 100 + 3 * u * u * t * 200 + 3 * u * t * t * 400 + t ** 3 * 500;
      const y = u ** 3 * 300 + 3 * u * u * t * 100 + 3 * u * t * t * 500 + t ** 3 * 300;
      expect(isBlack(b.colorAt(picture, x, y)), `${curve} at ${t}`).toBe(true);
    }
  });
});

describe("the part eraser on an arc", () => {
  const [CX, CY, RX, RY] = [350, 300, 150, 100];
  const ELLIPSE = `M${CX + RX} ${CY}A${RX} ${RY} 0 0 1 ${CX - RX} ${CY}A${RX} ${RY} 0 0 1 ${CX + RX} ${CY}Z`;
  const TOP: [Xy, Xy] = [
    [CX, CY - RY - 30],
    [CX, CY - RY + 30],
  ];
  const expectOnTheOutline = (d: string, ds: string[], eraser: Xy[]) => {
    const { notOnOutline, tooCloseToEraser } = pointsOnTheOutline(d, ds, eraser, REACH);
    expect(notOnOutline).toEqual([]);
    expect(tooCloseToEraser).toEqual([]);
  };

  it("an ellipse erased at the top is one open line of the same ellipse, and only the top is gone", () => {
    const b = start();
    b.line(ELLIPSE);
    b.drag(...TOP);
    expect(b.ds()).toHaveLength(1);
    expect(b.ds()[0]).toMatch(/^M[\d.]+ [\d.]+C[-\d. C]+$/);
    expectOnTheOutline(ELLIPSE, b.ds(), TOP);
    const openLine = sampledLines(b.ds()[0] as string, 2)[0] as Xy[];
    for (const [x, y] of [openLine[0] as Xy, openLine.at(-1) as Xy]) {
      expect(Math.hypot(x - CX, y - (CY - RY))).toBeLessThan(REACH + 1);
    }
    const picture = b.image();
    expect(isWhite(b.colorAt(picture, CX, CY - RY))).toBe(true);
    expect(isBlack(b.colorAt(picture, CX, CY + RY))).toBe(true);
    expect(isBlack(b.colorAt(picture, CX - RX, CY))).toBe(true);
    expect(isBlack(b.colorAt(picture, CX + RX, CY))).toBe(true);
  });

  it("an arc erased in the middle becomes two shapes on the same arc", () => {
    const arc = "M200 500A100 100 0 0 1 400 500";
    const cut: [Xy, Xy] = [
      [300, 370],
      [300, 430],
    ];
    const b = start();
    b.line(arc);
    b.drag(...cut);
    expect(b.ds()).toHaveLength(2);
    expect(b.ds()[0]).toMatch(/^M200 500C/);
    expectOnTheOutline(arc, b.ds(), cut);
  });

  it("a turned arc, a large arc and an arc after a curve are cut on the same outline", () => {
    const turned = "M100 150A150 60 30 1 0 300 150";
    const curveThenArc = "M400 500C450 450 500 450 550 500A30 30 0 0 1 600 500";
    const b = start();
    b.line(turned);
    b.line(curveThenArc);
    const acrossTheTurnedArc: [Xy, Xy] = [
      [200, 60],
      [200, 260],
    ];
    const acrossTheArcAfterTheCurve: [Xy, Xy] = [
      [575, 440],
      [575, 520],
    ];
    b.drag(...acrossTheTurnedArc);
    b.drag(...acrossTheArcAfterTheCurve);
    const ds = b.ds();
    const split = ds.findIndex((d) => d.startsWith("M400 500"));
    const [ofTheTurnedArc, ofTheOther] = [ds.slice(0, split), ds.slice(split)];
    expect(ofTheTurnedArc.length).toBeGreaterThan(1);
    expectOnTheOutline(turned, ofTheTurnedArc, acrossTheTurnedArc);
    expect(ofTheOther).toHaveLength(2);
    expectOnTheOutline(curveThenArc, ofTheOther, acrossTheArcAfterTheCurve);
    expect(ds.join()).not.toMatch(/A/);
  });

  it("an arc of no radius is a straight line, and is cut as one", () => {
    const b = start();
    b.line("M100 100A0 0 0 0 1 300 100");
    b.drag([200, 70], [200, 130]);
    expect(b.ds()).toEqual([`M100 100L${200 - REACH} 100`, `M${200 + REACH} 100L300 100`]);
  });

  it("a rounded rectangle keeps its round corners, and an ellipse is cut too", () => {
    const style = { strokeStyle: "#111111", lineWidth: LINE_WIDTH, lineJoin: "round" } as const;
    const roundRect =
      "M130 100L270 100A30 30 0 0 1 300 130L300 220A30 30 0 0 1 270 250L130 250A30 30 0 0 1 100 220L100 130A30 30 0 0 1 130 100Z";
    const ellipse = "M700 200A150 100 0 0 1 400 200A150 100 0 0 1 700 200Z";
    const b = start();
    b.add(roundRect, style);
    b.add(ellipse, style);
    const top: [Xy, Xy] = [
      [200, 70],
      [200, 130],
    ];
    b.drag(...top);
    b.drag([550, 70], [550, 130]);
    expect(b.drawing.paths).toHaveLength(2);
    expectOnTheOutline(roundRect, b.ds().slice(0, 1), top);
    const picture = b.image();
    expect(isWhite(b.colorAt(picture, 200, 100))).toBe(true);
    expect(isWhite(b.colorAt(picture, 550, 100))).toBe(true);
    const cornerRadius = 30;
    const onTheTopLeftCorner = 130 - cornerRadius * Math.SQRT1_2;
    expect(isBlack(b.colorAt(picture, onTheTopLeftCorner, onTheTopLeftCorner))).toBe(true);
    expect(isWhite(b.colorAt(picture, 100, 100))).toBe(true);
    expect(isBlack(b.colorAt(picture, 550, 300))).toBe(true);
  });
});

describe("the part eraser on a filled shape", () => {
  const RECT = "M100 100L300 100L300 250L100 250Z";
  const TOP_EDGE: [Xy, Xy] = [
    [200, 70],
    [200, 130],
  ];

  it("keeps the fill whole and cuts only the outline, which becomes a shape just over it", () => {
    const b = start();
    b.line(RECT, { fillStyle: BLUE });
    b.line("M500 100L700 100");
    const before = b.ds();
    b.drag(...TOP_EDGE);
    const shapes = b.shapes();
    expect(shapes).toHaveLength(3);
    expect(shapes[0]?.d).toBe(RECT);
    expect(shapes[0]?.style).toEqual({ fillStyle: BLUE });
    expect(shapes[1]?.style).toEqual(LINE_STYLE);
    expect(shapes[1]?.d).toBe(
      `M${200 + REACH} 100L300 100L300 250L100 250L100 100L${200 - REACH} 100`,
    );
    expect(shapes[2]?.d).toBe("M500 100L700 100");
    const picture = b.image();
    expect(isBlue(b.colorAt(picture, 200, 175))).toBe(true);
    expect(isWhite(b.colorAt(picture, 200, 100 - LINE_WIDTH / 2 + 1))).toBe(true);
    expect(isBlack(b.colorAt(picture, 300, 175))).toBe(true);

    expect(b.changes()).toBe(3);
    b.drawing.undo();
    expect(b.ds()).toEqual(before);
    expect(b.shapes()[0]?.style).toEqual({ ...LINE_STYLE, fillStyle: BLUE });
  });

  it("an outline erased all along leaves the fill alone", () => {
    const b = start();
    b.line("M190 100L210 100L200 110Z", { fillStyle: BLUE });
    b.drag([180, 105], [220, 105]);
    expect(b.ds()).toEqual(["M190 100L210 100L200 110Z"]);
    expect(b.shapes()[0]?.style).toEqual({ fillStyle: BLUE });
  });

  it("a shape with a fill and no line is left as it is, and makes no undo step", () => {
    const b = start();
    b.add(RECT, { fillStyle: BLUE });
    const changes = b.changes();
    b.drag(...TOP_EDGE);
    b.drag([150, 175], [250, 175]);
    expect(b.ds()).toEqual([RECT]);
    expect(b.changes()).toBe(changes);
  });

  it("a filled ellipse keeps its fill and loses only the touched part of its outline", () => {
    const ellipse = "M500 300A150 100 0 0 1 200 300A150 100 0 0 1 500 300Z";
    const b = start();
    b.line(ellipse, { fillStyle: BLUE });
    const top: [Xy, Xy] = [
      [350, 170],
      [350, 230],
    ];
    b.drag(...top);
    const shapes = b.shapes();
    expect(shapes).toHaveLength(2);
    expect(shapes[0]?.style).toEqual({ fillStyle: BLUE });
    expect(shapes[1]?.style.fillStyle).toBeUndefined();
    const { notOnOutline } = pointsOnTheOutline(ellipse, [shapes[1]?.d as string], top, REACH);
    expect(notOnOutline).toEqual([]);
    const picture = b.image();
    expect(isBlue(b.colorAt(picture, 350, 300))).toBe(true);
    expect(isBlack(b.colorAt(picture, 350, 400))).toBe(true);
  });
});

describe("the part eraser keeps the order of the shapes", () => {
  const lineWidth = THICK_LINE_WIDTH;
  const setup = () => {
    const b = start();
    b.line("M200 200L200 400", { strokeStyle: BLUE, lineWidth });
    b.line(`M100 ${LINE_Y}L700 ${LINE_Y}`, { lineWidth });
    b.line("M600 200L600 400", { strokeStyle: RED, lineWidth });
    return b;
  };
  function expectOrder(b: Board, image: ImageData): void {
    expect(isBlack(b.colorAt(image, 200, LINE_Y))).toBe(true);
    expect(isRed(b.colorAt(image, 600, LINE_Y))).toBe(true);
    expect(isBlue(b.colorAt(image, 200, 250))).toBe(true);
    expect(isBlack(b.colorAt(image, 500, LINE_Y))).toBe(true);
  }

  it("the parts of a cut line stay under the shape above it and over the shape below it", () => {
    const b = setup();
    expectOrder(b, b.image());
    b.drag([300, 260], [300, 340]);
    b.drag([400, 260], [400, 340]);
    expect(b.ds()).toEqual([
      "M200 200L200 400",
      `M100 ${LINE_Y}L${300 - THICK_REACH} ${LINE_Y}`,
      `M${300 + THICK_REACH} ${LINE_Y}L${400 - THICK_REACH} ${LINE_Y}`,
      `M${400 + THICK_REACH} ${LINE_Y}L700 ${LINE_Y}`,
      "M600 200L600 400",
    ]);
    const after = b.image();
    expectOrder(b, after);
    expect(isWhite(b.colorAt(after, 300, LINE_Y))).toBe(true);

    // Saved and loaded: the order and the picture are the same
    const again = board(null, { data: JSON.parse(JSON.stringify(b.drawing.toJSON())) });
    expect(again.ds()).toEqual(b.ds());
    expectOrder(again, again.image());
  });

  it("a part of a part is still between the same two shapes", () => {
    const b = setup();
    b.drag([300, 260], [300, 340]);
    b.drag([150, 260], [150, 340]);
    b.drag([450, 260], [450, 340]);
    const ds = b.ds();
    expect(ds).toHaveLength(6);
    expect([ds[0], ds[5]]).toEqual(["M200 200L200 400", "M600 200L600 400"]);
    expectOrder(b, b.image());
  });
});

describe("the part eraser and the rest of the drawing", () => {
  it("one drag is one undo step, written at once: undo gives back the one shape", () => {
    const b = start();
    b.line(wave(300, 4));
    b.line(LINE);
    const before = b.ds();
    const changes = b.changes();
    b.drag([250, 200], [250, 400], [450, 400], [450, 200]);
    expect(b.ds()).toHaveLength(6);
    expect(b.changes()).toBe(changes + 1);
    b.drawing.undo();
    expect(b.ds()).toEqual(before);
  });

  it("nothing is written until the pointer is released, and a cancelled drag writes nothing", () => {
    const b = start();
    b.line(LINE);
    const before = b.ds();
    const changes = b.changes();
    b.down([400, LINE_Y - 30]);
    b.move([400, LINE_Y + 30]);
    // drawing.get shows the drawing as the canvas does, with the cut that is still a draft
    expect(b.changes()).toBe(changes);
    expect(isWhite(b.pixel(400, LINE_Y))).toBe(true);
    b.drawing.cancel();
    expect(b.ds()).toEqual(before);
    expect(isBlack(b.pixel(400, LINE_Y))).toBe(true);
    expect(b.changes()).toBe(changes);
  });

  it("a drag that touches nothing leaves no undo step", () => {
    const b = start();
    b.line(LINE);
    const changes = b.changes();
    b.drag([400, 100], [500, 150]);
    expect(b.changes()).toBe(changes);
  });

  it("does not miss a line in between when the pointer moves fast", () => {
    const b = board(partEraser(4));
    const style = { lineWidth: 2 };
    for (const x of [30, 60, 90]) b.line(`M${x} 0L${x} 100`, style);
    b.drag([0, 50], [120, 50]);
    expect(b.ds()).toEqual([
      "M30 0L30 45",
      "M30 55L30 100",
      "M60 0L60 45",
      "M60 55L60 100",
      "M90 0L90 45",
      "M90 55L90 100",
    ]);
  });

  it("the radius can be a function of the press, larger for a finger", () => {
    const radius = (event: PointerEvent): number => (event.pointerType === "touch" ? 40 : 5);
    const b = board(partEraser(radius));
    b.line(LINE);
    b.drag([400, LINE_Y - 20]);
    expect(b.ds()).toHaveLength(1);
    b.tap([400, LINE_Y - 20], { pointerType: "touch" });
    expect(b.ds()).toHaveLength(2);
  });

  it("a shape removed during the drag does not come back", () => {
    const b = board(partEraser(4));
    const a = b.line("M0 20L100 20", { lineWidth: 2 });
    b.line("M0 60L100 60", { lineWidth: 2 });
    b.down([50, 20]);
    b.move([50, 60]);
    b.drawing.remove(a);
    b.up([50, 60]);
    expect(b.ds()).toEqual(["M0 60L45 60", "M55 60L100 60"]);
  });

  it("a shape changed during the drag is cut as it is now", () => {
    const b = board(partEraser(4));
    const a = b.line("M0 20L100 20", { lineWidth: 2 });
    b.down([50, 20]);
    b.drawing.update(a, { shape: "M0 60L100 60" });
    b.up([50, 60]);
    expect(b.ds()).toEqual(["M0 60L45 60", "M55 60L100 60"]);
  });

  it("a moved shape is cut where it is shown, and its parts stay moved", () => {
    const b = start();
    const moved = b.line("M100 100L500 100");
    b.drawing.update(moved, { transform: { a: 1, d: 1, e: 50, f: 200 } });
    b.drag([300, 70], [300, 130]);
    expect(b.drawing.paths).toHaveLength(1);
    b.drag([350, 270], [350, 330]);
    expect(b.ds()).toEqual([`M150 300L${350 - REACH} 300`, `M${350 + REACH} 300L550 300`]);
    const picture = b.image();
    expect(isWhite(b.colorAt(picture, 350, 300))).toBe(true);
    expect(isBlack(b.colorAt(picture, 250, 300))).toBe(true);
    expect(isBlack(b.colorAt(picture, 450, 300))).toBe(true);
  });

  it("a resized shape is cut as wide as the radius in drawing units", () => {
    const b = board(partEraser(8));
    const big = b.line("M0 50L100 50", { lineWidth: 2 });
    b.drawing.update(big, { transform: { a: 4, d: 4 } });
    b.tap([200, 200]);
    const lineHalfWidth = (2 * 4) / 2;
    expect(b.ds()).toEqual([
      `M0 200L${200 - 8 - lineHalfWidth} 200`,
      `M${200 + 8 + lineHalfWidth} 200L400 200`,
    ]);
  });

  it("a drawing that was edited is saved and loaded as it is", () => {
    const b = start();
    b.line(wave(200, 4));
    b.line("M100 350L700 350L700 500L100 500Z");
    b.drag([300, 100], [300, 560]);
    const text = JSON.stringify(b.drawing.toJSON());
    const again = board(null, { data: JSON.parse(text) });
    expect(JSON.stringify(again.drawing.toJSON())).toBe(text);
    expect(again.drawing.toSVG()).toBe(b.drawing.toSVG());
    expect(again.drawing.paths).toHaveLength(b.drawing.paths.length);
  });
});

describe("the part eraser speed", () => {
  const WARM_UP = 10;
  const MOVES = 100;

  function measure(name: string, b: Board, from: Xy, point: (i: number) => Xy): void {
    const { median, p95, report } = bestOfRounds("shapes", 3, MOVE_LIMITS, () => {
      b.down(from);
      const times: number[] = [];
      for (let i = 1; i <= WARM_UP + MOVES; i++) {
        const t = performance.now();
        b.move(point(i));
        if (i > WARM_UP) times.push(performance.now() - t);
      }
      b.drawing.cancel();
      return times;
    });
    console.log(`${name}: ${report}`);
    expect(p95).toBeLessThan(MOVE_LIMITS.p95);
    expect(median).toBeLessThan(MOVE_LIMITS.median);
  }

  function dragAll(b: Board, from: Xy, point: (i: number) => Xy): void {
    b.down(from);
    for (let i = 1; i <= WARM_UP + MOVES; i++) b.move(point(i));
    b.up(point(WARM_UP + MOVES));
  }

  it("even when tracing 2000 shapes (a drawing near the limit), a typical move fits in a 16ms frame", () => {
    const b = board(partEraser(4));
    for (let i = 0; i < 2000; i++) {
      const x = (i % 50) * 8;
      const y = Math.floor(i / 50) * 8;
      b.line(`M${x} ${y}L${x + 6} ${y + 3}L${x + 2} ${y + 7}`, { lineWidth: 2 });
    }
    const along = (i: number): Xy => [i * 4, i * 3];
    measure("part eraser move, 2000 shapes", b, [0, 0], along);
    expect(b.drawing.paths).toHaveLength(2000);
    dragAll(b, [0, 0], along);
    expect(b.drawing.paths.length).not.toBe(2000);
  });

  it("a drag over 50 strokes of 300 points each fits in a 16ms frame", () => {
    const b = board(partEraser(4));
    for (let i = 0; i < 50; i++) b.line(wave(100 + i * 8, 2), { lineWidth: 2 });
    const across = (i: number): Xy => [100 + i * 3, 40 + i * 5];
    measure("part eraser move, 50 long strokes", b, [100, 40], across);
    expect(b.drawing.paths).toHaveLength(50);
    dragAll(b, [100, 40], across);
    expect(b.drawing.paths.length).toBeGreaterThanOrEqual(100);
  });
});

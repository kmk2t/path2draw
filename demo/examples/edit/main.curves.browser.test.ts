import { describe, expect, it } from "vitest";
import {
  type Board,
  changedTokens,
  editBoard,
  lettersOf,
  numbersOf,
  path,
  sameD,
  tokensOf,
  type XY,
} from "../../testing/edit-board.ts";
import { absoluteD } from "../../testing/path-d.ts";

const OPEN_STYLE = { strokeStyle: "#111111", lineWidth: 4 };
const curve = (d: string) => path(d, { style: OPEN_STYLE });
/** Path data written in any way, as the absolute commands the shape shows */
const abs = absoluteD;
const joined = (tokens: readonly string[]) => tokens.join("");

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
    const b = editBoard([curve(PEN_WAVE)]);
    const nodes = PEN_WAVE_NODES.map(([x, y]): [number, number] => [x, y]);
    const count = nodes.length;
    expect(count).toBeGreaterThan(12);
    b.tap(nodes[count >> 1] as XY);

    let before = abs(PEN_WAVE);
    for (const k of [count >> 1, 3, count - 4, count >> 1]) {
      const at = nodes[k] as [number, number];
      const [dx, dy] = [17, -23];
      b.drag(at, [at[0] + dx, at[1] + dy]);
      const after = abs(b.d());
      expect(tokensOf(after)).toHaveLength(tokensOf(before).length);
      expect(changedTokens(before, after)).toEqual([k, k + 1]);
      const [ending, starting] = [k, k + 1].map((i) => numbersOf(tokensOf(after)[i] as string));
      const [endingWas, startingWas] = [k, k + 1].map((i) =>
        numbersOf(tokensOf(before)[i] as string),
      );
      // The curve that ends at the point: its second control point and its end move with it. The curve
      // that starts at it: its first control point moves with it, and the rest stays
      [0, 0, dx, dy, dx, dy].forEach((shift, i) => {
        expect(ending?.[i], `${k} ${i}`).toBeCloseTo((endingWas?.[i] as number) + shift, 1);
      });
      [dx, dy, 0, 0, 0, 0].forEach((shift, i) => {
        expect(starting?.[i], `${k + 1} ${i}`).toBeCloseTo((startingWas?.[i] as number) + shift, 1);
      });
      at[0] += dx;
      at[1] += dy;
      before = after;
    }
    expect(lettersOf(before)).toBe(lettersOf(abs(PEN_WAVE)));
  });

  it("one undo gives back the d from before the drag", () => {
    const b = editBoard([curve(PEN_WAVE)]);
    const at = PEN_WAVE_NODES[5] as XY;
    b.tap(at);
    b.drag(at, [at[0] + 30, at[1] + 30]);
    expect(abs(b.d())).not.toBe(abs(PEN_WAVE));
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    sameD(b, PEN_WAVE);
  });
});

describe("editTool: a path of C and Q from add", () => {
  const D = "M100 300C150 100 250 100 300 300Q400 500 500 300Q600 100 700 300Q720 200 760 300";

  it("a drag moves a point of C and Q; the Q that was touched becomes C, the others stay Q", () => {
    const b = editBoard([curve(D)]);
    b.tap([300, 300]);
    b.drag([300, 300], [320, 340]);
    sameD(
      b,
      "M100 300c50 -200 170 -160 220 40c66.67 133.33 113.33 93.33 180 -40q100 -200 200 0q20 -100 60 0",
    );
  });

  it("a Q at the end of a line becomes a C that ends at the new point and keeps the other end", () => {
    const b = editBoard([curve("M100 300Q300 100 500 300")]);
    b.tap([300, 200]);
    b.drag([500, 300], [560, 340]);
    sameD(b, "M100 300c133.33 -133.33 326.67 -93.33 460 40");
  });

  it("a straight part (L) after a curve keeps its end when the point between them moves", () => {
    const b = editBoard([curve("M100 300C150 100 250 100 300 300L400 400L500 300")]);
    b.tap([300, 300]);
    b.drag([300, 300], [320, 340]);
    sameD(b, "M100 300c50 -200 170 -160 220 40l80 60l100 -100");
  });

  it("a double press on a shape of two parts (two M) adds and removes nothing", () => {
    const twoParts = `${D}M100 500C150 450 250 450 300 500`;
    const b = editBoard([curve(twoParts)]);
    b.tap([400, 400]);
    b.pressTwice([300, 300]);
    b.pressTwice([200, 450]);
    sameD(b, twoParts);
    expect(b.drawing.canUndo).toBe(false);
  });
});

describe("editTool: a double press adds and removes a point of a curve", () => {
  const selectedWave = () => {
    const b = editBoard([curve(PEN_WAVE)]);
    b.tap(PEN_WAVE_NODES[4] as XY);
    return b;
  };
  const was = tokensOf(PEN_WAVE);
  // 0.4 of the way along the part from node 7 to node 8
  const ON_PART_7: XY = [566.4, 297.75];

  it("on the line it adds a point that keeps the shape, and changes only the part it split", () => {
    const b = selectedWave();
    const k = 7;
    b.pressTwice(ON_PART_7);
    // The part "c33.22 -34.17 68.33 -101.78 109.25 -122.91", split in two at 0.4 of the way
    sameD(
      b,
      joined([
        ...was.slice(0, k + 1),
        "c13.29 -13.67 26.88 -32.69 41.02 -51.94",
        "c21.22 -28.88 43.68 -58.29 68.23 -70.97",
        ...was.slice(k + 2),
      ]),
    );
    expect(b.isMoved()).toBe(false);
  });

  it("the point it adds is the chosen one: its control points show and a drag moves one of them", () => {
    const b = selectedWave();
    const k = 7;
    b.pressTwice(ON_PART_7);
    const before = abs(b.d());
    expect(b.chosenHandleAt(566.4, 297.75)).toBe(true);
    // The second control point of the part that ends at the new point: (525.38 + 26.88, 349.69 - 32.69)
    const control: XY = [552.26, 317];
    b.drag(control, [control[0], control[1] + 30]);
    expect(b.isMoved()).toBe(false);
    expect(changedTokens(before, abs(b.d()))).toEqual([k + 1, k + 2]);
  });

  it("on a straight part (l) it adds a point and both halves stay straight", () => {
    const b = editBoard([curve("M100 300C150 100 250 100 300 300L500 300")]);
    b.tap([400, 300]);
    b.pressTwice([420, 300]);
    sameD(b, "M100 300c50 -200 150 -200 200 0l120 0l80 0");
  });

  it("on a node it removes that point and the two parts beside it become one c", () => {
    const b = selectedWave();
    const k = 8;
    b.pressTwice(PEN_WAVE_NODES[k] as XY);
    // One c from node 7 to node 9
    sameD(
      b,
      joined([
        ...was.slice(0, k),
        "c46.28 -47.61 80.77 -146.27 160.69 -123.32",
        ...was.slice(k + 2),
      ]),
    );
    expect(lettersOf(b.d())).toBe(lettersOf(abs(PEN_WAVE)).slice(0, -1));
  });

  it("the two parts are joined with the outer control points kept in direction", () => {
    const b = editBoard([curve("M100 300C150 100 250 100 300 300C350 500 450 500 500 300")]);
    b.tap([100, 300]);
    b.pressTwice([300, 300]);
    // The first control point is on the line of slope -4 from (100, 300), the second on the one
    // from (500, 300)
    sameD(b, "M100 300c120.15 -480.61 279.85 480.61 400 0");
  });

  it("the end of an open line goes with its part; a line of 2 points keeps both", () => {
    const three = "M100 300C150 100 250 100 300 300C350 500 450 500 500 300";
    const b = editBoard([curve(three)]);
    b.tap([100, 300]);
    b.pressTwice([500, 300]);
    sameD(b, "M100 300c50 -200 150 -200 200 0");
    b.pressTwice([300, 300]);
    b.pressTwice([100, 300]);
    sameD(b, "M100 300c50 -200 150 -200 200 0");
    b.drawing.undo();
    sameD(b, three);
  });

  it("the first point of an open line is removed with its part, and M moves to the next point", () => {
    const b = editBoard([curve("M100 300C150 100 250 100 300 300C350 500 450 500 500 300")]);
    b.tap([300, 300]);
    b.pressTwice([100, 300]);
    sameD(b, "M300 300c50 200 150 200 200 0");
  });

  describe("a closed curve", () => {
    const FOUR =
      "M100 100C150 50 250 50 300 100C350 150 350 250 300 300C250 350 150 350 100 300C50 250 50 150 100 100z";
    const THREE = "M100 100C150 50 250 50 300 100C300 200 250 250 200 300C150 250 100 200 100 100z";

    it("a point is removed, including the first one (M moves), until 3 are left", () => {
      const b = editBoard([curve(FOUR)]);
      b.tap([300, 100]);
      b.pressTwice([100, 100]);
      expect(lettersOf(b.d())).toBe("MCCCZ");
      sameD(
        b,
        "M300 100c50 50 50 150 0 200c-50 50 -150 50 -200 0c-127.16 -127.16 72.84 -327.16 200 -200z",
      );
      const after = abs(b.d());
      b.pressTwice([300, 300]);
      expect(abs(b.d())).toBe(after);
    });

    it("a closed shape of 3 points keeps all of them, and a point can be added", () => {
      const b = editBoard([curve(THREE)]);
      b.tap([300, 100]);
      b.pressTwice([300, 100]);
      b.pressTwice([200, 300]);
      sameD(b, THREE);
      // Halfway along the part from (200, 300) back to (100, 100)
      b.pressTwice([131.25, 218.75]);
      expect(lettersOf(b.d())).toBe("MCCCCZ");
    });

    it("the last point at the first point is one handle: M and the end of the last c move together", () => {
      const b = editBoard([curve("M300 200c100 0 100 200 0 200c-100 0 -100 -200 0 -200z")]);
      b.tap([300, 200]);
      b.drag([300, 200], [330, 170]);
      sameD(b, "M330 170c100 0 70 230 -30 230c-100 0 -70 -230 30 -230z");
    });
  });
});

describe("editTool: the control points of the chosen node or segment", () => {
  const WAVE_D =
    "M40 300C75 100 145 100 180 300C215 500 285 500 320 300C355 100 425 100 460 300C495 500 565 500 600 300C635 100 705 100 740 300";
  // WAVE_D as editTool writes it
  const WAVE_WRITTEN =
    "M40 300c35 -200 105 -200 140 0c35 200 105 200 140 0c35 -200 105 -200 140 0c35 200 105 200 140 0c35 -200 105 -200 140 0";
  const nodeOfWave = (k: number): XY => [40 + 140 * k, 300];
  const selectedShape = (d: string) => editBoard([curve(d)]);
  /** WAVE_WRITTEN with some of its commands replaced */
  const waveWith = (replaced: Record<number, string>) =>
    joined(tokensOf(WAVE_WRITTEN).map((t, i) => replaced[i] ?? t));
  const changedFromWave = (b: Board) => changedTokens(abs(WAVE_WRITTEN), abs(b.d()));

  it("a node in the middle shows 4 control points, an end node 2, and nothing is shown before", () => {
    const b = selectedShape(WAVE_D);
    b.tap(nodeOfWave(2));
    expect(b.handleCounts()).toEqual({ nodes: 6, controls: 0 });
    b.tap(nodeOfWave(2));
    expect(b.handleCounts()).toEqual({ nodes: 6, controls: 4 });
    b.tap(nodeOfWave(0));
    expect(b.handleCounts()).toEqual({ nodes: 6, controls: 2 });
    b.tap(nodeOfWave(5));
    expect(b.handleCounts()).toEqual({ nodes: 6, controls: 2 });
  });

  it("a press on nothing clears the node and the controls", () => {
    const b = selectedShape(WAVE_D);
    b.tap(nodeOfWave(2));
    b.tap(nodeOfWave(2));
    b.tap([400, 560]);
    expect(b.handleCounts()).toEqual({ nodes: 0, controls: 0 });
    b.tap(nodeOfWave(2));
    expect(b.handleCounts().controls).toBe(0);
  });

  it("a press on the line of the selected shape (not the first press) chooses the nearest segment", () => {
    const b = selectedShape(WAVE_D);
    // Halfway along segment 3
    const on: XY = [530, 450];
    b.tap(on);
    expect(b.handleCounts().controls).toBe(0);
    b.tap(on);
    expect(b.handleCounts().controls).toBe(2);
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
      expect(changedFromWave(b)).toEqual([k, k + 1]);
      // It moved 30 left and 25 down; the first control point after node 2 is on the other side
      // of the node on the same line, as far from it as before (35 · √(1 + (200/35)²) = 203.04)
      sameD(b, waveWith({ [k]: "c35 200 75 225 140 0", [k + 1]: "c56.35 -195.06 105 -200 140 0" }));
    });

    it("a corner node: the other side does not move", () => {
      const d = "M100 300C150 100 250 100 300 300C300 500 450 500 500 300";
      const b = selectedShape(d);
      b.tap([300, 300]);
      b.tap([300, 300]);
      b.drag([250, 100], [220, 90]);
      expect(
        changedTokens(abs("M100 300c50 -200 150 -200 200 0c0 200 150 200 200 0"), abs(b.d())),
      ).toEqual([1]);
    });

    it("at the same distance, a control point is grabbed before a node", () => {
      const b = selectedShape("M100 300C150 100 250 100 300 300C340 300 440 500 500 300");
      b.tap([300, 300]);
      b.tap([300, 300]);
      b.drag([320, 300], [320, 340]);
      // The node stays at (300, 300); the control point (340, 300) moved to (340, 340)
      sameD(b, "M100 300c50 -200 150 -200 200 0c40 40 140 200 200 0");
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
      expect(changedFromWave(b)).toEqual([k, k + 1, k + 2]);
      // Segment 2 goes through (396, 158) halfway; the nodes stay, and the nodes at its ends stay
      // smooth
      sameD(
        b,
        waveWith({
          [k]: "c35 200 95.03 198 140 0",
          [k + 1]: "c43 -189.33 113 -189.33 140 0",
          [k + 2]: "c28.66 201.01 105 200 140 0",
        }),
      );
    });

    it("a straight part (l) becomes a c when it is bent", () => {
      const b = selectedShape("M100 300L300 300C400 100 500 500 600 300");
      b.tap([200, 300]);
      b.tap([200, 300]);
      expect(b.handleCounts().controls).toBe(0);
      b.drag([200, 300], [200, 330]);
      // A c from (100, 300) to (300, 300) through (200, 330) halfway
      sameD(b, "M100 300c66.67 40 133.33 40 200 0c100 -200 200 200 300 0");
    });

    it("a segment that is not the chosen one moves the whole shape", () => {
      const b = selectedShape(WAVE_D);
      const chosen: XY = [250, 450];
      b.tap(chosen);
      b.tap(chosen);
      const other: XY = [670, 150];
      b.drag(other, [other[0] + 30, other[1] + 20]);
      sameD(b, WAVE_D);
      expect(b.matrix()).toEqual([1, 0, 0, 1, 30, 20]);
    });
  });

  describe("the grab range of a finger", () => {
    const at18CssPx: XY = [nodeOfWave(2)[0] - 18 * 2, 300];

    it("a finger grabs a node 18 px away", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2), { who: "touch" });
      b.drag(at18CssPx, [at18CssPx[0] + 40, at18CssPx[1]], { who: "touch" });
      expect(changedFromWave(b)).toEqual([2, 3]);
      // Node 2 is at (360, 300)
      sameD(b, waveWith({ 2: "c35 200 145 200 180 0", 3: "c35 -200 65 -200 100 0" }));
    });

    it("a mouse does not", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2));
      b.drag(at18CssPx, [at18CssPx[0] + 40, at18CssPx[1]]);
      sameD(b, WAVE_D);
    });

    it("a finger moves nothing before 8 px", () => {
      const b = selectedShape(WAVE_D);
      b.tap(nodeOfWave(2), { who: "touch" });
      b.drag(nodeOfWave(2), [nodeOfWave(2)[0] + 7 * 2, 300], { who: "touch" });
      sameD(b, WAVE_D);
    });
  });
});

describe("editTool: a part of a line of straight parts bends like a part of a curve", () => {
  const OPEN = "M100 100L300 100L300 300L500 300";
  const POLYGON = "M100 100L300 120L280 260L90 240Z";

  it("an open line: a part that is chosen and dragged follows the pointer where it was pressed and becomes a c", () => {
    const b = editBoard([curve(OPEN)]);
    b.tap([200, 100]);
    b.tap([300, 200]);
    sameD(b, OPEN);
    b.drag([300, 200], [360, 220]);
    // The same nodes; the c from (300, 100) to (300, 300) goes through (360, 220) halfway
    sameD(b, "M100 100l200 0c80 93.33 80 160 0 200l200 0");
    b.drawing.undo();
    sameD(b, OPEN);
  });

  it("a part that is not chosen moves the whole line, as on a curve", () => {
    const b = editBoard([curve(OPEN)]);
    b.tap([200, 100]);
    b.drag([300, 200], [360, 220]);
    sameD(b, OPEN);
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 20]);
  });

  it("a closed shape: a side bends, the side that closes it too, and it stays closed", () => {
    const b = editBoard([curve(POLYGON)]);
    b.tap([200, 110]);
    b.tap([200, 110]);
    b.drag([200, 110], [210, 60]);
    // The first side is a c through (210, 60) halfway
    sameD(b, "M100 100c80 -60 146.67 -53.33 200 20l-20 140l-190 -20z");

    b.tap([95, 170]);
    b.drag([95, 170], [40, 175]);
    // The side that closes it is a c back to (100, 100) through (40, 175) halfway, before the z
    sameD(
      b,
      "M100 100c80 -60 146.67 -53.33 200 20l-20 140l-190 -20c-70 -40 -66.67 -86.67 10 -140z",
    );
  });

  it("a point and the side that closes the shape: the point moves, the closing side follows, and nothing else changes", () => {
    const b = editBoard([curve(POLYGON)]);
    b.tap([200, 110]);
    b.drag([90, 240], [70, 280]);
    sameD(b, "M100 100l200 20l-20 140l-210 20z");
  });

  it("a smooth point at the end of the part turns the control point beside it, as on a curve", () => {
    const b = editBoard([curve("M100 300L300 300L500 300")]);
    b.tap([200, 300]);
    b.tap([200, 300]);
    b.drag([200, 300], [200, 240]);
    sameD(b, "M100 300c66.67 -80 133.33 -80 200 0l200 0");
    // The second control point of the c is at (233.33, 220)
    b.drag([233.33, 220], [250, 300]);
    sameD(b, "M100 300c66.67 -80 150 0 200 0l200 0");

    b.tap([400, 300]);
    b.drag([400, 300], [400, 360]);
    // Both parts are c; at (300, 300) the second control point of the first and the first of the
    // second are on one line, on both sides, and the first stays 50 from it
    sameD(b, "M100 300c66.67 -80 167.99 -38.41 200 0c66.67 80 133.33 80 200 0");
  });

  it("a line saved by an earlier version (absolute, 3 decimals) bends", () => {
    const b = editBoard([
      path("M450 300L550 300L500 380Z", {
        style: { fillStyle: "#2a7" },
        transform: [1, 0, 0, 1, 60, 70],
      }),
    ]);
    b.tap([560, 370]);
    b.tap([560, 370]);
    b.drag([560, 370], [560, 420]);
    sameD(b, "M450 300c33.33 66.67 66.67 66.67 100 0l-50 80z");
  });
});

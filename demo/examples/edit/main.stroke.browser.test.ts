// A pen stroke saved by an earlier version is a list of points (the pen of this version writes curves),
// so these tests start from a saved drawing.
import { describe, expect, it } from "vitest";
import {
  type Board,
  bluish,
  editBoard,
  handlePointsOf,
  LINE,
  path,
  sameD,
  stroke,
  wave,
  type XY,
} from "../../testing/edit-board.ts";

const xyOf = (list: readonly number[], i: number): XY => [
  list[i * 2] as number,
  list[i * 2 + 1] as number,
];
const pointsOf = (b: Board, i = 0): number[] => b.saved(i).points as number[];
const pressuresOf = (b: Board, i = 0): number[] => b.saved(i).pressures as number[];
const pressuresFor = (points: readonly number[]) =>
  points.filter((_, i) => i % 2 === 0).map((_, i) => (i % 10) / 10);

describe("editTool: a pen stroke with 200 points", () => {
  const points = wave(200);
  const anchors = handlePointsOf(points, LINE.lineWidth as number);
  const anchorPoint = (k: number) => xyOf(points, anchors[k] as number);
  const strokeBoard = (more: { pressures?: number[] } = {}) => editBoard([stroke(points, more)]);

  it("a tap selects it and shows 40 handles or fewer, and the saved data does not change", () => {
    const b = strokeBoard();
    const before = JSON.stringify(b.drawing.toJSON());
    b.tap(anchorPoint(5));
    expect(b.selected()).toBe(0);
    expect(b.picked).toEqual([b.drawing.selected]);
    expect(anchors.length).toBeLessThanOrEqual(40);
    expect(anchors.length).toBeGreaterThan(5);
    for (let k = 0; k < anchors.length; k++) {
      expect(b.handleAt(...anchorPoint(k)), `${k}`).toBe(true);
    }
    expect(JSON.stringify(b.drawing.toJSON())).toBe(before);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a point of the stroke that is not kept has no handle", () => {
    const b = strokeBoard();
    b.tap(anchorPoint(5));
    const farFromHandles = Array.from({ length: points.length / 2 }, (_, i) =>
      xyOf(points, i),
    ).filter(([x, y]) =>
      anchors.every((_, k) => Math.hypot(x - anchorPoint(k)[0], y - anchorPoint(k)[1]) > 24),
    );
    expect(farFromHandles.length).toBeGreaterThan(0);
    for (const [x, y] of farFromHandles) expect(b.handleAt(x, y)).toBe(false);
  });

  it("moving a handle moves that point and the points up to the handles beside it, in one undo step, and tells onSelect the edited shape", () => {
    const b = strokeBoard();
    const k = Math.floor(anchors.length / 2);
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.drag([x, y], [x + 30, y - 40]);

    const moved = pointsOf(b);
    expect(b.saved().type).toBe("stroke");
    expect(moved).toHaveLength(points.length);
    expect(moved[(anchors[k] as number) * 2]).toBeCloseTo(x + 30, 6);
    expect(moved[(anchors[k] as number) * 2 + 1]).toBeCloseTo(y - 40, 6);
    const [before, after] = [(anchors[k - 1] as number) * 2 + 2, (anchors[k + 1] as number) * 2];
    expect(moved.slice(0, before)).toEqual(points.slice(0, before));
    expect(moved.slice(after)).toEqual(points.slice(after));
    expect(b.saved().style).toEqual(LINE);
    expect(b.drawing.paths).toHaveLength(1);
    expect(b.steps()).toBe(1);
    expect(b.selected()).toBe(0);
    expect(b.picked).toHaveLength(2);
    expect(b.picked.at(-1)).toBe(b.drawing.selected);

    b.drawing.undo();
    expect(pointsOf(b)).toEqual(points);
  });

  it("the handle follows the point while it is dragged, and the line is not written until release", () => {
    const b = strokeBoard();
    const k = Math.floor(anchors.length / 2);
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.down([x, y]);
    b.move([x + 30, y - 40]);
    b.paint();
    expect(bluish(b.pixelAt(x + 30, y - 40))).toBe(true);
    expect(b.handleAt(...anchorPoint(k + 1))).toBe(true);
    expect(pointsOf(b)).toEqual(points);
    expect(b.drawing.active).toBe(true);
    b.up([x + 30, y - 40]);
    expect(b.drawing.active).toBe(false);
    expect(pointsOf(b)).not.toEqual(points);
  });

  it("the pressures stay as they were", () => {
    const pressures = pressuresFor(points);
    const b = strokeBoard({ pressures });
    const saved = pressuresOf(b);
    expect(saved).toHaveLength(points.length / 2);
    const [x, y] = anchorPoint(3);
    b.tap([x, y]);
    b.drag([x, y], [x + 10, y + 10]);
    expect(pointsOf(b)).toHaveLength(points.length);
    expect(pressuresOf(b)).toEqual(saved);
  });

  it("the handles stay the same points after a move, though the points that keep the shape are others now", () => {
    const b = strokeBoard();
    const k = 4;
    const [x, y] = anchorPoint(k);
    b.tap([x, y]);
    b.drag([x, y], [x + 60, y + 50]);
    const once = pointsOf(b);
    expect(handlePointsOf(once, LINE.lineWidth as number)).not.toEqual(anchors);

    for (let j = 0; j < anchors.length; j++) {
      const where = xyOf(once, anchors[j] as number);
      if (j === k) expect(b.chosenHandleAt(...where), `${j}`).toBe(true);
      else expect(b.handleAt(...where), `${j}`).toBe(true);
    }

    const [nx, ny] = anchorPoint(k + 2);
    b.drag([nx, ny], [nx - 20, ny + 30]);
    const twice = pointsOf(b);
    expect(twice).toHaveLength(points.length);
    expect(twice[(anchors[k + 2] as number) * 2]).toBeCloseTo(nx - 20, 6);
    const [before, after] = [(anchors[k + 1] as number) * 2 + 2, (anchors[k + 3] as number) * 2];
    expect(twice.slice(0, before)).toEqual(once.slice(0, before));
    expect(twice.slice(after)).toEqual(once.slice(after));
  });
});

describe("editTool: a short pen stroke", () => {
  it("a stroke whose points all shape it: every point is a handle, and moving one keeps the others", () => {
    const zigzag = Array.from({ length: 12 }, (_, i) => [100 + i * 50, i % 2 ? 200 : 300]).flat();
    const b = editBoard([stroke(zigzag)]);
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
    const b = editBoard([stroke(points)]);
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

    expect(b.steps()).toBe(2);
    b.drawing.undo();
    b.drawing.undo();
    expect(pointsOf(b)).toEqual(points);
  });

  it("a tap (two points at one place) has no handle, and a drag moves it whole", () => {
    const b = editBoard([stroke([200, 200, 200, 200], { pressures: [0.5, 0.5] })]);
    b.tap([200, 200]);
    expect(b.handleAt(200, 200)).toBe(false);
    b.pressTwice([200, 200]);
    expect(b.drawing.canUndo).toBe(false);
    b.drag([200, 200], [260, 240]);
    expect(pointsOf(b)).toEqual([200, 200, 200, 200]);
    expect(b.matrix()).toEqual([1, 0, 0, 1, 60, 40]);
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    expect(b.isMoved()).toBe(false);
  });

  it("a point that was saved twice at the start of a stroke moves as one", () => {
    const b = editBoard([stroke([100, 100, 100, 100, 200, 100, 300, 200])]);
    b.tap([200, 100]);
    b.drag([100, 100], [100, 160]);
    expect(pointsOf(b)).toEqual([100, 160, 100, 160, 200, 100, 300, 200]);
  });

  it("a rotated pen stroke: the point under the pointer follows it", () => {
    const b = editBoard([
      stroke([100, -300, 200, -300, 200, -200], { transform: [0, 1, -1, 0, 0, 0] }),
    ]);
    b.tap([300, 150]);
    b.drag([300, 200], [330, 210]);
    expect(pointsOf(b)).toEqual([100, -300, 210, -330, 200, -200]);
    expect(b.matrix()).toEqual([0, 1, -1, 0, 0, 0]);
  });
});

describe("editTool: a double click on a pen stroke", () => {
  it("a pen stroke of 200 points loses the points between the handles beside it, and their pressures", () => {
    const points = wave(200);
    const pressures = pressuresFor(points);
    const kept = handlePointsOf(points, LINE.lineWidth as number);
    const b = editBoard([stroke(points, { pressures })]);
    const saved = pressuresOf(b);
    expect(saved).toHaveLength(points.length / 2);
    const at = (k: number): XY => xyOf(points, kept[k] as number);
    b.tap(at(3));
    b.pressTwice(at(6));

    const from = (kept[5] as number) + 1;
    const gone = (kept[7] as number) - from;
    expect(pointsOf(b)).toEqual(points.toSpliced(from * 2, gone * 2));
    expect(pressuresOf(b)).toEqual(saved.toSpliced(from, gone));
    expect(b.picked.at(-1)).toBe(b.drawing.selected);
    b.drawing.undo();
    expect(pointsOf(b)).toEqual(points);
    expect(pressuresOf(b)).toEqual(saved);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a pen stroke of 3 points gets 2 and keeps those; a tap keeps its two points at one place", () => {
    const b = editBoard([stroke([100, 100, 300, 200, 500, 100])]);
    b.tap([100, 100]);
    b.pressTwice([300, 200]);
    expect(pointsOf(b)).toEqual([100, 100, 500, 100]);
    b.pressTwice([500, 100]);
    expect(pointsOf(b)).toEqual([100, 100, 500, 100]);

    const dot = editBoard([stroke([200, 200, 200, 200])]);
    dot.tap([200, 200]);
    dot.pressTwice([200, 200]);
    expect(pointsOf(dot)).toEqual([200, 200, 200, 200]);
    expect(dot.drawing.canUndo).toBe(false);
  });

  it("two points saved at one place are one handle and go together", () => {
    const b = editBoard([stroke([100, 100, 100, 100, 300, 200, 500, 100, 600, 300])]);
    b.tap([300, 200]);
    b.pressTwice([100, 100]);
    expect(pointsOf(b)).toEqual([300, 200, 500, 100, 600, 300]);
  });

  it("the new point of a pen stroke is on its line and has the pressure of the point before it", () => {
    const b = editBoard([stroke([100, 100, 300, 110, 500, 100], { pressures: [0.2, 0.4, 0.8] })]);
    const saved = pressuresOf(b);
    expect(saved).toHaveLength(3);
    b.tap([100, 100]);
    b.pressTwice([400, 106]);
    const after = pointsOf(b);
    expect(after).toHaveLength(8);
    expect(after.toSpliced(4, 2)).toEqual([100, 100, 300, 110, 500, 100]);
    expect(after[4]).toBeCloseTo(400, 0);
    expect(Math.abs((after[5] as number) - 106)).toBeLessThan(2);
    expect(pressuresOf(b)).toEqual([saved[0], saved[1], saved[1], saved[2]]);
  });

  it("a pen stroke takes points however many it has, and each new point is a handle", () => {
    const b = editBoard([stroke([100, 100, 500, 100])]);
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

  it("a drawing with points added and removed writes its shapes in the same format", () => {
    const points = wave(200);
    const kept = handlePointsOf(points, LINE.lineWidth as number);
    const b = editBoard([
      stroke(points),
      path("M100 40L300 60L280 120L90 110Z"),
      path("M400 40L600 40L600 140"),
    ]);
    b.tap(xyOf(points, 0));
    b.pressTwice(xyOf(points, kept[4] as number));
    b.tap([200, 50]);
    b.pressTwice([300, 60]);
    b.tap([500, 40]);
    b.pressTwice([500, 40]);

    sameD(b, "M100 40l180 80l-190 -10z", 1);
    sameD(b, "M400 40l100 0l100 0l0 100", 2);
    expect(pointsOf(b)).toHaveLength(
      points.length - ((kept[5] as number) - (kept[3] as number) - 1) * 2,
    );
    expect(Object.keys(b.saved()).sort()).toEqual(["id", "points", "style", "type", "z"]);
    expect(b.steps()).toBe(3);
  });
});

describe("editTool: a pen stroke saved by an earlier version keeps its points", () => {
  it("a pen stroke with its first point saved twice, and a moved triangle saved with 3 decimals, can be edited", () => {
    const b = editBoard([
      stroke([100, 100, 100, 100, 140, 130, 200, 120, 260, 160], {
        pressures: [0.2, 0.2, 0.45, 0.7, 0.85],
      }),
      path("M450 300L550 300L500 380Z", {
        style: { fillStyle: "#2a7" },
        transform: [1, 0, 0, 1, 60, 70],
      }),
    ]);
    expect(pointsOf(b)).toEqual([100, 100, 100, 100, 140, 130, 200, 120, 260, 160]);

    b.tap([200, 120]);
    b.drag([140, 130], [160, 150]);
    expect(pointsOf(b)).toEqual([100, 100, 100, 100, 160, 150, 200, 120, 260, 160]);
    expect(pressuresOf(b)).toHaveLength(5);

    expect(b.matrix(1)).toEqual([1, 0, 0, 1, 60, 70]);
    b.tap([560, 370]);
    b.drag([510, 370], [490, 380]);
    sameD(b, "M430 310l120 -10l-50 80z", 1);
    expect(b.matrix(1)).toEqual([1, 0, 0, 1, 60, 70]);
    expect(b.drawing.paths).toHaveLength(2);
  });
});

describe("editTool: a hand-drawn pen stroke saved by an earlier version keeps its points", () => {
  // A wave of 140 points with a little noise, as a hand draws it
  let seed = 7;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return (seed / 4294967296 - 0.5) * 3;
  };
  const points = wave(140).map((n) => n + noise());
  const count = points.length / 2;
  const pressures = Array.from({ length: count }, (_, i) => (i % 10) / 10);
  const handles = handlePointsOf(points, LINE.lineWidth as number);
  const GRAB_RANGE = 12 * 2;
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
    for (let i = from; i < to; i++) expect(xyOf(after, i), `point ${i}`).toEqual(xyOf(before, i));
  };
  const withPressures = () => editBoard([stroke(points, { pressures })]);

  it("the stroke has more than 60 points and its handles are some of them", () => {
    expect(count).toBeGreaterThan(60);
    expect(handles.length).toBeGreaterThan(10);
    expect(handles.length).toBeLessThanOrEqual(40);
  });

  it("a drag on a handle moves the points between the handles before and after it, and no other point", () => {
    const b = withPressures();
    const saved = pointsOf(b);
    const savedPressures = pressuresOf(b);
    expect(savedPressures).toHaveLength(count);
    const k = handles.length >> 1;
    const [before, self, after] = [handles[k - 1], handles[k], handles[k + 1]] as number[];
    const at = xyOf(saved, self as number);
    b.tap(at);
    b.drag(at, [at[0] + 17, at[1] - 23]);

    const after2 = pointsOf(b);
    expect(b.saved().type).toBe("stroke");
    expect(after2).toHaveLength(points.length);
    expect(pressuresOf(b)).toEqual(savedPressures);
    expectTheSame(after2, saved, 0, (before as number) + 1);
    expectTheSame(after2, saved, after as number, count);
    const [x, y] = xyOf(after2, self as number);
    expect(x).toBeCloseTo(at[0] + 17, 6);
    expect(y).toBeCloseTo(at[1] - 23, 6);
    for (let i = (before as number) + 1; i < (after as number); i++) {
      const share = (xyOf(after2, i)[0] - xyOf(saved, i)[0]) / 17;
      expect(share, `point ${i}`).toBeGreaterThan(0);
      expect(share, `point ${i}`).toBeLessThanOrEqual(1);
      expect(xyOf(after2, i)[1] - xyOf(saved, i)[1]).toBeCloseTo(-23 * share, 6);
    }

    expect(b.steps()).toBe(1);
    b.drawing.undo();
    expect(pointsOf(b)).toEqual(saved);
    expect(pressuresOf(b)).toEqual(savedPressures);
  });

  it("a drag on the chosen part bends it: the pressed point moves 10 units, and its two handles stay", () => {
    const b = withPressures();
    const saved = pointsOf(b);
    const { from, to } = theLongestPart;
    const middle = theMiddleOf(theLongestPart);
    const spot = xyOf(saved, middle);
    for (const handle of [from, to]) {
      const [hx, hy] = xyOf(saved, handle);
      expect(Math.hypot(hx - spot[0], hy - spot[1])).toBeGreaterThan(GRAB_RANGE);
    }
    b.tap(xyOf(saved, from));
    b.tap(spot);
    b.drag(spot, [spot[0], spot[1] + 10]);

    const after = pointsOf(b);
    expect(b.saved().type).toBe("stroke");
    expect(b.isMoved()).toBe(false);
    const [x, y] = xyOf(after, middle);
    expect(Math.abs(x - spot[0])).toBeLessThan(0.05);
    expect(Math.abs(y - (spot[1] + 10))).toBeLessThan(0.05);
    expectTheSame(after, saved, 0, from + 1);
    expectTheSame(after, saved, to, count);
    for (let i = from + 1; i < to; i++) {
      expect(xyOf(after, i)[1], `point ${i}`).toBeGreaterThan(xyOf(saved, i)[1]);
    }

    b.drawing.undo();
    expect(pointsOf(b)).toEqual(saved);
  });

  it("a double press on the line adds a point there between the two points beside it, and it is a handle", () => {
    const b = withPressures();
    const saved = pointsOf(b);
    const savedPressures = pressuresOf(b);
    expect(savedPressures).toHaveLength(count);
    const { from, to } = theLongestPart;
    const i = theMiddleOf(theLongestPart);
    const [ax, ay] = xyOf(saved, i);
    const [bx, by] = xyOf(saved, i + 1);
    const pressed: XY = [(ax + bx) / 2, (ay + by) / 2];
    b.tap(xyOf(saved, from));
    b.pressTwice(pressed);

    const added = pointsOf(b);
    expect(b.saved().type).toBe("stroke");
    expect(added).toHaveLength(saved.length + 2);
    expect(added.toSpliced(i * 2 + 2, 2)).toEqual(saved);
    const at = xyOf(added, i + 1);
    expect(Math.hypot(at[0] - pressed[0], at[1] - pressed[1])).toBeLessThan(1);
    expect(pressuresOf(b)).toEqual(savedPressures.toSpliced(i + 1, 0, savedPressures[i] as number));

    b.drag(at, [at[0] + 12, at[1] + 9]);
    const moved = pointsOf(b);
    expect(xyOf(moved, i + 1)[0]).toBeCloseTo(at[0] + 12, 6);
    expect(xyOf(moved, i + 1)[1]).toBeCloseTo(at[1] + 9, 6);
    expectTheSame(moved, added, 0, from + 1);
    expectTheSame(moved, added, to + 1, count + 1);

    b.drawing.undo();
    b.drawing.undo();
    expect(pointsOf(b)).toEqual(saved);
    expect(pressuresOf(b)).toEqual(savedPressures);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a double press on a handle removes the points between the handles before and after it", () => {
    const b = withPressures();
    const saved = pointsOf(b);
    const savedPressures = pressuresOf(b);
    expect(savedPressures).toHaveLength(count);
    const k = handles.length >> 1;
    const [before, after] = [handles[k - 1], handles[k + 1]] as number[];
    b.tap(xyOf(saved, handles[0] as number));
    b.pressTwice(xyOf(saved, handles[k] as number));

    const gone = (after as number) - (before as number) - 1;
    expect(b.saved().type).toBe("stroke");
    expect(pointsOf(b)).toEqual(saved.toSpliced(((before as number) + 1) * 2, gone * 2));
    expect(pressuresOf(b)).toEqual(savedPressures.toSpliced((before as number) + 1, gone));

    b.drawing.undo();
    expect(pointsOf(b)).toEqual(saved);
    expect(pressuresOf(b)).toEqual(savedPressures);
    expect(b.drawing.canUndo).toBe(false);
  });
});

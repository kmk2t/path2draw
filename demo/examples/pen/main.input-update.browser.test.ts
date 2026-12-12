import {
  type DrawingData,
  isValidationError,
  moveTool,
  type PathStyle,
  penTool,
  shapeTool,
} from "path2draw";
import { describe, expect, it } from "vitest";
import {
  BLUE,
  type Board,
  board,
  boxOf,
  catches,
  IDENTITY,
  NOTHING,
  numbers,
  numbersIn,
  pen,
  RED,
  saved,
  undoAll,
  undoSteps,
} from "../../testing/pen-input.ts";

const SQUARE = "M100 100L300 100L300 300L100 300Z";
const TRIANGLE = "M100 100L300 100L200 300Z";

/** A board that starts from saved data: what a drawing of an earlier version, or a hand-written one, holds */
function boardWith(...shapes: Record<string, unknown>[]): Board {
  const data = {
    schema: 1,
    width: 800,
    height: 600,
    shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
  } as DrawingData;
  return board({ data });
}

describe("drawing.get", () => {
  function setup() {
    const b = board();
    const square = b.drawing.add(SQUARE, { strokeStyle: "#111", lineWidth: 4 });
    return { ...b, square };
  }

  it("gives the path data, the style, the transform and the flags of a shape in one object", () => {
    const { drawing, square } = setup();
    const shape = drawing.get(square);
    expect(shape).toEqual({
      d: SQUARE,
      style: { strokeStyle: "#111", lineWidth: 4 },
      transform: new DOMMatrix(),
      bounds: new DOMRectReadOnly(100, 100, 200, 200),
      hidden: false,
      locked: false,
    });
    expect(shape?.transform).toBeInstanceOf(DOMMatrix);
  });

  describe("bounds", () => {
    it("is the box of the curve as drawn: moved and scaled with the transform", () => {
      const { drawing, square } = setup();
      expect(drawing.get(square)?.bounds).toBeInstanceOf(DOMRectReadOnly);
      expect(boxOf(drawing, square)).toEqual([100, 100, 200, 200]);
      drawing.update(square, { transform: { a: 2, d: 2, e: 10, f: -20 } });
      expect(boxOf(drawing, square)).toEqual([210, 180, 400, 400]);
    });

    it("follows the curve, not the control points, and leaves out the width of the line", () => {
      const { drawing } = setup();
      const curve = drawing.add("M0 0C0 100 100 100 100 0", { strokeStyle: "#111", lineWidth: 40 });
      const arc = drawing.add("M0 50A50 50 0 0 1 100 50", { strokeStyle: "#111", lineWidth: 40 });
      expect(boxOf(drawing, curve)).toEqual([0, 0, 100, 75]);
      expect(boxOf(drawing, arc)?.map((n) => Math.round(n * 100) / 100)).toEqual([0, 0, 100, 50]);
    });

    it("is a box without a width for a vertical line, and without a height for a horizontal line", () => {
      const { drawing } = setup();
      expect(boxOf(drawing, drawing.add("M10 20L10 80", { strokeStyle: "#111" }))).toEqual([
        10, 20, 0, 60,
      ]);
      expect(boxOf(drawing, drawing.add("M10 20L90 20", { strokeStyle: "#111" }))).toEqual([
        10, 20, 80, 0,
      ]);
    });

    it("is null for a shape that draws nothing", () => {
      const { drawing } = setup();
      const empty = drawing.add("M10 10", { strokeStyle: "#111" });
      expect(drawing.get(empty)?.bounds).toBeNull();
    });

    it("is there for a pen stroke saved by an earlier version, along its points", () => {
      const { drawing } = boardWith({
        id: "pen",
        type: "stroke",
        z: "a1",
        points: [10, 10, 50, 40, 90, 10],
        style: { strokeStyle: "#c33", lineWidth: 5 },
      });
      const [stroke] = drawing.paths as [Path2D];
      const bounds = drawing.get(stroke)?.bounds;
      expect(bounds?.x).toBeCloseTo(10, 0);
      expect(bounds?.y).toBeCloseTo(10, 0);
      expect(bounds?.width).toBeCloseTo(80, 0);
      expect(bounds?.height).toBeGreaterThan(10);
      expect(bounds?.height).toBeLessThan(40);
    });

    it("is a copy: changing it does not change the shape", () => {
      const { drawing, square } = setup();
      expect(drawing.get(square)?.bounds).not.toBe(drawing.get(square)?.bounds);
    });
  });

  it("gives copies: changing what it returned does not change the shape", () => {
    const { drawing, square } = setup();
    const first = drawing.get(square);
    if (!first) throw new Error("the square is in the drawing");
    first.style.strokeStyle = "#f00";
    first.transform.translateSelf(50, 0);
    Object.assign(first, { hidden: true });
    expect(drawing.get(square)).toMatchObject({
      style: { strokeStyle: "#111", lineWidth: 4 },
      hidden: false,
    });
    expect(drawing.get(square)?.transform.e).toBe(0);
    expect(drawing.get(square)).not.toBe(drawing.get(square));
  });

  it("is undefined for a Path2D that is not in the drawing", () => {
    const { drawing, square } = setup();
    expect(drawing.get(new Path2D(SQUARE))).toBeUndefined();
    drawing.remove(square);
    expect(drawing.get(square)).toBeUndefined();
  });
});

describe("drawing.update", () => {
  function setup() {
    const b = board();
    const square = b.drawing.add(SQUARE, { strokeStyle: "#111", lineWidth: 4 });
    return { ...b, square, changes: () => b.changes.length };
  }

  it("changes the style, the place and the flags in one call, as one undo step and one change event", () => {
    const { drawing, square, changes } = setup();
    const before = changes();

    const result = drawing.update(square, {
      style: { strokeStyle: "#e03131" },
      transform: { a: 2, d: 2, e: 10, f: 20 },
      locked: true,
    });

    expect(result).toBe(square);
    expect(drawing.get(square)).toMatchObject({
      style: { strokeStyle: "#e03131", lineWidth: 4 },
      hidden: false,
      locked: true,
    });
    const m = drawing.get(square)?.transform;
    expect([m?.a, m?.d, m?.e, m?.f]).toEqual([2, 2, 10, 20]);
    expect(changes() - before).toBe(1);
    expect(undoSteps(drawing)).toBe(2);

    drawing.undo();
    expect(drawing.get(square)).toMatchObject({
      style: { strokeStyle: "#111", lineWidth: 4 },
      locked: false,
    });
    expect(drawing.get(square)?.transform.isIdentity).toBe(true);
  });

  it("gives new geometry a new Path2D, and the style and the transform of the same call apply to it", () => {
    const { drawing, square, changes } = setup();
    drawing.update(square, { transform: { a: 2, d: 2, e: 0, f: 0 }, hidden: true });
    const before = changes();

    const next = drawing.update(square, {
      shape: TRIANGLE,
      style: { fillStyle: "#36c" },
      transform: { a: 1, d: 1, e: 5, f: 0 },
    });

    expect(next).toBeInstanceOf(Path2D);
    expect(next).not.toBe(square);
    expect(drawing.paths).toEqual([next]);
    expect(drawing.get(square)).toBeUndefined();
    const shape = drawing.get(next as Path2D);
    expect(shape).toMatchObject({
      style: { strokeStyle: "#111", lineWidth: 8, fillStyle: "#36c" },
      hidden: true,
      locked: false,
    });
    expect([shape?.transform.a, shape?.transform.e]).toEqual([1, 5]);
    expect(shape?.d).toBe("M105 100L305 100L205 300Z");
    expect(changes() - before).toBe(1);
    expect(undoSteps(drawing)).toBe(3);

    drawing.undo();
    expect(drawing.paths).toEqual([square]);
  });

  it("does nothing for what the shape already has: no undo step, no change event, the same Path2D", () => {
    const { drawing, square, changes } = setup();
    const before = changes();
    expect(
      drawing.update(square, {
        shape: SQUARE,
        style: { strokeStyle: "#111" },
        transform: new DOMMatrix(),
        hidden: false,
        locked: false,
      }),
    ).toBe(square);
    expect(drawing.update(square, {})).toBe(square);
    expect(changes()).toBe(before);
    expect(undoSteps(drawing)).toBe(1);
  });

  it("writes nothing when one of the changes is wrong, also not the ones that are right", () => {
    const { drawing, square, changes } = setup();
    const before = changes();
    const wrong = [
      () => drawing.update(square, { locked: true, style: { lineWidth: -1 } }),
      () => drawing.update(square, { locked: true, shape: "M0 0 X" }),
      () => drawing.update(square, { locked: true, transform: { a: 2, d: 3 } }),
      () => drawing.update(square, { locked: true, shape: 5 as unknown as string }),
    ];
    const errors = wrong.map(catches);
    expect(errors.map((e) => isValidationError(e))).toEqual([true, true, false, false]);
    expect(errors[2]).toBeInstanceOf(RangeError);
    expect((errors[2] as Error).message).toContain("drawing.update:");
    expect(errors[3]).toBeInstanceOf(TypeError);
    expect((errors[3] as Error).message).toContain("drawing.update:");
    expect(drawing.get(square)).toMatchObject({ locked: false, style: { lineWidth: 4 } });
    expect(changes()).toBe(before);
  });

  it("is undefined, with nothing written, for a Path2D that is not in the drawing", () => {
    const { drawing, changes } = setup();
    const before = changes();
    expect(drawing.update(new Path2D(SQUARE), { hidden: true, shape: TRIANGLE })).toBeUndefined();
    expect(changes()).toBe(before);
  });
});

describe("drawing.get().d", () => {
  it("gives the path data of an unmoved shape in absolute commands with at most 2 decimals", () => {
    const { drawing } = board();
    const line = drawing.add("m10 20 l 30.12345 40");
    expect(drawing.get(line)?.d).toBe("M10 20L40.12 60");
  });

  it("gives the numbers where the shape is now, after a move", () => {
    const b = board({ tool: moveTool() });
    const square = b.drawing.add(SQUARE, { fillStyle: "#36c" });
    b.drag([200, 200], [300, 250]);
    expect(b.drawing.get(square)?.transform.e).toBe(100);
    expect(b.drawing.get(square)?.transform.f).toBe(50);
    expect(b.drawing.get(square)?.d).toBe("M200 150L400 150L400 350L200 350Z");
  });

  it("gives the numbers where a resized shape is", () => {
    const { drawing } = board();
    const path = drawing.add("M10 10L20 10L20 30Z", { fillStyle: "#36c" });
    drawing.update(path, { transform: { a: 2, d: 2, e: 5, f: 7 } });
    expect(drawing.get(path)?.d).toBe("M25 27L45 27L45 67Z");
  });

  it("gives the curve of a pen stroke saved by an earlier version", () => {
    const { drawing } = boardWith({
      type: "stroke",
      id: "s1",
      z: "a1",
      points: [10, 10, 50, 40, 90, 10],
      style: { strokeStyle: "#000" },
    });
    const d = drawing.get(drawing.paths[0] as Path2D)?.d;
    expect(d).toMatch(/^M10 10C/);
    expect(d).toMatch(/90 10$/);
    for (const number of d?.match(/-?\d+(\.\d+)?/g) ?? []) {
      expect(number.split(".")[1]?.length ?? 0).toBeLessThanOrEqual(2);
    }
  });

  it("gives at most 2 decimals for a line the pen tool drew", () => {
    const b = board({ tool: penTool() });
    b.stroke([
      [100.123, 100.456],
      [200.789, 150.321],
      [300.5, 100.5],
    ]);
    const d = b.drawing.get(b.drawing.paths[0] as Path2D)?.d;
    expect(d).toMatch(/^M/);
    for (const n of numbersIn(d)) expect(Math.round(n * 100) / 100).toBeCloseTo(n, 10);
  });

  it("is undefined for a Path2D that is not in the drawing", () => {
    const { drawing } = board();
    const square = drawing.add(SQUARE);
    expect(drawing.get(new Path2D(SQUARE))?.d).toBeUndefined();
    drawing.remove(square);
    expect(drawing.get(square)?.d).toBeUndefined();
  });
});

describe("drawing.update({ shape })", () => {
  it("is one undo step, and undo gives back the old Path2D", () => {
    const { drawing } = board();
    const square = drawing.add(SQUARE, { fillStyle: "#36c" });
    const next = drawing.update(square, { shape: "M10 10L200 40" });
    expect(next).toBeInstanceOf(Path2D);
    expect(next).not.toBe(square);
    expect(drawing.paths).toEqual([next]);
    expect(drawing.get(next as Path2D)?.d).toBe("M10 10L200 40");

    drawing.undo();
    expect(drawing.paths[0]).toBe(square);
    expect(drawing.get(square)?.d).toBe("M100 100L300 100L300 300L100 300Z");
    drawing.redo();
    expect(drawing.get(drawing.paths[0] as Path2D)?.d).toBe("M10 10L200 40");
    expect(undoAll(drawing)).toBe(2);
  });

  it("keeps the place in paths, the style and the flags", () => {
    const { drawing } = board();
    const bottom = drawing.add("M0 0L10 10", { strokeStyle: "#111" });
    const middle = drawing.add(SQUARE, {
      fillStyle: "#36c",
      strokeStyle: "#c33",
      lineWidth: 4,
      lineDash: [5, 2],
    });
    const top = drawing.add("M50 50L60 60", { strokeStyle: "#222" });
    drawing.update(middle, { locked: true });
    const style = drawing.get(middle)?.style;

    const next = drawing.update(middle, { shape: "M10 10L200 40" }) as Path2D;
    expect(drawing.paths).toEqual([bottom, next, top]);
    expect(drawing.get(next)?.style).toEqual(style);
    expect(drawing.get(next)).toMatchObject({ hidden: false, locked: true });

    drawing.update(next, { locked: false, hidden: true });
    const again = drawing.update(next, { shape: "M0 0L5 5" }) as Path2D;
    expect(drawing.get(again)).toMatchObject({ hidden: true, locked: false });
    expect(drawing.paths).toEqual([bottom, again, top]);
  });

  it("takes a function that draws, as add does", () => {
    const { drawing } = board();
    const square = drawing.add(SQUARE);
    const next = drawing.update(square, {
      shape: (p) => {
        p.moveTo(1, 2);
        p.lineTo(3, 4);
      },
    }) as Path2D;
    expect(drawing.get(next)?.d).toBe("M1 2L3 4");
  });

  it("clears the move: the shape is where it was drawn, and the new numbers say where it is", () => {
    const b = board({ tool: moveTool() });
    const square = b.drawing.add(SQUARE, { fillStyle: "#36c" });
    b.drag([200, 200], [300, 250]);
    const next = b.drawing.update(square, { shape: "M0 0L50 0L50 50Z" }) as Path2D;
    expect(b.drawing.get(next)?.transform.isIdentity).toBe(true);
    expect(b.drawing.get(next)?.d).toBe("M0 0L50 0L50 50Z");
  });

  it("keeps the look of a resized shape: the scale goes into lineWidth and lineDash", () => {
    const { drawing } = board();
    const path = drawing.add("M10 10L20 10L20 30Z", {
      strokeStyle: "#c33",
      lineWidth: 3,
      lineDash: [4, 2],
      lineDashOffset: 1,
    });
    drawing.update(path, { transform: { a: 2, d: 2, e: 5, f: 7 } });
    const next = drawing.update(path, { shape: "M25 27L45 27L45 68Z" }) as Path2D;
    expect(drawing.get(next)?.style).toEqual({
      strokeStyle: "#c33",
      lineWidth: 6,
      lineDash: [8, 4],
      lineDashOffset: 2,
    });
    expect(drawing.get(next)?.transform.isIdentity).toBe(true);
  });

  it("uses the default width 1 for a resized shape that has a strokeStyle but no lineWidth", () => {
    const { drawing } = board();
    const path = drawing.add("M0 0L10 10", { strokeStyle: "#000" });
    drawing.update(path, { transform: { a: 3, d: 3 } });
    const next = drawing.update(path, { shape: "M0 0L30 31" }) as Path2D;
    expect(drawing.get(next)?.style).toEqual({ strokeStyle: "#000", lineWidth: 3 });
  });

  it("does not add a lineWidth to a shape that is only filled", () => {
    const { drawing } = board();
    const path = drawing.add("M0 0L10 0L10 10Z", { fillStyle: "#000" });
    drawing.update(path, { transform: { a: 3, d: 3 } });
    const next = drawing.update(path, { shape: "M0 0L30 0L30 31Z" }) as Path2D;
    expect(drawing.get(next)?.style).toEqual({ fillStyle: "#000" });
  });

  it("makes a pen stroke a path: the pressure is gone, the style stays", () => {
    const { drawing } = boardWith({
      type: "stroke",
      id: "s1",
      z: "a1",
      points: [10, 10, 50, 40, 90, 10],
      pressures: [0.2, 0.9, 0.4],
      style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
    });
    const stroke = drawing.paths[0] as Path2D;
    const next = drawing.update(stroke, { shape: "M10 10L90 10" }) as Path2D;
    const [shape] = Object.values(saved(drawing).shapes);
    expect(shape).toMatchObject({
      type: "path",
      d: "M10 10L90 10",
      style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
    });
    expect(shape).not.toHaveProperty("pressures");
    expect(shape).not.toHaveProperty("points");
    expect(drawing.paths).toEqual([next]);

    drawing.undo();
    expect(drawing.paths[0]).toBe(stroke);
    expect(Object.values(saved(drawing).shapes)[0]).toMatchObject({
      type: "stroke",
      pressures: [0.2, 0.9, 0.4],
    });
  });

  it("makes the selected shape the new Path2D, with a select event", () => {
    const { drawing, selects } = board();
    const square = drawing.add(SQUARE, { fillStyle: "#36c" });
    drawing.select(square);
    selects.length = 0;

    const next = drawing.update(square, { shape: "M0 0L9 9" }) as Path2D;
    expect(drawing.selected).toBe(next);
    expect(selects).toEqual([next]);
  });

  it("does nothing for the same path data: no undo step, no change event", () => {
    const { drawing, changes } = board();
    const square = drawing.add(SQUARE, { fillStyle: "#36c" });
    const line = drawing.add("m 10 20 l 5 5");
    changes.length = 0;
    const before = JSON.stringify(drawing);

    expect(drawing.update(square, { shape: SQUARE })).toBe(square);
    expect(drawing.update(square, { shape: drawing.get(square)?.d as string })).toBe(square);
    expect(drawing.update(line, { shape: "m 10 20 l 5 5" })).toBe(line);
    expect(drawing.update(line, { shape: drawing.get(line)?.d as string })).toBe(line);
    expect(changes).toEqual([]);
    expect(JSON.stringify(drawing)).toBe(before);
    expect(drawing.paths).toEqual([square, line]);

    drawing.undo();
    expect(drawing.paths).toEqual([square]);
  });

  it("does nothing for the path data of a stroke it already has", () => {
    const b = boardWith({
      type: "stroke",
      id: "s1",
      z: "a1",
      points: [10, 10, 50, 40, 90, 10],
      pressures: [0.2, 0.9, 0.4],
      style: { strokeStyle: "#c33" },
    });
    const stroke = b.drawing.paths[0] as Path2D;
    expect(b.drawing.update(stroke, { shape: b.drawing.get(stroke)?.d as string })).toBe(stroke);
    expect(b.drawing.paths[0]).toBe(stroke);
    expect(b.changes).toEqual([]);
  });

  it("throws a validation error with the place, and writes nothing, for wrong path data", () => {
    const { drawing, changes } = board();
    const square = drawing.add(SQUARE, { fillStyle: "#36c" });
    changes.length = 0;
    const before = JSON.stringify(drawing);

    for (const [d, at] of [
      ["M10 10L20", "at the end of the path data"],
      ["M10 10X20 20", "at character 7 of 12"],
      ["L10 10", "at character 1 of 6"],
    ] as const) {
      const error = catches(() => drawing.update(square, { shape: d }));
      expect(isValidationError(error)).toBe(true);
      if (!isValidationError(error)) throw error;
      expect(error.message).toContain(at);
      expect(error.issues[0]?.path).toBe("d");
    }
    expect(changes).toEqual([]);
    expect(JSON.stringify(drawing)).toBe(before);
    expect(drawing.paths).toEqual([square]);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.paths).toEqual([]);
  });

  it("throws TypeError for something that is neither a string nor a function", () => {
    const { drawing } = board();
    const square = drawing.add(SQUARE);
    expect(catches(() => drawing.update(square, { shape: new Path2D() as never }))).toBeInstanceOf(
      TypeError,
    );
  });

  it("returns undefined and writes nothing for a Path2D that is not in the drawing", () => {
    const { drawing, changes } = board();
    const square = drawing.add(SQUARE);
    changes.length = 0;
    expect(drawing.update(new Path2D(SQUARE), { shape: "M0 0L1 1" })).toBeUndefined();
    drawing.remove(square);
    changes.length = 0;
    expect(drawing.update(square, { shape: "M0 0L1 1" })).toBeUndefined();
    expect(changes).toEqual([]);
    expect(drawing.paths).toEqual([]);
  });

  it("keeps the topmost z after other shapes were added later", () => {
    const b = boardWith({
      type: "path",
      id: "s1",
      z: "a1",
      d: SQUARE,
      style: { fillStyle: "#000" },
    });
    b.drawing.add("M0 0L1 1", { strokeStyle: "#000" });
    const before = saved(b.drawing).shapes.s1?.z;
    b.drawing.update(b.drawing.paths[0] as Path2D, { shape: "M0 0L2 2" });
    expect(saved(b.drawing).shapes.s1?.z).toBe(before);
  });
});

describe("drawing.update({ style })", () => {
  const SQ = SQUARE;

  it("changes the color of a shape that add made, and the picture, toSVG and toJSON show it", () => {
    const b = board();
    const { drawing } = b;
    const square = drawing.add(SQ, { fillStyle: "#3366cc" });
    expect(b.pixel([200, 200])).toEqual(BLUE);

    expect(drawing.update(square, { style: { fillStyle: "#cc3333" } })).toBe(square);

    expect(b.pixel([200, 200])).toEqual(RED);
    expect(drawing.get(square)?.style).toEqual({ fillStyle: "#cc3333" });
    expect(drawing.toSVG()).toContain("#cc3333");
    expect(drawing.toSVG()).not.toContain("#3366cc");
    expect(JSON.stringify(drawing)).toContain("#cc3333");
    expect(JSON.stringify(drawing)).not.toContain("#3366cc");
  });

  it("changes the color and the width of a line that add made", () => {
    const b = board();
    const { drawing } = b;
    const line = drawing.add("M100 300L500 300", { strokeStyle: "#3366cc", lineWidth: 4 });
    expect(b.pixel([300, 300])).toEqual(BLUE);
    expect(b.pixel([300, 312])).toEqual(NOTHING);

    drawing.update(line, { style: { strokeStyle: "#cc3333", lineWidth: 40 } });

    expect(b.pixel([300, 300])).toEqual(RED);
    expect(b.pixel([300, 312])).toEqual(RED);
    expect(b.pixel([300, 330])).toEqual(NOTHING);
    expect(drawing.get(line)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 40 });
    expect(drawing.toSVG()).toContain('stroke-width="40"');
  });

  it("changes a rectangle that a shape tool drew, and keeps the rest of its style", () => {
    const b = board({ tool: shapeTool({ strokeStyle: "#3366cc", lineWidth: 4 }) });
    b.drag([100, 100], [400, 300]);
    const rect = b.drawing.paths[0] as Path2D;
    const before = b.drawing.get(rect)?.style as PathStyle;
    expect(b.pixel([250, 100])).toEqual(BLUE);

    expect(b.drawing.update(rect, { style: { strokeStyle: "#cc3333", lineWidth: 30 } })).toBe(rect);

    expect(b.pixel([250, 100])).toEqual(RED);
    expect(b.pixel([250, 112])).toEqual(RED);
    expect(b.drawing.get(rect)?.style).toEqual({
      ...before,
      strokeStyle: "#cc3333",
      lineWidth: 30,
    });
  });

  it("changes a line that the pen tool drew with a pen, and keeps its cap and join", () => {
    const b = board({ tool: penTool({ strokeStyle: "#3366cc", lineWidth: 10 }) });
    const withPen = (pressure: number): PointerEventInit => ({ pressure });
    b.fire("pointerdown", [100, 300], pen, withPen(0.9));
    b.fire("pointermove", [300, 300], pen, withPen(0.9));
    b.fire("pointerup", [500, 300], pen, withPen(0));
    b.drawing.tool = null;
    const line = b.drawing.paths[0] as Path2D;
    expect(b.drawing.get(line)?.style).toMatchObject({
      strokeStyle: "#3366cc",
      lineCap: "round",
      lineJoin: "round",
    });
    expect(b.pixel([300, 300])).toEqual(BLUE);

    b.drawing.update(line, { style: { strokeStyle: "#cc3333", lineWidth: 60 } });

    expect(b.pixel([300, 300])).toEqual(RED);
    expect(b.pixel([300, 322])).toEqual(RED);
    expect(b.drawing.get(line)?.style).toEqual({
      strokeStyle: "#cc3333",
      lineWidth: 60,
      lineCap: "round",
      lineJoin: "round",
    });
    expect(b.drawing.toSVG()).toContain('stroke-width="60"');
    const [shape] = Object.values(saved(b.drawing).shapes);
    expect(shape?.style.lineWidth).toBe(60);
    expect(shape?.pressures).toBeUndefined();
  });

  it("lays the style over the one the shape has: the others stay, undefined removes", () => {
    const b = board();
    const { drawing } = b;
    const shape = drawing.add(SQ, {
      fillStyle: "#3366cc",
      strokeStyle: "#111111",
      lineWidth: 8,
      lineDash: [10, 5],
    });

    drawing.update(shape, { style: { strokeStyle: "#cc3333" } });
    expect(drawing.get(shape)?.style).toEqual({
      fillStyle: "#3366cc",
      strokeStyle: "#cc3333",
      lineWidth: 8,
      lineDash: [10, 5],
    });

    drawing.update(shape, { style: { fillStyle: undefined, lineDash: undefined } });
    expect(drawing.get(shape)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 8 });
    expect(Object.keys(drawing.get(shape)?.style as object).sort()).toEqual([
      "lineWidth",
      "strokeStyle",
    ]);
    expect(b.pixel([200, 200])).toEqual(NOTHING);
    expect(b.pixel([200, 100])).toEqual(RED);
    expect(JSON.stringify(drawing)).not.toContain("fillStyle");
    expect(drawing.toSVG()).toContain('fill="none"');
  });

  it("is one undo step; undo gives the old style and redo the new one; the Path2D stays", () => {
    const b = board();
    const { drawing } = b;
    const a = drawing.add(SQ, { fillStyle: "#3366cc" });
    const c = drawing.add("M400 100L500 100", { strokeStyle: "#111111", lineWidth: 6 });
    const paths = [...drawing.paths];
    b.changes.length = 0;

    expect(drawing.update(a, { style: { fillStyle: "#cc3333" } })).toBe(a);
    expect(b.changes).toHaveLength(1);
    expect(drawing.paths).toEqual(paths);
    expect(drawing.paths[0]).toBe(a);
    expect(drawing.paths[1]).toBe(c);
    expect(b.pixel([200, 200])).toEqual(RED);

    drawing.undo();
    expect(drawing.get(a)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(drawing.paths).toEqual(paths);
    expect(drawing.paths[0]).toBe(a);
    expect(b.pixel([200, 200])).toEqual(BLUE);

    drawing.redo();
    expect(drawing.get(a)?.style).toEqual({ fillStyle: "#cc3333" });
    expect(drawing.paths[0]).toBe(a);
    expect(b.pixel([200, 200])).toEqual(RED);
    expect(drawing.canRedo).toBe(false);

    expect(undoAll(drawing)).toBe(3);
  });

  it("keeps the Path2D usable: pathAt, a move and remove after the restyle", () => {
    const b = board({ tool: moveTool() });
    const { drawing } = b;
    const square = drawing.add(SQ, { fillStyle: "#3366cc" });
    drawing.update(square, { style: { fillStyle: "#cc3333" } });
    expect(drawing.pathAt(200, 200)).toBe(square);
    expect(drawing.get(square)?.transform).toBeInstanceOf(DOMMatrix);

    b.drag([200, 200], [300, 250]);
    expect(drawing.paths).toEqual([square]);
    expect(drawing.get(square)?.transform.e).toBe(100);
    expect(drawing.get(square)?.style).toEqual({ fillStyle: "#cc3333" });

    expect(drawing.remove(square)).toBe(true);
    expect(drawing.paths).toEqual([]);
  });

  it("throws an error isValidationError recognizes, and writes nothing, for a bad style", () => {
    const { drawing, changes } = board();
    const square = drawing.add(SQ, { fillStyle: "#3366cc", lineWidth: 3 });
    const before = JSON.stringify(drawing);
    changes.length = 0;

    const bad = [
      { lineWidth: -1 },
      { globalAlpha: 2 },
      { lineCap: "pointy" },
      { strokeStyle: 5 },
      { lineDash: [1, -1] },
      { colour: "#fff" },
      { colour: undefined },
      "fillStyle",
    ];
    for (const style of bad) {
      const error = catches(() => drawing.update(square, { style: style as PathStyle }));
      expect(isValidationError(error), JSON.stringify(style)).toBe(true);
    }
    const mixed = catches(() =>
      drawing.update(square, { style: { fillStyle: "#cc3333", lineWidth: -1 } }),
    );
    expect(isValidationError(mixed)).toBe(true);
    if (isValidationError(mixed)) expect(mixed.issues[0]?.path).toBe("style.lineWidth");

    expect(JSON.stringify(drawing)).toBe(before);
    expect(drawing.get(square)?.style).toEqual({ fillStyle: "#3366cc", lineWidth: 3 });
    expect(changes).toEqual([]);
    expect(drawing.canRedo).toBe(false);
    expect(undoAll(drawing)).toBe(1);
  });

  it("returns undefined, and changes nothing, for a Path2D that is not in the drawing", () => {
    const { drawing, changes } = board();
    const other = board({}, undefined).drawing;
    const square = drawing.add(SQ, { fillStyle: "#3366cc" });
    const foreign = other.add(SQ, { fillStyle: "#3366cc" });
    const removed = drawing.add("M0 0L10 10", { strokeStyle: "#111" });
    drawing.remove(removed);
    changes.length = 0;

    expect(drawing.update(foreign, { style: { fillStyle: "#cc3333" } })).toBeUndefined();
    expect(drawing.update(removed, { style: { fillStyle: "#cc3333" } })).toBeUndefined();
    expect(drawing.update(new Path2D(SQ), { style: { fillStyle: "#cc3333" } })).toBeUndefined();
    expect(other.get(foreign)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(drawing.get(square)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(changes).toEqual([]);
  });

  it("does nothing for the style the shape already has: no undo step, no change event", () => {
    const { drawing, changes } = board();
    const line = drawing.add("M100 100L300 100", {
      strokeStyle: "#111111",
      lineWidth: 4,
      lineDash: [8, 4],
    });
    changes.length = 0;

    expect(drawing.update(line, { style: {} })).toBe(line);
    expect(drawing.update(line, { style: { strokeStyle: "#111111" } })).toBe(line);
    expect(drawing.update(line, { style: { lineWidth: 4, lineDash: [8, 4] } })).toBe(line);
    expect(drawing.update(line, { style: { fillStyle: undefined } })).toBe(line);
    expect(changes).toEqual([]);
    expect(undoAll(drawing)).toBe(1);
  });

  it("copies what it is given: changing the style or its lineDash afterwards changes nothing", () => {
    const { drawing } = board();
    const line = drawing.add("M100 100L300 100", { strokeStyle: "#111111" });
    const dash = [8, 4];
    const style: PathStyle = { lineDash: dash };
    drawing.update(line, { style });
    dash.push(99);
    expect(drawing.get(line)?.style).toEqual({ strokeStyle: "#111111", lineDash: [8, 4] });
  });
});

describe("drawing.update({ transform })", () => {
  const RECT = "M100 100L300 100L300 200L100 200Z";
  const RECT_STYLE = { strokeStyle: "#000", lineWidth: 2 };
  const matrixOf = (b: Board, path: Path2D) => numbers(b.drawing.get(path)?.transform);

  it("moves and resizes a shape as one undo step, and the shape keeps its Path2D", () => {
    const b = board();
    const path = b.drawing.add(RECT, RECT_STYLE);
    b.changes.length = 0;
    expect(b.drawing.update(path, { transform: { a: 2, d: 2, e: 10, f: -20 } })).toBe(path);
    expect(b.drawing.paths).toEqual([path]);
    expect(matrixOf(b, path)).toEqual([2, 0, 0, 2, 10, -20]);
    expect(b.changes).toHaveLength(1);
    b.drawing.undo();
    expect(matrixOf(b, path)).toEqual(IDENTITY);
    expect(b.drawing.paths).toEqual([path]);
    b.drawing.redo();
    expect(matrixOf(b, path)).toEqual([2, 0, 0, 2, 10, -20]);
  });

  it("takes a DOMMatrix, and the line width is drawn and saved scaled with the shape", () => {
    const b = board();
    const path = b.drawing.add("M10 10L20 10", RECT_STYLE);
    b.drawing.update(path, { transform: new DOMMatrix().translate(5, 0).scale(3) });
    expect(matrixOf(b, path)).toEqual([3, 0, 0, 3, 5, 0]);
    expect(b.drawing.toSVG()).toContain('transform="matrix(3 0 0 3 5 0)"');
  });

  it("does nothing for the transform the shape has, and back to the identity removes it", () => {
    const b = board();
    const path = b.drawing.add(RECT, RECT_STYLE);
    b.changes.length = 0;
    expect(b.drawing.update(path, { transform: {} })).toBe(path);
    expect(b.changes).toEqual([]);
    b.drawing.update(path, { transform: { a: 2, d: 2 } });
    b.drawing.update(path, { transform: { a: 2, d: 2 } });
    expect(b.changes).toHaveLength(1);
    b.drawing.update(path, { transform: new DOMMatrix() });
    expect(Object.values(saved(b.drawing).shapes)[0]?.transform).toBeUndefined();
  });

  it.each([
    ["a rotation", { a: 0, b: 1, c: -1, d: 0 }],
    ["a flip", { a: -1, d: -1 }],
    ["a flip of one side", { a: 1, d: -1 }],
    ["a skew", { c: 0.5 }],
    ["a stretch", { a: 2, d: 1 }],
    ["a scale of 0", { a: 0, d: 0 }],
    ["NaN", { e: Number.NaN }],
    ["Infinity", { a: Number.POSITIVE_INFINITY, d: Number.POSITIVE_INFINITY }],
    ["a string", { e: "5" as unknown as number }],
  ])("throws RangeError for %s, and writes nothing", (_, transform) => {
    const b = board();
    const path = b.drawing.add(RECT, RECT_STYLE);
    b.changes.length = 0;
    expect(() => b.drawing.update(path, { transform })).toThrow(RangeError);
    expect(b.changes).toEqual([]);
    expect(b.drawing.canUndo).toBe(true);
    b.drawing.undo();
    expect(b.drawing.canUndo).toBe(false);
  });

  it("returns undefined for a shape that is not in the drawing", () => {
    const { drawing } = board();
    expect(drawing.update(new Path2D(), { transform: { a: 2, d: 2 } })).toBeUndefined();
  });

  describe("a resized shape", () => {
    function scaledLine() {
      const b = board();
      const path = b.drawing.add("M0 50L100 50", RECT_STYLE);
      b.drawing.update(path, { transform: { a: 4, d: 4 } });
      return { ...b, path };
    }

    it("is hit by pathAt within the tolerance in drawing units", () => {
      const { drawing, path } = scaledLine();
      expect(drawing.pathAt(300, 207, 4)).toBe(path);
      expect(drawing.pathAt(300, 209, 4)).toBeUndefined();
    });
  });
});

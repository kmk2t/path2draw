import {
  type DrawingData,
  isValidationError,
  moveTool,
  type PathStyle,
  penTool,
  shapeAt,
  shapeTool,
} from "path2draw";
import { describe, expect, it } from "vitest";
import {
  BLUE,
  type Board,
  board,
  boxOf,
  catches,
  NOTHING,
  numbersIn,
  pen,
  RED,
  saved,
  undoAll,
  undoSteps,
} from "../../testing/pen-input.ts";
import { addShape, idsOf, matrixOf, shapeOf } from "../../testing/shapes.ts";

const SQUARE = "M100 100L300 100L300 300L100 300Z";
const TRIANGLE = "M100 100L300 100L200 300Z";

function boardWith(...shapes: Record<string, unknown>[]): Board {
  const data = {
    schema: 1,
    width: 800,
    height: 600,
    shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
  } as DrawingData;
  return board({ data });
}

describe("drawing.getByIds", () => {
  function setup() {
    const b = board();
    const square = addShape(b.drawing, SQUARE, { strokeStyle: "#111", lineWidth: 4 });
    return { ...b, square };
  }

  it("gives the path data, the style, the transform and the flags of a shape in one object", () => {
    const { drawing, square } = setup();
    const shape = drawing.getByIds([square])[0];
    expect(shape).toEqual({
      id: square,
      z: expect.any(String),
      d: SQUARE,
      style: { strokeStyle: "#111", lineWidth: 4 },
    });
    expect(shape?.transform).toBeUndefined();
    expect(shape?.hidden).toBeUndefined();
    expect(shape?.locked).toBeUndefined();
  });

  describe("bounds", () => {
    it("is the box of the curve as drawn: moved and scaled with the transform", () => {
      const { drawing, square } = setup();
      expect(boxOf(drawing, square)).toEqual([100, 100, 200, 200]);
      drawing.update([{ id: square, transform: { a: 2, d: 2, e: 10, f: -20 } }]);
      expect(boxOf(drawing, square)).toEqual([210, 180, 400, 400]);
    });

    it("follows the curve, not the control points, and leaves out the width of the line", () => {
      const { drawing } = setup();
      const curve = addShape(drawing, "M0 0C0 100 100 100 100 0", {
        strokeStyle: "#111",
        lineWidth: 40,
      });
      const arc = addShape(drawing, "M0 50A50 50 0 0 1 100 50", {
        strokeStyle: "#111",
        lineWidth: 40,
      });
      expect(boxOf(drawing, curve)).toEqual([0, 0, 100, 75]);
      expect(boxOf(drawing, arc)?.map((n) => Math.round(n * 100) / 100)).toEqual([0, 0, 100, 50]);
    });

    it("is a box without a width for a vertical line, and without a height for a horizontal line", () => {
      const { drawing } = setup();
      expect(boxOf(drawing, addShape(drawing, "M10 20L10 80", { strokeStyle: "#111" }))).toEqual([
        10, 20, 0, 60,
      ]);
      expect(boxOf(drawing, addShape(drawing, "M10 20L90 20", { strokeStyle: "#111" }))).toEqual([
        10, 20, 80, 0,
      ]);
    });

    it("is null for a shape that draws nothing", () => {
      const { drawing } = setup();
      const empty = addShape(drawing, "M10 10", { strokeStyle: "#111" });
      expect(boxOf(drawing, empty)).toBeNull();
    });

    it("is there for a pen stroke saved by an earlier version, along its points", () => {
      const { drawing } = boardWith({
        id: "pen",
        type: "stroke",
        z: "a1",
        points: [10, 10, 50, 40, 90, 10],
        style: { strokeStyle: "#c33", lineWidth: 5 },
      });
      const [x, y, width, height] = boxOf(drawing, "pen") as number[];
      expect(x).toBeCloseTo(10, 0);
      expect(y).toBeCloseTo(10, 0);
      expect(width).toBeCloseTo(80, 0);
      expect(height).toBeGreaterThan(10);
      expect(height).toBeLessThan(40);
    });

    it("is a read-only rect, the same object until the selection or a selected shape changes", () => {
      const { drawing, square } = setup();
      drawing.select([square]);
      const first = drawing.selection.bounds;
      expect(first).toBeInstanceOf(DOMRectReadOnly);
      expect(drawing.selection.bounds).toBe(first);
      drawing.update([{ id: square, transform: [1, 0, 0, 1, 10, 0] }]);
      expect(drawing.selection.bounds).not.toBe(first);
      expect(first?.x).toBe(100);
      expect(drawing.selection.bounds?.x).toBe(110);
    });
  });

  it("gives frozen shapes, and the same object until the shape changes", () => {
    const { drawing, square } = setup();
    const first = drawing.getByIds([square])[0];
    if (!first) throw new Error("the square is in the drawing");
    expect(Object.isFrozen(first)).toBe(true);
    expect(() => Object.assign(first, { hidden: true })).toThrow(TypeError);
    expect(drawing.getByIds([square])[0]).toBe(first);
    expect(drawing.shapes[0]).toBe(first);
    expect(shapeOf(drawing, square)).toMatchObject({
      style: { strokeStyle: "#111", lineWidth: 4 },
    });
    expect(shapeOf(drawing, square)?.hidden).toBeUndefined();

    drawing.update([{ id: square, hidden: true }]);
    expect(drawing.getByIds([square])[0]).not.toBe(first);
    expect(first.hidden).toBeUndefined();
  });

  it("leaves out an id that is not in the drawing, and keeps the order of the ids", () => {
    const { drawing, square } = setup();
    const other = addShape(drawing, TRIANGLE);
    expect(drawing.getByIds(["nope"])).toEqual([]);
    expect(drawing.getByIds([other, "nope", square]).map((s) => s.id)).toEqual([other, square]);
    drawing.remove([square]);
    expect(drawing.getByIds([square])).toEqual([]);
    expect(shapeOf(drawing, square)).toBeUndefined();
  });
});

describe("drawing.update", () => {
  function setup() {
    const b = board();
    const square = addShape(b.drawing, SQUARE, { strokeStyle: "#111", lineWidth: 4 });
    return { ...b, square, changes: () => b.changes.length };
  }

  it("changes the style, the place and the flags in one call, as one undo step and one call of onChange", () => {
    const { drawing, square, changes } = setup();
    const before = changes();

    drawing.update([
      {
        id: square,
        style: { strokeStyle: "#e03131" },
        transform: { a: 2, d: 2, e: 10, f: 20 },
        locked: true,
      },
    ]);

    expect(shapeOf(drawing, square)).toMatchObject({
      style: { strokeStyle: "#e03131", lineWidth: 4 },
      locked: true,
    });
    expect(shapeOf(drawing, square)?.hidden).toBeUndefined();
    expect(shapeOf(drawing, square)?.transform).toEqual([2, 0, 0, 2, 10, 20]);
    expect(changes() - before).toBe(1);
    expect(undoSteps(drawing)).toBe(2);

    drawing.undo();
    expect(shapeOf(drawing, square)).toMatchObject({
      style: { strokeStyle: "#111", lineWidth: 4 },
    });
    expect(shapeOf(drawing, square)?.locked).toBeUndefined();
    expect(shapeOf(drawing, square)?.transform).toBeUndefined();
  });

  it("writes several shapes in one call, as one undo step and one call of onChange", () => {
    const { drawing, square, changes } = setup();
    const other = addShape(drawing, TRIANGLE, { fillStyle: "#36c" });
    const before = changes();

    drawing.update([
      { id: square, hidden: true },
      { id: other, locked: true },
    ]);

    expect(shapeOf(drawing, square)?.hidden).toBe(true);
    expect(shapeOf(drawing, other)?.locked).toBe(true);
    expect(changes() - before).toBe(1);
    drawing.undo();
    expect(shapeOf(drawing, square)?.hidden).toBeUndefined();
    expect(shapeOf(drawing, other)?.locked).toBeUndefined();
  });

  it("adds a shape for an id that no shape has: on top, one undo step, one call of onChange", () => {
    const { drawing, square, changes } = setup();
    const before = changes();

    drawing.update([{ id: "box", d: TRIANGLE, style: { fillStyle: "#36c" } }]);

    expect(idsOf(drawing)).toEqual([square, "box"]);
    expect(shapeOf(drawing, "box")).toMatchObject({ id: "box", d: TRIANGLE });
    expect(shapeOf(drawing, "box")?.transform).toBeUndefined();
    expect(changes() - before).toBe(1);
    drawing.undo();
    expect(idsOf(drawing)).toEqual([square]);
  });

  it("merges new geometry into the shape: the id stays, and the style and the transform of the same call apply", () => {
    const { drawing, square, changes } = setup();
    drawing.update([{ id: square, transform: { a: 2, d: 2, e: 0, f: 0 }, hidden: true }]);
    const before = changes();

    drawing.update([
      {
        id: square,
        d: TRIANGLE,
        style: { fillStyle: "#36c" },
        transform: { a: 1, d: 1, e: 5, f: 0 },
      },
    ]);

    expect(idsOf(drawing)).toEqual([square]);
    const shape = shapeOf(drawing, square);
    expect(shape).toMatchObject({
      d: TRIANGLE,
      style: { strokeStyle: "#111", lineWidth: 4, fillStyle: "#36c" },
      hidden: true,
    });
    expect(shape?.locked).toBeUndefined();
    expect(shape?.transform).toEqual([1, 0, 0, 1, 5, 0]);
    expect(changes() - before).toBe(1);
    expect(undoSteps(drawing)).toBe(3);

    drawing.undo();
    expect(idsOf(drawing)).toEqual([square]);
    expect(shapeOf(drawing, square)).toMatchObject({ d: SQUARE });
    expect(shapeOf(drawing, square)?.transform).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it("does nothing for what the shape already has: no undo step, no call of onChange", () => {
    const { drawing, square, changes } = setup();
    const before = changes();
    drawing.update([
      {
        id: square,
        d: SQUARE,
        style: { strokeStyle: "#111" },
        transform: new DOMMatrix(),
        hidden: false,
        locked: false,
      },
    ]);
    drawing.update([{ id: square }]);
    drawing.update([]);
    expect(changes()).toBe(before);
    expect(undoSteps(drawing)).toBe(1);
  });

  it("writes nothing when one of the changes is wrong, also not the ones that are right", () => {
    const { drawing, square, changes } = setup();
    const before = changes();
    const wrong = [
      () => drawing.update([{ id: square, locked: true, style: { lineWidth: -1 } }]),
      () => drawing.update([{ id: square, locked: true, d: "M0 0 X" }]),
      () => drawing.update([{ id: square, locked: true, transform: { e: Number.NaN } }]),
      () => drawing.update([{ id: square, locked: true, d: 5 as unknown as string }]),
      () =>
        drawing.update([
          { id: square, locked: true },
          { id: "nope", hidden: true },
        ]),
      () => drawing.update([{ id: square, locked: true, z: { above: "nope" } }]),
    ];
    const errors = wrong.map(catches);
    expect(errors.map((e) => isValidationError(e))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(errors[2]).toBeInstanceOf(RangeError);
    expect((errors[2] as Error).message).toContain("drawing.update:");
    expect(errors[3]).toBeInstanceOf(TypeError);
    expect((errors[3] as Error).message).toContain("drawing.update:");
    expect(errors[4]).toBeInstanceOf(TypeError);
    expect(errors[5]).toBeInstanceOf(RangeError);
    expect(shapeOf(drawing, square)).toMatchObject({ style: { lineWidth: 4 } });
    expect(shapeOf(drawing, square)?.locked).toBeUndefined();
    expect(changes()).toBe(before);
  });

  it("throws TypeError, with nothing written, for an id that no shape has and no path data", () => {
    const { drawing, square, changes } = setup();
    const before = changes();
    const error = catches(() => drawing.update([{ id: "nope", hidden: true }]));
    expect(error).toBeInstanceOf(TypeError);
    expect(isValidationError(error)).toBe(false);
    drawing.remove([square]);
    const removed = catches(() => drawing.update([{ id: square, hidden: true }]));
    expect(removed).toBeInstanceOf(TypeError);
    expect(changes()).toBe(before + 1);
    expect(drawing.shapes).toEqual([]);
  });
});

describe("shape.d", () => {
  it("is the path data as it was written, before the transform", () => {
    const { drawing } = board();
    const line = addShape(drawing, "m10 20 l 30.12345 40");
    expect(shapeOf(drawing, line)?.d).toBe("m10 20 l 30.12345 40");
  });

  it("stays the path data of the unmoved shape after a move, and the transform says where the shape is", () => {
    const b = board({ tool: moveTool() });
    const square = addShape(b.drawing, SQUARE, { fillStyle: "#36c" });
    b.drag([200, 200], [300, 250]);
    const shape = shapeOf(b.drawing, square);
    expect(shape?.transform?.[4]).toBe(100);
    expect(shape?.transform?.[5]).toBe(50);
    expect(shape?.d).toBe(SQUARE);
    const corner = matrixOf(shape).transformPoint(new DOMPoint(100, 100));
    expect([corner.x, corner.y]).toEqual([200, 150]);
  });

  it("stays the same for a resized shape, and the transform gives the numbers where the shape is", () => {
    const { drawing } = board();
    const path = addShape(drawing, "M10 10L20 10L20 30Z", { fillStyle: "#36c" });
    drawing.update([{ id: path, transform: { a: 2, d: 2, e: 5, f: 7 } }]);
    const shape = shapeOf(drawing, path);
    expect(shape?.d).toBe("M10 10L20 10L20 30Z");
    const m = matrixOf(shape);
    expect(
      [new DOMPoint(10, 10), new DOMPoint(20, 10), new DOMPoint(20, 30)].map((p) => {
        const q = m.transformPoint(p);
        return [q.x, q.y];
      }),
    ).toEqual([
      [25, 27],
      [45, 27],
      [45, 67],
    ]);
  });

  it("is the curve of a pen stroke saved by an earlier version", () => {
    const { drawing } = boardWith({
      type: "stroke",
      id: "s1",
      z: "a1",
      points: [10, 10, 50, 40, 90, 10],
      style: { strokeStyle: "#000" },
    });
    const d = drawing.shapes[0]?.d;
    expect(d).toMatch(/^M10 10[Cc]/);
    const [x, y, width] = boxOf(drawing, "s1") as number[];
    expect(x).toBeCloseTo(10, 0);
    expect(y).toBeCloseTo(10, 0);
    expect(width).toBeCloseTo(80, 0);
    for (const number of d?.match(/-?\d+(\.\d+)?/g) ?? []) {
      expect(number.split(".")[1]?.length ?? 0).toBeLessThanOrEqual(2);
    }
  });

  it("has at most 2 decimals for a line the pen tool drew", () => {
    const b = board({ tool: penTool() });
    b.stroke([
      [100.123, 100.456],
      [200.789, 150.321],
      [300.5, 100.5],
    ]);
    const d = b.drawing.shapes[0]?.d;
    expect(d).toMatch(/^M/);
    for (const n of numbersIn(d)) expect(Math.round(n * 100) / 100).toBeCloseTo(n, 10);
  });
});

describe("drawing.update({ d })", () => {
  it("is one undo step, and undo gives back the old path data under the same id", () => {
    const { drawing } = board();
    const square = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    drawing.update([{ id: square, d: "M10 10L200 40" }]);
    expect(idsOf(drawing)).toEqual([square]);
    expect(shapeOf(drawing, square)?.d).toBe("M10 10L200 40");

    drawing.undo();
    expect(idsOf(drawing)).toEqual([square]);
    expect(shapeOf(drawing, square)?.d).toBe("M100 100L300 100L300 300L100 300Z");
    drawing.redo();
    expect(shapeOf(drawing, square)?.d).toBe("M10 10L200 40");
    expect(undoAll(drawing)).toBe(2);
  });

  it("keeps the place in the stack, the style and the flags", () => {
    const { drawing } = board();
    const bottom = addShape(drawing, "M0 0L10 10", { strokeStyle: "#111" });
    const middle = addShape(drawing, SQUARE, {
      fillStyle: "#36c",
      strokeStyle: "#c33",
      lineWidth: 4,
      lineDash: [5, 2],
    });
    const top = addShape(drawing, "M50 50L60 60", { strokeStyle: "#222" });
    drawing.update([{ id: middle, locked: true }]);
    const style = shapeOf(drawing, middle)?.style;

    drawing.update([{ id: middle, d: "M10 10L200 40" }]);
    expect(idsOf(drawing)).toEqual([bottom, middle, top]);
    expect(shapeOf(drawing, middle)?.style).toEqual(style);
    expect(shapeOf(drawing, middle)?.locked).toBe(true);
    expect(shapeOf(drawing, middle)?.hidden).toBeUndefined();

    drawing.update([{ id: middle, locked: false, hidden: true }]);
    drawing.update([{ id: middle, d: "M0 0L5 5" }]);
    expect(shapeOf(drawing, middle)?.hidden).toBe(true);
    expect(shapeOf(drawing, middle)?.locked).toBeUndefined();
    expect(idsOf(drawing)).toEqual([bottom, middle, top]);
  });

  it("takes a function that draws, as a new shape does", () => {
    const { drawing } = board();
    const square = addShape(drawing, SQUARE);
    drawing.update([
      {
        id: square,
        d: (p) => {
          p.moveTo(1, 2);
          p.lineTo(3, 4);
        },
      },
    ]);
    expect(shapeOf(drawing, square)?.d).toBe("M1 2L3 4");
  });

  it("keeps the move: the path data is the one before the transform, and a transform in the same call replaces it", () => {
    const b = board({ tool: moveTool() });
    const square = addShape(b.drawing, SQUARE, { fillStyle: "#36c" });
    b.drag([200, 200], [300, 250]);
    b.drawing.update([{ id: square, d: "M0 0L50 0L50 50Z" }]);
    expect(shapeOf(b.drawing, square)?.d).toBe("M0 0L50 0L50 50Z");
    expect(shapeOf(b.drawing, square)?.transform).toEqual([1, 0, 0, 1, 100, 50]);

    b.drawing.update([{ id: square, d: "M0 0L10 0L10 10Z", transform: [1, 0, 0, 1, 0, 0] }]);
    expect(shapeOf(b.drawing, square)?.transform).toBeUndefined();
  });

  it("does not change the style or the transform of a resized shape", () => {
    const { drawing } = board();
    const path = addShape(drawing, "M10 10L20 10L20 30Z", {
      strokeStyle: "#c33",
      lineWidth: 3,
      lineDash: [4, 2],
      lineDashOffset: 1,
    });
    drawing.update([{ id: path, transform: { a: 2, d: 2, e: 5, f: 7 } }]);
    drawing.update([{ id: path, d: "M25 27L45 27L45 68Z" }]);
    expect(shapeOf(drawing, path)?.style).toEqual({
      strokeStyle: "#c33",
      lineWidth: 3,
      lineDash: [4, 2],
      lineDashOffset: 1,
    });
    expect(shapeOf(drawing, path)?.transform).toEqual([2, 0, 0, 2, 5, 7]);
  });

  it("makes a pen stroke saved by an earlier version a path: the pressure is gone, the style stays", () => {
    const { drawing } = boardWith({
      type: "stroke",
      id: "s1",
      z: "a1",
      points: [10, 10, 50, 40, 90, 10],
      pressures: [0.2, 0.9, 0.4],
      style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
    });
    drawing.update([{ id: "s1", d: "M10 10L90 10" }]);
    const [shape] = Object.values(saved(drawing).shapes);
    expect(shape).toMatchObject({
      type: "path",
      d: "M10 10L90 10",
      style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
    });
    expect(shape).not.toHaveProperty("pressures");
    expect(shape).not.toHaveProperty("points");
    expect(idsOf(drawing)).toEqual(["s1"]);

    drawing.undo();
    const [before] = Object.values(saved(drawing).shapes);
    expect(before).toMatchObject({ type: "path" });
    expect(before?.d).toMatch(/^M10 10[Cc]/);
    expect(before).not.toHaveProperty("pressures");
  });

  it("keeps the selected shape selected, with a change of the selection", () => {
    const { drawing, selects } = board();
    const square = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    drawing.select([square]);
    selects.length = 0;

    drawing.update([{ id: square, d: "M0 0L9 9" }]);
    expect(drawing.selection.ids).toEqual([square]);
    expect(drawing.selection.shapes[0]?.d).toBe("M0 0L9 9");
    expect(selects).toEqual([square]);
  });

  it("does nothing for the same path data: no undo step, no call of onChange", () => {
    const { drawing, changes } = board();
    const square = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    const line = addShape(drawing, "m 10 20 l 5 5");
    changes.length = 0;
    const before = JSON.stringify(drawing);

    drawing.update([{ id: square, d: SQUARE }]);
    drawing.update([{ id: square, d: shapeOf(drawing, square)?.d as string }]);
    drawing.update([{ id: line, d: "m 10 20 l 5 5" }]);
    drawing.update([{ id: line, d: shapeOf(drawing, line)?.d as string }]);
    expect(changes).toEqual([]);
    expect(JSON.stringify(drawing)).toBe(before);
    expect(idsOf(drawing)).toEqual([square, line]);

    drawing.undo();
    expect(idsOf(drawing)).toEqual([square]);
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
    const before = b.drawing.shapes[0];
    b.drawing.update([{ id: "s1", d: before?.d as string }]);
    expect(b.drawing.shapes[0]).toBe(before);
    expect(b.changes).toEqual([]);
  });

  it("throws a validation error with the place, and writes nothing, for wrong path data", () => {
    const { drawing, changes } = board();
    const square = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    changes.length = 0;
    const before = JSON.stringify(drawing);

    for (const [d, at] of [
      ["M10 10L20", "at the end of the path data"],
      ["M10 10X20 20", "at character 7 of 12"],
      ["L10 10", "at character 1 of 6"],
    ] as const) {
      const error = catches(() => drawing.update([{ id: square, d }]));
      expect(isValidationError(error)).toBe(true);
      if (!isValidationError(error)) throw error;
      expect(error.message).toContain(at);
      expect(error.issues[0]?.path).toBe("d");
    }
    expect(changes).toEqual([]);
    expect(JSON.stringify(drawing)).toBe(before);
    expect(idsOf(drawing)).toEqual([square]);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(idsOf(drawing)).toEqual([]);
  });

  it("throws TypeError for something that is neither a string nor a function", () => {
    const { drawing } = board();
    const square = addShape(drawing, SQUARE);
    expect(
      catches(() => drawing.update([{ id: square, d: new Path2D() as never }])),
    ).toBeInstanceOf(TypeError);
  });

  it("keeps the topmost z after other shapes were added later", () => {
    const b = boardWith({
      type: "path",
      id: "s1",
      z: "a1",
      d: SQUARE,
      style: { fillStyle: "#000" },
    });
    addShape(b.drawing, "M0 0L1 1", { strokeStyle: "#000" });
    const before = shapeOf(b.drawing, "s1")?.z;
    b.drawing.update([{ id: "s1", d: "M0 0L2 2" }]);
    expect(shapeOf(b.drawing, "s1")?.z).toBe(before);
    expect(saved(b.drawing).shapes.s1?.z).toBe(before);
  });
});

describe("drawing.update({ style })", () => {
  const SQ = SQUARE;

  it("changes the color of a shape that was added, and the picture, toSVG and toJSON show it", () => {
    const b = board();
    const { drawing } = b;
    const square = addShape(drawing, SQ, { fillStyle: "#3366cc" });
    expect(b.pixel([200, 200])).toEqual(BLUE);

    drawing.update([{ id: square, style: { fillStyle: "#cc3333" } }]);

    expect(b.pixel([200, 200])).toEqual(RED);
    expect(shapeOf(drawing, square)?.style).toEqual({ fillStyle: "#cc3333" });
    expect(drawing.toSVG()).toContain("#cc3333");
    expect(drawing.toSVG()).not.toContain("#3366cc");
    expect(JSON.stringify(drawing)).toContain("#cc3333");
    expect(JSON.stringify(drawing)).not.toContain("#3366cc");
  });

  it("changes the color and the width of a line that was added", () => {
    const b = board();
    const { drawing } = b;
    const line = addShape(drawing, "M100 300L500 300", { strokeStyle: "#3366cc", lineWidth: 4 });
    expect(b.pixel([300, 300])).toEqual(BLUE);
    expect(b.pixel([300, 312])).toEqual(NOTHING);

    drawing.update([{ id: line, style: { strokeStyle: "#cc3333", lineWidth: 40 } }]);

    expect(b.pixel([300, 300])).toEqual(RED);
    expect(b.pixel([300, 312])).toEqual(RED);
    expect(b.pixel([300, 330])).toEqual(NOTHING);
    expect(shapeOf(drawing, line)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 40 });
    expect(drawing.toSVG()).toContain('stroke-width="40"');
  });

  it("changes a rectangle that a shape tool drew, and keeps the rest of its style", () => {
    const b = board({ tool: shapeTool({ strokeStyle: "#3366cc", lineWidth: 4 }) });
    b.drag([100, 100], [400, 300]);
    const rect = b.drawing.shapes[0]?.id as string;
    const before = shapeOf(b.drawing, rect)?.style as PathStyle;
    expect(b.pixel([250, 100])).toEqual(BLUE);

    b.drawing.update([{ id: rect, style: { strokeStyle: "#cc3333", lineWidth: 30 } }]);

    expect(b.pixel([250, 100])).toEqual(RED);
    expect(b.pixel([250, 112])).toEqual(RED);
    expect(shapeOf(b.drawing, rect)?.style).toEqual({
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
    const line = b.drawing.shapes[0]?.id as string;
    expect(shapeOf(b.drawing, line)?.style).toMatchObject({
      strokeStyle: "#3366cc",
      lineCap: "round",
      lineJoin: "round",
    });
    expect(b.pixel([300, 300])).toEqual(BLUE);

    b.drawing.update([{ id: line, style: { strokeStyle: "#cc3333", lineWidth: 60 } }]);

    expect(b.pixel([300, 300])).toEqual(RED);
    expect(b.pixel([300, 322])).toEqual(RED);
    expect(shapeOf(b.drawing, line)?.style).toEqual({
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
    const shape = addShape(drawing, SQ, {
      fillStyle: "#3366cc",
      strokeStyle: "#111111",
      lineWidth: 8,
      lineDash: [10, 5],
    });

    drawing.update([{ id: shape, style: { strokeStyle: "#cc3333" } }]);
    expect(shapeOf(drawing, shape)?.style).toEqual({
      fillStyle: "#3366cc",
      strokeStyle: "#cc3333",
      lineWidth: 8,
      lineDash: [10, 5],
    });

    drawing.update([{ id: shape, style: { fillStyle: undefined, lineDash: undefined } }]);
    expect(shapeOf(drawing, shape)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 8 });
    expect(Object.keys(shapeOf(drawing, shape)?.style as object).sort()).toEqual([
      "lineWidth",
      "strokeStyle",
    ]);
    expect(b.pixel([200, 200])).toEqual(NOTHING);
    expect(b.pixel([200, 100])).toEqual(RED);
    expect(JSON.stringify(drawing)).not.toContain("fillStyle");
    expect(drawing.toSVG()).toContain('fill="none"');
  });

  it("is one undo step; undo gives the old style and redo the new one; the id stays", () => {
    const b = board();
    const { drawing } = b;
    const a = addShape(drawing, SQ, { fillStyle: "#3366cc" });
    const c = addShape(drawing, "M400 100L500 100", { strokeStyle: "#111111", lineWidth: 6 });
    const ids = idsOf(drawing);
    b.changes.length = 0;

    drawing.update([{ id: a, style: { fillStyle: "#cc3333" } }]);
    expect(b.changes).toHaveLength(1);
    expect(idsOf(drawing)).toEqual(ids);
    expect(idsOf(drawing)).toEqual([a, c]);
    expect(b.pixel([200, 200])).toEqual(RED);

    drawing.undo();
    expect(shapeOf(drawing, a)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(idsOf(drawing)).toEqual(ids);
    expect(b.pixel([200, 200])).toEqual(BLUE);

    drawing.redo();
    expect(shapeOf(drawing, a)?.style).toEqual({ fillStyle: "#cc3333" });
    expect(idsOf(drawing)).toEqual(ids);
    expect(b.pixel([200, 200])).toEqual(RED);
    expect(drawing.canRedo).toBe(false);

    expect(undoAll(drawing)).toBe(3);
  });

  it("keeps the id usable: shapeAt, a move and remove after the restyle", () => {
    const b = board({ tool: moveTool() });
    const { drawing } = b;
    const square = addShape(drawing, SQ, { fillStyle: "#3366cc" });
    drawing.update([{ id: square, style: { fillStyle: "#cc3333" } }]);
    expect(shapeAt(drawing.shapes, 200, 200)?.id).toBe(square);
    expect(shapeOf(drawing, square)?.transform).toBeUndefined();

    b.drag([200, 200], [300, 250]);
    expect(idsOf(drawing)).toEqual([square]);
    expect(shapeOf(drawing, square)?.transform?.[4]).toBe(100);
    expect(shapeOf(drawing, square)?.style).toEqual({ fillStyle: "#cc3333" });

    expect(drawing.remove([square])).toEqual([square]);
    expect(idsOf(drawing)).toEqual([]);
  });

  it("throws an error isValidationError recognizes, and writes nothing, for a bad style", () => {
    const { drawing, changes } = board();
    const square = addShape(drawing, SQ, { fillStyle: "#3366cc", lineWidth: 3 });
    const before = JSON.stringify(drawing);
    changes.length = 0;

    const bad = [
      { lineWidth: -1 },
      { globalAlpha: 2 },
      { lineCap: "pointy" },
      { strokeStyle: 5 },
      { lineDash: [1, -1] },
      { colour: "#fff" },
    ];
    for (const style of bad) {
      const error = catches(() => drawing.update([{ id: square, style: style as PathStyle }]));
      expect(isValidationError(error), JSON.stringify(style)).toBe(true);
    }
    const notAnObject = catches(() =>
      drawing.update([{ id: square, style: "fillStyle" as unknown as PathStyle }]),
    );
    expect(notAnObject).toBeInstanceOf(TypeError);
    const mixed = catches(() =>
      drawing.update([{ id: square, style: { fillStyle: "#cc3333", lineWidth: -1 } }]),
    );
    expect(isValidationError(mixed)).toBe(true);
    if (isValidationError(mixed)) expect(mixed.issues[0]?.path).toMatch(/style\.lineWidth$/);

    expect(JSON.stringify(drawing)).toBe(before);
    expect(shapeOf(drawing, square)?.style).toEqual({ fillStyle: "#3366cc", lineWidth: 3 });
    expect(changes).toEqual([]);
    expect(drawing.canRedo).toBe(false);
    expect(undoAll(drawing)).toBe(1);
  });

  it("throws TypeError, and changes nothing, for an id that no shape of this drawing has", () => {
    const { drawing, changes } = board();
    const other = board({}, undefined).drawing;
    const square = addShape(drawing, SQ, { fillStyle: "#3366cc" });
    const foreign = addShape(other, SQ, { fillStyle: "#3366cc" });
    const removed = addShape(drawing, "M0 0L10 10", { strokeStyle: "#111" });
    drawing.remove([removed]);
    changes.length = 0;

    for (const id of [foreign, removed, "nope"]) {
      expect(
        catches(() => drawing.update([{ id, style: { fillStyle: "#cc3333" } }])),
      ).toBeInstanceOf(TypeError);
    }
    expect(shapeOf(other, foreign)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(shapeOf(drawing, square)?.style).toEqual({ fillStyle: "#3366cc" });
    expect(changes).toEqual([]);
  });

  it("does nothing for the style the shape already has: no undo step, no call of onChange", () => {
    const { drawing, changes } = board();
    const line = addShape(drawing, "M100 100L300 100", {
      strokeStyle: "#111111",
      lineWidth: 4,
      lineDash: [8, 4],
    });
    changes.length = 0;

    drawing.update([{ id: line, style: {} }]);
    drawing.update([{ id: line, style: { strokeStyle: "#111111" } }]);
    drawing.update([{ id: line, style: { lineWidth: 4, lineDash: [8, 4] } }]);
    drawing.update([{ id: line, style: { fillStyle: undefined } }]);
    expect(changes).toEqual([]);
    expect(undoAll(drawing)).toBe(1);
  });

  it("copies what it is given: changing the style or its lineDash afterwards changes nothing", () => {
    const { drawing } = board();
    const line = addShape(drawing, "M100 100L300 100", { strokeStyle: "#111111" });
    const dash = [8, 4];
    const style: PathStyle = { lineDash: dash };
    drawing.update([{ id: line, style }]);
    dash.push(99);
    expect(shapeOf(drawing, line)?.style).toEqual({ strokeStyle: "#111111", lineDash: [8, 4] });
  });
});

describe("drawing.update({ transform })", () => {
  const RECT = "M100 100L300 100L300 200L100 200Z";
  const RECT_STYLE = { strokeStyle: "#000", lineWidth: 2 };
  const transformOf = (b: Board, id: string) => shapeOf(b.drawing, id)?.transform;

  it("moves and resizes a shape as one undo step, and the shape keeps its id", () => {
    const b = board();
    const id = addShape(b.drawing, RECT, RECT_STYLE);
    b.changes.length = 0;
    b.drawing.update([{ id, transform: { a: 2, d: 2, e: 10, f: -20 } }]);
    expect(idsOf(b.drawing)).toEqual([id]);
    expect(transformOf(b, id)).toEqual([2, 0, 0, 2, 10, -20]);
    expect(b.changes).toHaveLength(1);
    b.drawing.undo();
    expect(transformOf(b, id)).toBeUndefined();
    expect(idsOf(b.drawing)).toEqual([id]);
    b.drawing.redo();
    expect(transformOf(b, id)).toEqual([2, 0, 0, 2, 10, -20]);
  });

  it("takes the 6 numbers, and a DOMMatrix, and the shape keeps its line width as written", () => {
    const b = board();
    const id = addShape(b.drawing, "M10 10L20 10", RECT_STYLE);
    b.drawing.update([{ id, transform: new DOMMatrix().translate(5, 0).scale(3) }]);
    expect(transformOf(b, id)).toEqual([3, 0, 0, 3, 5, 0]);
    expect(b.drawing.toSVG()).toContain('transform="matrix(3 0 0 3 5 0)"');
    expect(shapeOf(b.drawing, id)?.style).toEqual(RECT_STYLE);

    b.drawing.update([{ id, transform: [1, 0, 0, 1, 7, 8] }]);
    expect(transformOf(b, id)).toEqual([1, 0, 0, 1, 7, 8]);
  });

  it("does nothing for the transform the shape has, and back to the identity removes it", () => {
    const b = board();
    const id = addShape(b.drawing, RECT, RECT_STYLE);
    b.changes.length = 0;
    b.drawing.update([{ id, transform: {} }]);
    expect(b.changes).toEqual([]);
    b.drawing.update([{ id, transform: { a: 2, d: 2 } }]);
    b.drawing.update([{ id, transform: { a: 2, d: 2 } }]);
    expect(b.changes).toHaveLength(1);
    b.drawing.update([{ id, transform: new DOMMatrix() }]);
    expect(transformOf(b, id)).toBeUndefined();
    expect(Object.values(saved(b.drawing).shapes)[0]?.transform).toBeUndefined();
  });

  it.each([
    ["a rotation", { a: 0, b: 1, c: -1, d: 0 }, [0, 1, -1, 0, 0, 0]],
    ["a flip", { a: -1, d: -1 }, [-1, 0, 0, -1, 0, 0]],
    ["a flip of one side", { a: 1, d: -1 }, [1, 0, 0, -1, 0, 0]],
    ["a skew", { c: 0.5 }, [1, 0, 0.5, 1, 0, 0]],
    ["a stretch", { a: 2, d: 1 }, [2, 0, 0, 1, 0, 0]],
  ])("writes %s as one undo step, and undo takes it back", (_, transform, expected) => {
    const b = board();
    const id = addShape(b.drawing, RECT, RECT_STYLE);
    b.changes.length = 0;
    b.drawing.update([{ id, transform }]);
    expect(transformOf(b, id)).toEqual(expected);
    expect(b.changes).toHaveLength(1);
    b.drawing.undo();
    expect(transformOf(b, id)).toBeUndefined();
  });

  it("draws a rotated shape where the rotation puts it", () => {
    const b = board();
    const id = addShape(b.drawing, RECT, { fillStyle: "#3366cc" });
    expect(b.pixel([150, 150])).toEqual(BLUE);
    expect(b.pixel([250, 250])).toEqual(NOTHING);
    b.drawing.update([{ id, transform: { a: 0, b: 1, c: -1, d: 0, e: 400, f: 0 } }]);
    expect(b.pixel([250, 250])).toEqual(BLUE);
    expect(b.pixel([150, 150])).toEqual(NOTHING);
  });

  it.each([
    ["NaN", { e: Number.NaN }, RangeError],
    ["Infinity", { a: Number.POSITIVE_INFINITY, d: Number.POSITIVE_INFINITY }, RangeError],
    ["a string", { e: "5" as unknown as number }, TypeError],
  ])("throws an error for %s, and writes nothing", (_, transform, error) => {
    const b = board();
    const id = addShape(b.drawing, RECT, RECT_STYLE);
    b.changes.length = 0;
    expect(() => b.drawing.update([{ id, transform }])).toThrow(error);
    expect(b.changes).toEqual([]);
    expect(b.drawing.canUndo).toBe(true);
    b.drawing.undo();
    expect(b.drawing.canUndo).toBe(false);
  });

  describe("a resized shape", () => {
    function scaledLine() {
      const b = board();
      const id = addShape(b.drawing, "M0 50L100 50", RECT_STYLE);
      b.drawing.update([{ id, transform: { a: 4, d: 4 } }]);
      return { ...b, id };
    }

    it("is hit by shapeAt within the tolerance in drawing units", () => {
      const { drawing, id } = scaledLine();
      expect(shapeAt(drawing.shapes, 300, 207, 4)?.id).toBe(id);
      expect(shapeAt(drawing.shapes, 300, 209, 4)).toBeUndefined();
    });
  });
});

describe("drawing.update({ z })", () => {
  function three() {
    const b = board();
    const [a, c, d] = ["a", "b", "c"].map((id) =>
      addShape(b.drawing, "M0 0L10 10", { strokeStyle: id }),
    ) as [string, string, string];
    return { ...b, ids: [a, c, d] as const };
  }

  it("puts a shape just above or just below another shape, as one undo step and one call of onChange", () => {
    const { drawing, ids, changes } = three();
    const [a, b, c] = ids;
    changes.length = 0;

    drawing.update([{ id: a, z: { above: c } }]);
    expect(idsOf(drawing)).toEqual([b, c, a]);
    drawing.update([{ id: a, z: { below: b } }]);
    expect(idsOf(drawing)).toEqual([a, b, c]);
    expect(changes).toHaveLength(2);

    drawing.undo();
    expect(idsOf(drawing)).toEqual([b, c, a]);
    drawing.redo();
    expect(idsOf(drawing)).toEqual([a, b, c]);
  });
});
// 時間を測るための一時的な行

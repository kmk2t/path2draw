import {
  type Drawing,
  type DrawingChange,
  type DrawingData,
  isValidationError,
  moveTool,
  penTool,
  shapeAt,
} from "path2draw";
import { describe, expect, it } from "vitest";
import { board, boxOf, catches, NOTHING, RED, saved, undoSteps } from "../../testing/pen-input.ts";
import { idsOf, shapeOf } from "../../testing/shapes.ts";

const SQUARE = "M100 100L300 100L300 300L100 300Z";
const RIGHT_SQUARE = "M400 100H600V300H400Z";
const red = { fillStyle: "#c33" };
const blue = { fillStyle: "#36c" };

function changesOf(drawing: Drawing): DrawingChange[] {
  const calls: DrawingChange[] = [];
  drawing.onChange((change) => calls.push(change));
  return calls;
}

function threeSquares() {
  const b = board();
  b.drawing.update([
    { id: "a", d: SQUARE, style: red },
    { id: "b", d: RIGHT_SQUARE, style: blue },
    { id: "c", d: "M100 350H300V550H100Z", style: red },
  ]);
  return b;
}

describe("shapes by id", () => {
  it("keeps the id of a shape a tool drew through a move, new path data, undo and redo", () => {
    const b = board({ tool: penTool({ lineWidth: 12 }) });
    b.stroke([
      [100, 100],
      [200, 150],
      [300, 200],
    ]);
    const [id] = idsOf(b.drawing);
    expect(id).toMatch(/^[\w-]{1,64}$/);

    b.drawing.tool = moveTool();
    b.drag([200, 150], [260, 190]);
    expect(idsOf(b.drawing)).toEqual([id]);
    expect(shapeOf(b.drawing, id as string)?.transform).toEqual([1, 0, 0, 1, 60, 40]);

    b.drawing.update([{ id: id as string, d: "M0 0L50 50" }]);
    expect(idsOf(b.drawing)).toEqual([id]);
    expect(undoSteps(b.drawing)).toBe(3);
    b.drawing.undo();
    b.drawing.undo();
    b.drawing.undo();
    expect(idsOf(b.drawing)).toEqual([]);
    b.drawing.redo();
    b.drawing.redo();
    b.drawing.redo();
    expect(idsOf(b.drawing)).toEqual([id]);
    expect(shapeOf(b.drawing, id as string)).toMatchObject({
      d: "M0 0L50 50",
      transform: [1, 0, 0, 1, 60, 40],
    });
  });

  it("gives the same shapes and selection until they change, and a shape that did not change stays the same object", () => {
    const b = threeSquares();
    const shapes = b.drawing.shapes;
    expect(b.drawing.shapes).toBe(shapes);
    expect(Object.isFrozen(shapes[0])).toBe(true);
    b.drawing.select(["a"]);
    const selection = b.drawing.selection;
    expect(b.drawing.selection).toBe(selection);
    expect(selection.shapes[0]).toBe(shapes[0]);

    b.drawing.update([{ id: "b", style: { fillStyle: "#2f9e44" } }]);
    expect(b.drawing.shapes).not.toBe(shapes);
    expect(b.drawing.shapes[0]).toBe(shapes[0]);
    expect(b.drawing.shapes[1]).not.toBe(shapes[1]);
    expect(b.drawing.shapes[2]).toBe(shapes[2]);
    expect(b.drawing.selection.shapes[0]).toBe(shapes[0]);
  });

  it("getByIds gives the shapes in the order of the ids and leaves out an id that is not there", () => {
    const b = threeSquares();
    expect(b.drawing.getByIds(["c", "gone", "a"]).map((shape) => shape.id)).toEqual(["c", "a"]);
    expect(b.drawing.getByIds(["b"])[0]).toBe(b.drawing.shapes[1]);
    expect(b.drawing.getByIds([])).toEqual([]);
    expect(catches(() => b.drawing.getByIds("a" as never))).toBeInstanceOf(TypeError);
  });
});

describe("update", () => {
  it("merges into a shape and adds another, as one undo step with one call of onChange", () => {
    const b = board();
    b.drawing.update([
      { id: "a", d: SQUARE, style: { fillStyle: "#c33", strokeStyle: "#000", lineWidth: 2 } },
    ]);
    const calls = changesOf(b.drawing);
    b.drawing.update([
      { id: "a", style: { strokeStyle: undefined, lineWidth: 4 } },
      { id: "b", d: RIGHT_SQUARE, style: blue },
    ]);
    expect(calls).toHaveLength(1);
    const [call] = calls as [DrawingChange];
    expect(Object.keys(call.shapes).sort()).toEqual(["a", "b"]);
    expect(call.shapes.a).toBe(shapeOf(b.drawing, "a"));
    expect(call).toMatchObject({ selection: false, view: false });
    expect(shapeOf(b.drawing, "a")).toEqual({
      id: "a",
      z: expect.any(String),
      d: SQUARE,
      style: { fillStyle: "#c33", lineWidth: 4 },
    });
    expect(idsOf(b.drawing)).toEqual(["a", "b"]);

    b.drawing.undo();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.shapes).toEqual({ a: shapeOf(b.drawing, "a"), b: null });
    expect(idsOf(b.drawing)).toEqual(["a"]);
    expect(shapeOf(b.drawing, "a")?.style).toEqual({
      fillStyle: "#c33",
      strokeStyle: "#000",
      lineWidth: 2,
    });
    b.drawing.undo(); // the step that added "a": the update above was one step
    expect(idsOf(b.drawing)).toEqual([]);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("throws and writes nothing when one item is wrong", () => {
    const b = threeSquares();
    const before = b.drawing.shapes;
    const calls = changesOf(b.drawing);
    const tries = [
      () =>
        b.drawing.update([
          { id: "a", style: blue },
          { id: "d", d: "M0 0X" },
        ]),
      () =>
        b.drawing.update([
          { id: "a", style: blue },
          { id: "b", style: { lineWidth: -1 } },
        ]),
      () =>
        b.drawing.update([
          { id: "a", style: blue },
          { id: "not an id!", d: SQUARE },
        ]),
      () => b.drawing.update([{ id: "a", style: blue }, { id: "d" } as never]),
      () =>
        b.drawing.update([
          { id: "a", style: blue },
          { id: "b", z: { above: "gone" } },
        ]),
      () => b.drawing.update([{ id: "a", transform: [1, 0, 0, 1, Number.NaN, 0] }]),
    ];
    expect(isValidationError(catches(tries[0] as () => void))).toBe(true);
    expect(isValidationError(catches(tries[1] as () => void))).toBe(true);
    expect(isValidationError(catches(tries[2] as () => void))).toBe(true);
    expect(catches(tries[3] as () => void)).toBeInstanceOf(TypeError);
    expect(catches(tries[4] as () => void)).toBeInstanceOf(RangeError);
    expect(catches(tries[5] as () => void)).toBeInstanceOf(RangeError);
    expect(b.drawing.shapes).toBe(before);
    expect(calls).toEqual([]);
    expect(undoSteps(b.drawing)).toBe(1);
  });

  it("names the item that is wrong in the message of what it throws", () => {
    const b = threeSquares();
    const ok = { id: "a", style: blue };
    const messageOf = (item: unknown) =>
      (catches(() => b.drawing.update([ok, item as never])) as Error).message;
    expect(messageOf({ id: "d", d: "M0 0X" })).toBe(
      "drawing.update: shapes[1]: d: not a command letter: X (at character 5 of 5)",
    );
    expect(messageOf({ id: "b", style: { lineWidth: -1 } })).toContain(
      "drawing.update: shapes[1]: shape.style.lineWidth:",
    );
    expect(messageOf({ id: "not an id!", d: SQUARE })).toContain(
      "drawing.update: shapes[1]: shape.id:",
    );
    expect(messageOf({ id: "b", hidden: 1 })).toBe(
      "drawing.update: shapes[1].hidden: pass true or false",
    );
    expect(messageOf({ id: "b", style: "red" })).toBe(
      "drawing.update: shapes[1].style: pass an object",
    );
    expect(messageOf({ id: "b", z: { above: "gone" } })).toBe(
      'drawing.update: shapes[1].z: no shape in the drawing has the id "gone"',
    );
    const preview = catches(() => b.drawing.preview({ d: "M0 0X" })) as Error;
    expect(preview.message).toContain("drawing.preview: d:");
    expect(isValidationError(preview) && preview.issues[0]?.path).toBe("d");
  });

  it("makes no undo step and no call of onChange when nothing changes", () => {
    const b = threeSquares();
    const calls = changesOf(b.drawing);
    b.drawing.update([{ id: "a", d: SQUARE, style: red }]);
    b.drawing.update([]);
    expect(calls).toEqual([]);
    expect(undoSteps(b.drawing)).toBe(1);
  });

  it("moves one shape in the stack with z above or below, and changes no other z", () => {
    const b = threeSquares();
    const z = (id: string) => shapeOf(b.drawing, id)?.z;
    const [za, zb, zc] = [z("a"), z("b"), z("c")];

    b.drawing.update([{ id: "a", z: { above: "c" } }]);
    expect(idsOf(b.drawing)).toEqual(["b", "c", "a"]);
    expect(z("a")).not.toBe(za);
    expect([z("b"), z("c")]).toEqual([zb, zc]);

    b.drawing.update([{ id: "a", z: { below: "c" } }]);
    expect(idsOf(b.drawing)).toEqual(["b", "a", "c"]);
    expect([z("b"), z("c")]).toEqual([zb, zc]);

    const zaNow = z("a");
    b.drawing.update([{ id: "b", z: { above: "c" } }]);
    expect(idsOf(b.drawing)).toEqual(["a", "c", "b"]);
    expect([z("a"), z("c")]).toEqual([zaNow, zc]);
    expect(undoSteps(b.drawing)).toBe(4);
  });

  it("draws a rotated shape, and keeps the identity as no transform", () => {
    const b = board();
    // a bar along x, turned a quarter to point down from (400, 100)
    b.drawing.update([
      { id: "bar", d: "M0 -20H200V20H0Z", style: red, transform: [0, 1, -1, 0, 400, 100] },
    ]);
    expect(b.pixel([400, 250])).toEqual(RED);
    expect(b.pixel([550, 100])).toEqual(NOTHING);
    expect(boxOf(b.drawing, "bar")).toEqual([380, 100, 40, 200]);

    b.drawing.update([{ id: "bar", transform: new DOMMatrix() }]);
    expect(shapeOf(b.drawing, "bar")).not.toHaveProperty("transform");
    expect(saved(b.drawing).shapes.bar).not.toHaveProperty("transform");
    b.drawing.update([{ id: "bar", transform: [2, 0, 0, 2, 0, 200] }]);
    b.drawing.update([{ id: "bar", transform: [1, 0, 0, 1, 0, 0] }]);
    expect(shapeOf(b.drawing, "bar")).not.toHaveProperty("transform");
  });
});

describe("remove", () => {
  it("returns the ids it removed, and undo brings them back with their ids and places", () => {
    const b = threeSquares();
    const before = b.drawing.shapes;
    const calls = changesOf(b.drawing);
    expect([...b.drawing.remove(["c", "gone", "a"])].sort()).toEqual(["a", "c"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.shapes).toEqual({ a: null, c: null });
    expect(idsOf(b.drawing)).toEqual(["b"]);

    expect(b.drawing.remove(["gone"])).toEqual([]);
    expect(calls).toHaveLength(1);

    b.drawing.undo();
    expect(b.drawing.shapes).toEqual(before);
    expect(catches(() => b.drawing.remove("a" as never))).toBeInstanceOf(TypeError);
  });
});

describe("select and selection", () => {
  it("leaves out an id it cannot select, and a shape that is hidden, locked or removed leaves the selection", () => {
    const b = threeSquares();
    expect(b.drawing.select(["a", "gone"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual(["a"]);

    b.drawing.update([{ id: "b", hidden: true }]);
    expect(b.drawing.select(["b", "c"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual(["c"]);

    b.drawing.update([{ id: "b", hidden: false }]);
    expect(shapeOf(b.drawing, "b")).not.toHaveProperty("hidden");
    expect(b.drawing.select(["a", "b", "c"])).toBe(true);
    expect([...b.drawing.selection.ids].sort()).toEqual(["a", "b", "c"]);

    b.drawing.update([{ id: "a", hidden: true }]);
    expect([...b.drawing.selection.ids].sort()).toEqual(["b", "c"]);
    b.drawing.update([{ id: "b", locked: true }]);
    expect(b.drawing.selection.ids).toEqual(["c"]);
    b.drawing.remove(["c"]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(b.drawing.selection.bounds).toBeNull();

    expect(b.drawing.select([])).toBe(true);
    expect(catches(() => b.drawing.select("a" as never))).toBeInstanceOf(TypeError);
  });

  it("follows a shape that is being moved, while shapes and onChange get it when the press ends", () => {
    const b = threeSquares();
    b.drawing.tool = moveTool();
    const calls = changesOf(b.drawing);
    b.fire("pointerdown", [200, 200]);
    b.fire("pointermove", [230, 240]);
    b.fire("pointermove", [260, 280]);
    expect(b.drawing.selection.ids).toEqual(["a"]);
    expect(b.drawing.selection.shapes[0]?.transform).toEqual([1, 0, 0, 1, 60, 80]);
    expect(b.drawing.selection).toBe(b.drawing.selection);
    const box = b.drawing.selection.bounds;
    expect(box && [box.x, box.y]).toEqual([160, 180]);
    expect(shapeOf(b.drawing, "a")).not.toHaveProperty("transform");
    expect(calls.map((change) => Object.keys(change.shapes))).toEqual([[]]); // the press selected it

    b.fire("pointerup", [260, 280]);
    expect(shapeOf(b.drawing, "a")?.transform).toEqual([1, 0, 0, 1, 60, 80]);
    expect(b.drawing.selection.shapes[0]).toBe(shapeOf(b.drawing, "a"));
    expect(calls).toHaveLength(2);
    expect(Object.keys(calls[1]?.shapes ?? {})).toEqual(["a"]);
  });

  it("gives the box of the curve as drawn, without the width of the line", () => {
    const b = board();
    b.drawing.update([
      {
        id: "curve",
        d: "M100 100C150 0 250 0 300 100",
        style: { strokeStyle: "#000", lineWidth: 20 },
        transform: [2, 0, 0, 2, 10, 20],
      },
      { id: "box", d: "M700 500H750V550H700Z", style: red },
    ]);
    expect(boxOf(b.drawing, "curve")).toEqual([210, 70, 400, 150]);
    b.drawing.select(["curve", "box"]);
    const bounds = b.drawing.selection.bounds;
    expect(bounds && [bounds.x, bounds.y, bounds.width, bounds.height]).toEqual([
      210, 70, 540, 480,
    ]);
  });
});

describe("onChange", () => {
  it("is not called at once, nor for the tool, the color or a preview, and once when a press ends", () => {
    const b = board({ tool: penTool() });
    const calls = changesOf(b.drawing);
    b.drawing.preview({ d: SQUARE, style: red });
    b.drawing.preview(null);
    b.drawing.color = "#123456";
    b.drawing.tool = penTool({ lineWidth: 6 });
    expect(calls).toEqual([]);

    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 150]);
    b.fire("pointermove", [300, 100]);
    expect(calls).toEqual([]);
    b.fire("pointerup", [300, 100]);
    expect(calls).toHaveLength(1);
    const [id] = idsOf(b.drawing);
    expect(calls[0]).toEqual({
      shapes: { [id as string]: b.drawing.shapes[0] },
      selection: false,
      view: false,
    });

    b.drawing.undo();
    expect(calls[1]?.shapes).toEqual({ [id as string]: null });
  });

  it("tells when the selection or the view changed, and stops when asked", () => {
    const b = threeSquares();
    const calls = changesOf(b.drawing);
    b.drawing.select(["a"]);
    expect(calls).toEqual([{ shapes: {}, selection: true, view: false }]);
    b.drawing.select(["a"]);
    expect(calls).toHaveLength(1);

    b.drawing.changeCanvas({ zoom: 2 });
    expect(calls[1]).toEqual({ shapes: {}, selection: false, view: true });

    const more: DrawingChange[] = [];
    const stop = b.drawing.onChange((change) => {
      more.push(change);
      if (change.view) b.drawing.select([]); // the listener may call the drawing
    });
    b.drawing.changeCanvas({ reset: true });
    expect(more.map((change) => [change.view, change.selection])).toEqual([
      [true, false],
      [false, true],
    ]);
    stop();
    stop();
    b.drawing.select(["b"]);
    expect(more).toHaveLength(2);
    expect(calls).toHaveLength(5);
  });

  it("throws TypeError for a listener that is not a function", () => {
    const b = board();
    for (const bad of [undefined, null, "change", {}]) {
      const error = catches(() => b.drawing.onChange(bad as never));
      expect(error, String(bad)).toBeInstanceOf(TypeError);
      expect((error as TypeError).message).toBe("drawing.onChange: pass a function");
    }
  });
});

describe("changeCanvas", () => {
  it("zooms at a point, scrolls, clamps and resets, with one call of onChange for each change", () => {
    const b = board();
    const calls = changesOf(b.drawing);
    const rect = b.canvas.getBoundingClientRect();
    const client = (x: number, y: number) => ({
      clientX: rect.left + (x * rect.width) / 800,
      clientY: rect.top + (y * rect.height) / 600,
    });
    const before = client(200, 150);

    b.drawing.changeCanvas({ zoom: 2, at: { x: 200, y: 150 } });
    expect(b.drawing.view.zoom).toBe(2);
    const kept = b.drawing.pointOf(before);
    expect([kept.x, kept.y]).toEqual([expect.closeTo(200, 6), expect.closeTo(150, 6)]);
    expect(calls).toHaveLength(1);

    const left = b.drawing.pointOf(client(0, 0)).x;
    b.drawing.changeCanvas({ scrollBy: { x: 40, y: 0 } });
    expect(b.drawing.pointOf(client(0, 0)).x).toBeCloseTo(left + 40, 6);
    expect(calls).toHaveLength(2);

    b.drawing.changeCanvas({ zoom: 100 });
    expect(b.drawing.view.zoom).toBe(b.drawing.view.maxZoom);
    expect(b.drawing.view.maxZoom).toBe(8);
    expect(calls).toHaveLength(3);

    b.drawing.changeCanvas({ reset: true });
    expect(b.drawing.view.zoom).toBe(1);
    expect(b.drawing.pointOf(client(0, 0)).x).toBeCloseTo(0, 6);
    expect(calls).toHaveLength(4);

    b.drawing.changeCanvas({ zoom: 1 });
    b.drawing.changeCanvas({});
    expect(calls).toHaveLength(4);
    expect(calls.every((change) => change.view && !change.selection)).toBe(true);
    expect(b.drawing.view.fit).toBe("contain");
  });

  it("throws TypeError and keeps the view for a change of another form", () => {
    const b = board();
    b.drawing.changeCanvas({ zoom: 2 });
    const before = b.drawing.view;
    const calls = changesOf(b.drawing);
    for (const bad of [
      undefined,
      null,
      2,
      { reset: 1 },
      { zoom: 3, at: [0, 0] },
      { zoom: 3, at: null },
      { scrollBy: 40 },
      { zoom: 3, fit: "cover" },
    ]) {
      const error = catches(() => b.drawing.changeCanvas(bad as never));
      expect(error, JSON.stringify(bad)).toBeInstanceOf(TypeError);
      expect((error as TypeError).message).toContain("drawing.changeCanvas:");
    }
    expect(b.drawing.view).toBe(before);
    expect(calls).toEqual([]);
  });
});

describe("shapeAt", () => {
  it("finds the topmost shape that can be hit", () => {
    const b = board();
    b.drawing.update([
      { id: "under", d: SQUARE, style: red },
      { id: "line", d: "M50 200H350", style: { strokeStyle: "#000", lineWidth: 10 } },
      { id: "hidden", d: SQUARE, style: blue, hidden: true },
    ]);
    const at = (x: number, y: number, tolerance?: number) =>
      shapeAt(b.drawing.shapes, x, y, tolerance)?.id;
    expect(at(200, 150)).toBe("under");
    expect(at(200, 208)).toBe("line"); // half the width and the tolerance of 4
    expect(at(200, 208, 0)).toBe("under");
    expect(at(30, 200)).toBeUndefined();
    expect(at(200, 225)).toBe("under");
    expect(at(200, 225, 25)).toBe("line");

    b.drawing.update([{ id: "line", locked: true }]);
    expect(at(200, 204)).toBe("under");
    b.drawing.update([{ id: "under", transform: [1, 0, 0, 1, 400, 0] }]);
    expect(at(200, 150)).toBeUndefined();
    expect(at(600, 150)).toBe("under");

    const copy = JSON.parse(JSON.stringify(b.drawing.shapes));
    expect(shapeAt(copy, 600, 150)?.id).toBe("under");
    expect(shapeAt(b.drawing.shapes, Number.NaN, 0)).toBeUndefined();
    expect(catches(() => shapeAt(b.drawing.shapes, "1" as never, 0))).toBeInstanceOf(TypeError);
  });
});

describe("saved drawings", () => {
  const data = {
    schema: 1,
    width: 800,
    height: 600,
    shapes: {
      s1: {
        type: "stroke",
        id: "s1",
        z: "a",
        points: [100, 100, 200, 150, 300, 100],
        style: { strokeStyle: "#c33", lineWidth: 8 },
        transform: [1, 0, 0, 1, 10, 0],
        locked: true,
      },
      p1: {
        type: "path",
        id: "p1",
        z: "b",
        d: "m400 400h100v100h-100z",
        style: { fillStyle: "#36c" },
        transform: [1, 0, 0, 1, 0, 20],
      },
    },
  };

  it("loads a line saved as points as path data, and keeps its id, style, place and lock", () => {
    const b = board({ data: data as unknown as DrawingData });
    expect(idsOf(b.drawing)).toEqual(["s1", "p1"]);
    const line = shapeOf(b.drawing, "s1");
    expect(line).toMatchObject({
      id: "s1",
      z: "a",
      style: { strokeStyle: "#c33", lineWidth: 8 },
      transform: [1, 0, 0, 1, 10, 0],
      locked: true,
    });
    expect(line?.d).toMatch(/^M/);
    expect(b.inked([110, 100], 3)).toBe(true);

    const out = saved(b.drawing);
    expect(JSON.stringify(out)).not.toContain('"stroke"');
    expect(out.shapes.s1).not.toHaveProperty("points");
    expect(out.shapes.s1?.type).toBe("path");
  });

  it("saves a drawing of path data as it was loaded", () => {
    const only = { ...data, shapes: { p1: data.shapes.p1 } };
    const b = board({ data: only as unknown as DrawingData });
    expect(saved(b.drawing)).toEqual({ ...only, schema: 2 });
  });
});
// 時間を測るための一時的な行

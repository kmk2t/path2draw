import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
// colocation-ignore: the tools act on a real drawing of draw
import { type Drawing, draw } from "../index.ts";
import { runTool, TOOLS } from "./tools.ts";

const toolNamed = (name: string) => {
  const tool = TOOLS.find((each) => each.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool;
};

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface ShapeOut {
  id: string;
  bounds: Box | null;
  style: Record<string, unknown>;
  hidden?: boolean;
  locked?: boolean;
}
interface EditOut {
  added: string[];
  changed: string[];
  removed: string[];
  undoSteps: number;
  shapes: ShapeOut[];
  canUndo: boolean;
  canRedo: boolean;
  error?: string;
  issues?: { path: string; message: string; offset?: number }[];
}
interface StepsOut {
  undone?: number;
  redone?: number;
  shapes: ShapeOut[];
  canUndo: boolean;
  canRedo: boolean;
}

const edit = (drawing: Drawing, input: unknown) =>
  runTool(toolNamed("path2draw_edit_shapes"), drawing, input) as EditOut;
const undo = (drawing: Drawing, input?: unknown) =>
  runTool(toolNamed("path2draw_undo"), drawing, input) as StepsOut;
const redo = (drawing: Drawing, input?: unknown) =>
  runTool(toolNamed("path2draw_redo"), drawing, input) as StepsOut;

const boundsOf = (out: { shapes: ShapeOut[] }, id: string) =>
  out.shapes.find((shape) => shape.id === id)?.bounds;

let drawing: Drawing;
beforeEach(() => {
  drawing = draw(fakeCanvas(), { width: 400, height: 300 });
});
afterEach(() => {
  drawing.destroy();
  vi.unstubAllGlobals();
});

describe("the tools", () => {
  it("are read, edit, undo, redo and export, and only read and export leave the drawing alone", () => {
    expect(TOOLS.map((tool) => [tool.name, tool.annotations.readOnlyHint])).toEqual([
      ["path2draw_read_drawing", true],
      ["path2draw_edit_shapes", false],
      ["path2draw_undo", false],
      ["path2draw_redo", false],
      ["path2draw_export", true],
    ]);
  });

  it("describe every write tool with an input schema, an output schema and an English text", () => {
    for (const name of ["path2draw_edit_shapes", "path2draw_undo", "path2draw_redo"]) {
      const tool = toolNamed(name);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema).toBeDefined();
      expect(tool.description).toMatch(/^[\x20-\x7e]+$/);
    }
  });
});

describe("path2draw_edit_shapes: add", () => {
  it("draws each form where its numbers say", () => {
    const out = edit(drawing, {
      add: [
        { id: "r", rect: { x: 10, y: 20, width: 80, height: 60 } },
        { id: "e", ellipse: { cx: 200, cy: 100, rx: 50, ry: 30 } },
        { id: "l", line: { x1: 5, y1: 6, x2: 105, y2: 56 } },
        {
          id: "p",
          polyline: {
            points: [
              [300, 10],
              [350, 10],
              [350, 90],
            ],
          },
        },
        { id: "c", path: "M0 200h40v30h-40z" },
      ],
    });
    expect(out.error).toBeUndefined();
    expect(out.added).toEqual(["r", "e", "l", "p", "c"]);
    expect(boundsOf(out, "r")).toEqual({ x: 10, y: 20, width: 80, height: 60 });
    expect(boundsOf(out, "e")).toEqual({ x: 150, y: 70, width: 100, height: 60 });
    expect(boundsOf(out, "l")).toEqual({ x: 5, y: 6, width: 100, height: 50 });
    expect(boundsOf(out, "p")).toEqual({ x: 300, y: 10, width: 50, height: 80 });
    expect(boundsOf(out, "c")).toEqual({ x: 0, y: 200, width: 40, height: 30 });
    expect(drawing.shapes.map((shape) => shape.id)).toEqual(["r", "e", "l", "p", "c"]);
  });

  it("closes a polyline when closed is true, and rounds the corners of a rect with radius", () => {
    const out = edit(drawing, {
      add: [
        {
          id: "p",
          polyline: {
            closed: true,
            points: [
              [0, 0],
              [10, 0],
              [10, 10],
            ],
          },
        },
        { id: "r", rect: { x: 0, y: 0, width: 40, height: 40, radius: 8 } },
      ],
    });
    expect(out.error).toBeUndefined();
    expect(drawing.getByIds(["p"])[0]?.d).toMatch(/z$/i);
    edit(drawing, { add: [{ id: "q", rect: { x: 0, y: 0, width: 40, height: 40 } }] });
    const [round, square] = drawing.getByIds(["r", "q"]);
    expect(round?.d).not.toBe(square?.d);
    expect(round?.d).toMatch(/[AQC]/i);
    expect(boundsOf(out, "r")).toEqual({ x: 0, y: 0, width: 40, height: 40 });
  });

  it("makes an id when none is given, and puts a new shape on top", () => {
    edit(drawing, { add: [{ id: "first", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    const out = edit(drawing, { add: [{ line: { x1: 0, y1: 0, x2: 10, y2: 10 } }] });
    expect(out.added).toHaveLength(1);
    expect(out.added[0]).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(out.shapes.map((shape) => shape.id)).toEqual(["first", out.added[0]]);
  });

  it("puts a shape above or below the shape it names", () => {
    edit(drawing, {
      add: [
        { id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } },
        { id: "b", rect: { x: 0, y: 0, width: 10, height: 10 } },
      ],
    });
    const out = edit(drawing, {
      add: [
        { id: "under", rect: { x: 0, y: 0, width: 5, height: 5 }, below: "a" },
        { id: "mid", rect: { x: 0, y: 0, width: 5, height: 5 }, above: "a" },
      ],
    });
    expect(out.shapes.map((shape) => shape.id)).toEqual(["under", "a", "mid", "b"]);
  });

  it("paints a shape without a style as the tools of the app do: the color, line width and fill of the drawing, with round ends and corners", () => {
    drawing.color = "#e11";
    drawing.lineWidth = 6;
    drawing.fill = "#fe0";
    const out = edit(drawing, { add: [{ id: "r", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    expect(out.shapes[0]?.style).toEqual({
      strokeStyle: "#e11",
      lineWidth: 6,
      fillStyle: "#fe0",
      lineCap: "round",
      lineJoin: "round",
    });
  });

  it("leaves out the fill while the drawing has none", () => {
    const out = edit(drawing, { add: [{ id: "r", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    expect(out.shapes[0]?.style).toEqual({
      strokeStyle: "#000",
      lineWidth: 2,
      lineCap: "round",
      lineJoin: "round",
    });
  });

  it("uses the style it is given as it is", () => {
    const out = edit(drawing, {
      add: [
        {
          id: "r",
          rect: { x: 0, y: 0, width: 10, height: 10 },
          style: { fillStyle: "red", lineWidth: 0.5 },
        },
      ],
    });
    expect(out.shapes[0]?.style).toEqual({ fillStyle: "red", lineWidth: 0.5 });
  });
});

describe("path2draw_edit_shapes: change", () => {
  beforeEach(() => {
    edit(drawing, {
      add: [
        { id: "a", rect: { x: 0, y: 0, width: 20, height: 20 } },
        { id: "b", rect: { x: 50, y: 50, width: 20, height: 20 } },
        { id: "c", rect: { x: 100, y: 100, width: 20, height: 20 } },
      ],
    });
  });

  it("moves a shape by a distance, on top of the transform it has", () => {
    const first = edit(drawing, { change: [{ id: "a", moveBy: { dx: 30, dy: 5 } }] });
    expect(first.changed).toEqual(["a"]);
    expect(boundsOf(first, "a")).toEqual({ x: 30, y: 5, width: 20, height: 20 });
    const second = edit(drawing, { change: [{ id: "a", moveBy: { dx: -10, dy: 10 } }] });
    expect(boundsOf(second, "a")).toEqual({ x: 20, y: 15, width: 20, height: 20 });
    drawing.update([{ id: "b", transform: [2, 0, 0, 2, 0, 0] }]);
    const scaled = edit(drawing, { change: [{ id: "b", moveBy: { dx: 10, dy: 0 } }] });
    expect(boundsOf(scaled, "b")).toEqual({ x: 110, y: 100, width: 40, height: 40 });
  });

  it("sets the transform as it is given", () => {
    const out = edit(drawing, { change: [{ id: "a", transform: [1, 0, 0, 1, 7, 8] }] });
    expect(boundsOf(out, "a")).toEqual({ x: 7, y: 8, width: 20, height: 20 });
  });

  it("changes the style: the names given are replaced, the others stay", () => {
    const out = edit(drawing, { change: [{ id: "a", style: { strokeStyle: "blue" } }] });
    expect(out.shapes.find((shape) => shape.id === "a")?.style).toMatchObject({
      strokeStyle: "blue",
      lineWidth: 2,
      lineCap: "round",
    });
  });

  it("changes the shape and keeps its place in the stack and its transform", () => {
    edit(drawing, { change: [{ id: "a", moveBy: { dx: 10, dy: 0 } }] });
    const out = edit(drawing, {
      change: [{ id: "a", ellipse: { cx: 0, cy: 0, rx: 10, ry: 5 } }],
    });
    expect(boundsOf(out, "a")).toEqual({ x: 0, y: -5, width: 20, height: 10 });
    expect(out.shapes.map((shape) => shape.id)).toEqual(["a", "b", "c"]);
  });

  it("draws a changed shape where it says when the transform is reset in the same item", () => {
    edit(drawing, { change: [{ id: "a", moveBy: { dx: 40, dy: 0 } }] });
    const out = edit(drawing, {
      change: [
        { id: "a", rect: { x: 100, y: 0, width: 10, height: 10 }, transform: [1, 0, 0, 1, 0, 0] },
      ],
    });
    expect(boundsOf(out, "a")).toEqual({ x: 100, y: 0, width: 10, height: 10 });
  });

  it("moves a shape in the stack with above and below", () => {
    const up = edit(drawing, { change: [{ id: "a", above: "c" }] });
    expect(up.shapes.map((shape) => shape.id)).toEqual(["b", "c", "a"]);
    const down = edit(drawing, { change: [{ id: "c", below: "b" }] });
    expect(down.shapes.map((shape) => shape.id)).toEqual(["c", "b", "a"]);
  });

  it("hides, shows and locks", () => {
    const hidden = edit(drawing, {
      change: [
        { id: "a", hidden: true },
        { id: "b", locked: true },
      ],
    });
    expect(hidden.shapes.find((shape) => shape.id === "a")?.hidden).toBe(true);
    expect(hidden.shapes.find((shape) => shape.id === "b")?.locked).toBe(true);
    const shown = edit(drawing, { change: [{ id: "a", hidden: false }] });
    expect(shown.shapes.find((shape) => shape.id === "a")?.hidden).toBeUndefined();
  });

  it("changes many shapes in one call as one undo step", () => {
    const out = edit(drawing, {
      change: [
        { id: "a", style: { fillStyle: "red" } },
        { id: "b", style: { fillStyle: "red" } },
        { id: "c", style: { fillStyle: "red" } },
      ],
    });
    expect(out.changed).toEqual(["a", "b", "c"]);
    expect(out.undoSteps).toBe(1);
  });

  it("can move a shape that an add of the same call put in the stack by naming it above", () => {
    const out = edit(drawing, {
      add: [{ id: "n", rect: { x: 0, y: 0, width: 5, height: 5 } }],
      change: [{ id: "a", above: "n" }],
    });
    expect(out.error).toBeUndefined();
    expect(out.shapes.map((shape) => shape.id)).toEqual(["b", "c", "n", "a"]);
  });
});

describe("path2draw_edit_shapes: remove and undo", () => {
  beforeEach(() => {
    edit(drawing, {
      add: [
        { id: "a", rect: { x: 0, y: 0, width: 20, height: 20 } },
        { id: "b", rect: { x: 50, y: 50, width: 20, height: 20 } },
      ],
    });
  });

  it("removes shapes", () => {
    const out = edit(drawing, { remove: ["a"] });
    expect(out.removed).toEqual(["a"]);
    expect(out.undoSteps).toBe(1);
    expect(out.shapes.map((shape) => shape.id)).toEqual(["b"]);
  });

  it("makes two undo steps for an add and a remove of one call, and undo with steps 2 gives the drawing back", () => {
    const before = JSON.stringify(drawing.toJSON());
    const out = edit(drawing, {
      add: [{ id: "n", ellipse: { cx: 10, cy: 10, rx: 5, ry: 5 } }],
      remove: ["a"],
    });
    expect(out.undoSteps).toBe(2);
    expect(out.shapes.map((shape) => shape.id)).toEqual(["b", "n"]);

    const back = undo(drawing, { steps: 2 });
    expect(back.undone).toBe(2);
    expect(JSON.stringify(drawing.toJSON())).toBe(before);
    expect(back.shapes.map((shape) => shape.id)).toEqual(["a", "b"]);
  });

  it("makes no undo step for a call that changes nothing", () => {
    const out = edit(drawing, {});
    expect(out).toMatchObject({ added: [], changed: [], removed: [], undoSteps: 0 });
    const same = edit(drawing, { change: [{ id: "a", hidden: false }] });
    expect(same.undoSteps).toBe(0);
  });

  it("undoes one step by default and says how many it undid", () => {
    edit(drawing, { remove: ["b"] });
    const one = undo(drawing);
    expect(one.undone).toBe(1);
    expect(one.shapes.map((shape) => shape.id)).toEqual(["a", "b"]);
    expect(one.canRedo).toBe(true);
  });

  it("stops undoing when there is nothing more to undo", () => {
    const out = undo(drawing, { steps: 50 });
    expect(out.undone).toBe(1);
    expect(out.canUndo).toBe(false);
    expect(undo(drawing).undone).toBe(0);
  });
});

describe("path2draw_redo", () => {
  it("redoes the steps that undo took back, up to steps", () => {
    edit(drawing, { add: [{ id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    edit(drawing, { add: [{ id: "b", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    edit(drawing, { add: [{ id: "c", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    undo(drawing, { steps: 3 });
    expect(drawing.shapes).toHaveLength(0);

    const two = redo(drawing, { steps: 2 });
    expect(two.redone).toBe(2);
    expect(two.shapes.map((shape) => shape.id)).toEqual(["a", "b"]);
    expect(two.canRedo).toBe(true);

    const rest = redo(drawing, { steps: 5 });
    expect(rest.redone).toBe(1);
    expect(rest.canRedo).toBe(false);
    expect(redo(drawing).redone).toBe(0);
  });

  it("takes one step by default", () => {
    edit(drawing, { add: [{ id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    edit(drawing, { add: [{ id: "b", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    undo(drawing, { steps: 2 });
    expect(redo(drawing).redone).toBe(1);
  });

  it("rejects a steps that is not a whole number from 1 to 50, for undo too", () => {
    for (const steps of [0, 51, 1.5, "2", null]) {
      for (const run of [undo, redo]) {
        const out = run(drawing, { steps }) as unknown as EditOut;
        expect(out.error, `steps ${String(steps)}`).toBeDefined();
        expect(out.issues?.[0]?.path).toBe("steps");
      }
    }
  });
});

describe("path2draw_edit_shapes: a wrong input writes nothing", () => {
  beforeEach(() => {
    edit(drawing, {
      add: [
        { id: "a", rect: { x: 0, y: 0, width: 20, height: 20 } },
        { id: "b", rect: { x: 50, y: 50, width: 20, height: 20 } },
      ],
    });
  });

  const rejected = (input: unknown) => {
    const before = JSON.stringify(drawing.toJSON());
    const canUndo = drawing.canUndo;
    const out = edit(drawing, input);
    expect(out.error).toEqual(expect.any(String));
    expect(JSON.stringify(drawing.toJSON())).toBe(before);
    expect(drawing.canUndo).toBe(canUndo);
    return out;
  };

  it("names the item and the offset of path data that does not parse", () => {
    const out = rejected({
      add: [
        { id: "ok", rect: { x: 0, y: 0, width: 5, height: 5 } },
        { id: "bad", path: "M0 0 L 10 x" },
      ],
    });
    const issue = out.issues?.[0];
    expect(issue?.path).toBe("add[1].path");
    expect(issue?.offset).toBe(10);
  });

  it("names a change that has path data that does not parse", () => {
    const out = rejected({
      change: [
        { id: "a", hidden: true },
        { id: "b", path: "M0 0 Q" },
      ],
    });
    expect(out.issues?.[0]?.path).toBe("change[1].path");
  });

  it("rejects an id that is not in the drawing, for change and remove", () => {
    expect(
      rejected({
        change: [
          { id: "a", hidden: true },
          { id: "zzz", hidden: true },
        ],
      }).issues,
    ).toEqual([expect.objectContaining({ path: "change[1].id" })]);
    expect(rejected({ remove: ["a", "zzz"] }).issues).toEqual([
      expect.objectContaining({ path: "remove[1]" }),
    ]);
  });

  it("rejects an above or below that names no shape", () => {
    expect(
      rejected({ add: [{ rect: { x: 0, y: 0, width: 5, height: 5 }, above: "zzz" }] }).issues?.[0]
        ?.path,
    ).toBe("add[0].above");
    expect(rejected({ change: [{ id: "a", below: "zzz" }] }).issues?.[0]?.path).toBe(
      "change[0].below",
    );
  });

  it("rejects an add with no shape, or with two", () => {
    expect(rejected({ add: [{ id: "n" }] }).issues?.[0]?.path).toBe("add[0]");
    const two = rejected({
      add: [
        { rect: { x: 0, y: 0, width: 5, height: 5 } },
        {
          id: "n",
          rect: { x: 0, y: 0, width: 5, height: 5 },
          line: { x1: 0, y1: 0, x2: 1, y2: 1 },
        },
      ],
    });
    expect(two.issues?.map((issue) => issue.path)).toEqual(["add[1]"]);
  });

  it("rejects a change with two shapes, and a change that changes nothing", () => {
    expect(
      rejected({
        change: [{ id: "a", path: "M0 0L1 1", line: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
      }).issues?.[0]?.path,
    ).toBe("change[0]");
    expect(rejected({ change: [{ id: "a" }] }).issues?.[0]?.path).toBe("change[0]");
  });

  it("rejects an id used twice, an id that is already there, and a change of a removed shape", () => {
    const rect = { rect: { x: 0, y: 0, width: 5, height: 5 } };
    expect(
      rejected({
        add: [
          { id: "n", ...rect },
          { id: "n", ...rect },
        ],
      }).issues?.[0]?.path,
    ).toBe("add[1].id");
    expect(rejected({ add: [{ id: "a", ...rect }] }).issues?.[0]?.path).toBe("add[0].id");
    expect(
      rejected({
        change: [
          { id: "a", hidden: true },
          { id: "a", hidden: false },
        ],
      }).issues?.[0]?.path,
    ).toBe("change[1].id");
    expect(rejected({ remove: ["a", "a"] }).issues?.[0]?.path).toBe("remove[1]");
    expect(rejected({ change: [{ id: "a", hidden: true }], remove: ["a"] }).issues?.[0]?.path).toBe(
      "remove[0]",
    );
  });

  it("rejects an id of the wrong form", () => {
    const out = rejected({ add: [{ id: "has space", rect: { x: 0, y: 0, width: 5, height: 5 } }] });
    expect(out.issues?.[0]?.path).toBe("add[0].id");
  });

  it("rejects numbers that are not finite or not in range", () => {
    expect(
      rejected({ add: [{ rect: { x: 0, y: 0, width: -1, height: 5 } }] }).issues?.[0]?.path,
    ).toBe("add[0].rect.width");
    expect(rejected({ add: [{ ellipse: { cx: 0, cy: 0, rx: 0, ry: 5 } }] }).issues?.[0]?.path).toBe(
      "add[0].ellipse.rx",
    );
    expect(rejected({ add: [{ line: { x1: 0, y1: 0, x2: "5", y2: 1 } }] }).issues?.[0]?.path).toBe(
      "add[0].line.x2",
    );
    expect(
      rejected({ change: [{ id: "a", transform: [1, 0, 0, 1, 0, Number.NaN] }] }).issues?.[0]?.path,
    ).toBe("change[0].transform");
    expect(
      rejected({ change: [{ id: "a", moveBy: { dx: Number.POSITIVE_INFINITY, dy: 0 } }] })
        .issues?.[0]?.path,
    ).toBe("change[0].moveBy.dx");
    expect(rejected({ add: [{ polyline: { points: [[0, 0]] } }] }).issues?.[0]?.path).toBe(
      "add[0].polyline.points",
    );
  });

  it("rejects a style that is wrong, with the item", () => {
    const out = rejected({
      add: [{ rect: { x: 0, y: 0, width: 5, height: 5 }, style: { lineWidth: -3 } }],
    });
    expect(out.issues?.[0]?.path).toMatch(/^add\[0\]\.style/);
  });

  it("rejects more than 100 items in a list, a moveBy with a transform, and a key that is not known", () => {
    const many = Array.from({ length: 101 }, (_, i) => `x${i}`);
    expect(rejected({ remove: many }).issues?.[0]?.path).toBe("remove");
    expect(
      rejected({ change: [{ id: "a", moveBy: { dx: 1, dy: 1 }, transform: [1, 0, 0, 1, 0, 0] }] })
        .issues?.[0]?.path,
    ).toBe("change[0]");
    expect(
      rejected({ add: [{ rect: { x: 0, y: 0, width: 5, height: 5 }, color: "red" }] }).issues?.[0]
        ?.path,
    ).toBe("add[0].color");
    expect(rejected({ add: "a" }).issues?.[0]?.path).toBe("add");
  });

  it("lists every wrong item, not only the first", () => {
    const out = rejected({
      add: [{ path: "M 0 0 L" }, { id: "n" }],
      remove: ["zzz"],
    });
    expect(out.issues?.map((issue) => issue.path)).toEqual(["add[0].path", "add[1]", "remove[0]"]);
  });
});

describe("path2draw_edit_shapes: the writes reach onChange", () => {
  it("calls the listener once for the update and once for the remove of one call", () => {
    edit(drawing, { add: [{ id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    const seen: string[][] = [];
    drawing.onChange((change) => seen.push(Object.keys(change.shapes)));

    edit(drawing, {
      add: [{ id: "n", rect: { x: 0, y: 0, width: 10, height: 10 } }],
      remove: ["a"],
    });
    expect(seen).toEqual([["n"], ["a"]]);
  });

  it("calls the listener once for an edit that only adds and changes", () => {
    edit(drawing, { add: [{ id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    const seen: string[][] = [];
    drawing.onChange((change) => seen.push(Object.keys(change.shapes)));

    edit(drawing, {
      add: [{ id: "n", rect: { x: 0, y: 0, width: 10, height: 10 } }],
      change: [{ id: "a", moveBy: { dx: 5, dy: 0 } }],
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.sort()).toEqual(["a", "n"]);
  });

  it("calls the listener for undo and redo", () => {
    edit(drawing, { add: [{ id: "a", rect: { x: 0, y: 0, width: 10, height: 10 } }] });
    const seen: string[][] = [];
    drawing.onChange((change) => seen.push(Object.keys(change.shapes)));
    undo(drawing);
    redo(drawing);
    expect(seen).toEqual([["a"], ["a"]]);
  });
});

describe("path2draw_edit_shapes: add with only some of the style", () => {
  it("takes the rest from the pen the person draws with", () => {
    drawing.lineWidth = 7;
    const out = edit(drawing, {
      add: [{ id: "a", line: { x1: 0, y1: 0, x2: 10, y2: 10 }, style: { strokeStyle: "#c81e1e" } }],
    });
    expect(out.error).toBeUndefined();
    expect(drawing.getByIds(["a"])[0]?.style).toEqual({
      strokeStyle: "#c81e1e",
      lineWidth: 7,
      lineCap: "round",
      lineJoin: "round",
    });
  });
});

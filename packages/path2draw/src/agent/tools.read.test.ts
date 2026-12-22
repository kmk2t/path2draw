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
const read = (drawing: Drawing, input?: unknown) =>
  runTool(toolNamed("path2draw_read_drawing"), drawing, input) as Record<string, unknown>;
const exported = (drawing: Drawing, input: unknown) =>
  runTool(toolNamed("path2draw_export"), drawing, input) as Record<string, unknown>;

const RECT = "M10 10h80v60h-80z";
const stroke = { strokeStyle: "#000", lineWidth: 2 } as const;

let drawing: Drawing;
beforeEach(() => {
  drawing = draw(fakeCanvas(), { width: 400, height: 300 });
});
afterEach(() => {
  drawing.destroy();
  vi.unstubAllGlobals();
});

describe("path2draw_read_drawing", () => {
  it("gives the size of the drawing, how to read a place, and an empty drawing", () => {
    expect(read(drawing)).toEqual({
      width: 400,
      height: 300,
      coordinates: expect.stringContaining("top-left"),
      shapes: [],
      visibleBounds: null,
      selectedIds: [],
      canUndo: false,
      canRedo: false,
      defaults: { color: "#000", fill: null, lineWidth: 2 },
    });
  });

  it("on an infinite canvas, gives the part in view: its top left, its size, and infinite: true", () => {
    vi.stubGlobal("DOMPoint", class {});
    const infinite = draw(fakeCanvas(800, 600));
    expect(read(infinite)).toMatchObject({
      infinite: true,
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      coordinates: expect.stringContaining("negative"),
    });
    infinite.changeCanvas({ scrollBy: { x: -300, y: 100 }, zoom: 2, at: { x: -300, y: 100 } });
    expect(read(infinite)).toMatchObject({ x: -300, y: 100, width: 400, height: 300 });
    infinite.destroy();
  });

  it("on a sheet, has no x, y and infinite", () => {
    const state = read(drawing);
    expect(state).not.toHaveProperty("infinite");
    expect(state).not.toHaveProperty("x");
  });

  it("gives the box of each shape as it is drawn, with its transform", () => {
    drawing.update([
      { id: "moved", d: RECT, style: stroke, transform: [1, 0, 0, 1, 40, 0] },
      { id: "scaled", d: "M0 0L10 20", style: stroke, transform: [2, 0, 0, 2, 5, 5] },
      { id: "plain", d: "M100 100L150 120", style: stroke },
    ]);
    const { shapes } = read(drawing);
    expect(shapes).toEqual([
      { id: "moved", bounds: { x: 50, y: 10, width: 80, height: 60 }, style: stroke },
      { id: "scaled", bounds: { x: 5, y: 5, width: 20, height: 40 }, style: stroke },
      { id: "plain", bounds: { x: 100, y: 100, width: 50, height: 20 }, style: stroke },
    ]);
  });

  it("gives the text of a text shape, and its box as the bounds", () => {
    const text = { value: "Hello\nworld", size: 10, family: "serif" } as const;
    const fill = { fillStyle: "#123" };
    drawing.update([
      { id: "t", d: "M0 0H40V24H0Z", style: fill, text, transform: [2, 0, 0, 2, 10, 10] },
    ]);
    const { shapes } = read(drawing) as { shapes: { text: object }[] };
    expect(shapes).toEqual([
      { id: "t", bounds: { x: 10, y: 10, width: 80, height: 48 }, style: fill, text },
    ]);
    expect(Object.isFrozen(shapes[0]?.text)).toBe(false);
  });

  it("gives the box of an image shape as its bounds and its size, and never its data", () => {
    const src = "data:image/png;base64,AAAA";
    drawing.update([
      {
        id: "i",
        d: "M0 0H40V30H0Z",
        style: {},
        image: { src, width: 40, height: 30 },
        transform: [2, 0, 0, 2, 10, 10],
      },
    ]);
    const result = read(drawing, { includePathData: true });
    expect(result.shapes).toEqual([
      {
        id: "i",
        bounds: { x: 10, y: 10, width: 80, height: 60 },
        style: {},
        image: { width: 40, height: 30 },
        d: "M0 0H40V30H0Z",
        transform: [2, 0, 0, 2, 10, 10],
      },
    ]);
    expect(JSON.stringify(result)).not.toContain(src);
  });

  it("lists the shapes from the bottom of the stack to the top", () => {
    drawing.update([
      { id: "a", d: RECT, style: stroke },
      { id: "b", d: RECT, style: stroke },
      { id: "c", d: RECT, style: stroke },
    ]);
    drawing.update([{ id: "a", z: { above: "c" } }]);
    const { shapes } = read(drawing) as { shapes: { id: string }[] };
    expect(shapes.map((shape) => shape.id)).toEqual(["b", "c", "a"]);
  });

  it("marks a hidden and a locked shape, and leaves the hidden one out of the visible box", () => {
    drawing.update([
      { id: "shown", d: "M0 0L10 10", style: stroke },
      { id: "locked", d: "M20 20L30 30", style: stroke, locked: true },
      { id: "hidden", d: "M200 200L300 280", style: stroke, hidden: true },
    ]);
    const state = read(drawing) as {
      shapes: { id: string; hidden?: boolean; locked?: boolean }[];
      visibleBounds: unknown;
    };
    expect(state.shapes.map(({ id, hidden, locked }) => ({ id, hidden, locked }))).toEqual([
      { id: "shown", hidden: undefined, locked: undefined },
      { id: "locked", hidden: undefined, locked: true },
      { id: "hidden", hidden: true, locked: undefined },
    ]);
    expect(state.visibleBounds).toEqual({ x: 0, y: 0, width: 30, height: 30 });
  });

  it("gives the groups of a shape, the outermost first, and none for a shape in no group", () => {
    drawing.update([
      { id: "eye", d: RECT, style: stroke, groups: ["body", "eyes"] },
      { id: "tree", d: RECT, style: stroke },
    ]);
    const { shapes } = read(drawing) as { shapes: { id: string; groups?: string[] }[] };
    expect(shapes.map((shape) => shape.groups)).toEqual([["body", "eyes"], undefined]);
  });

  it("gives the ids the person has selected, and whether there is something to undo or redo", () => {
    drawing.update([
      { id: "a", d: RECT, style: stroke },
      { id: "b", d: RECT, style: stroke },
    ]);
    drawing.update([{ id: "a", style: { strokeStyle: "red" } }]);
    drawing.undo();
    drawing.select(["b"]);
    expect(read(drawing)).toMatchObject({ selectedIds: ["b"], canUndo: true, canRedo: true });
  });

  it("gives the color, fill and line width of the next shape", () => {
    drawing.color = "#f00";
    drawing.fill = "#0f0";
    drawing.lineWidth = 6;
    expect(read(drawing)).toMatchObject({
      defaults: { color: "#f00", fill: "#0f0", lineWidth: 6 },
    });
  });

  it("gives the path data only when asked for: with includePathData, or for the shapes of ids", () => {
    drawing.update([
      { id: "a", d: RECT, style: stroke, transform: [1, 0, 0, 1, 5, 0] },
      { id: "b", d: "M0 0L10 10", style: stroke },
    ]);
    const plain = read(drawing) as { shapes: Record<string, unknown>[] };
    expect(plain.shapes.every((shape) => !("d" in shape) && !("transform" in shape))).toBe(true);

    const all = read(drawing, { includePathData: true }) as { shapes: Record<string, unknown>[] };
    expect(all.shapes).toMatchObject([
      { id: "a", d: RECT, transform: [1, 0, 0, 1, 5, 0] },
      { id: "b", d: "M0 0L10 10" },
    ]);

    const some = read(drawing, { ids: ["b", "gone"] });
    expect(some.shapes).toEqual([
      { id: "b", bounds: { x: 0, y: 0, width: 10, height: 10 }, style: stroke, d: "M0 0L10 10" },
    ]);
    expect(some.missingIds).toEqual(["gone"]);
    expect(some.visibleBounds).toEqual({ x: 0, y: 0, width: 95, height: 70 });
  });

  it("gives an error, and no state, for an input of another form", () => {
    expect(read(drawing, { ids: "a" })).toEqual({
      error: expect.stringContaining("ids"),
      issues: [{ path: "ids", message: expect.any(String) }],
    });
    expect(read(drawing, { includePathData: "yes" })).toMatchObject({
      issues: [{ path: "includePathData" }],
    });
    expect(read(drawing, { id: "a" })).toMatchObject({
      error: expect.stringContaining("ids, includePathData"),
      issues: [{ path: "id" }],
    });
    expect(read(drawing, [])).toMatchObject({ error: expect.any(String) });
  });

  it("gives a copy that shares nothing with the drawing", () => {
    drawing.update([{ id: "a", d: RECT, style: stroke }]);
    const state = read(drawing) as { shapes: { style: Record<string, unknown> }[] };
    expect(state.shapes[0]?.style).not.toBe(drawing.shapes[0]?.style);
    expect(Object.isFrozen(state.shapes[0]?.style)).toBe(false);
  });
});

describe("path2draw_export", () => {
  beforeEach(() => {
    drawing.update([
      { id: "a", d: RECT, style: { ...stroke, fillStyle: "#ff0" } },
      { id: "b", d: "M0 0L10 10", style: stroke, hidden: true },
    ]);
  });

  it("gives the SVG of toSVG()", () => {
    expect(exported(drawing, { format: "svg" })).toEqual({ svg: drawing.toSVG() });
  });

  it("gives the saved drawing of toJSON()", () => {
    expect(exported(drawing, { format: "json" })).toEqual({ json: drawing.toJSON() });
  });

  it("gives an error for another format", () => {
    expect(exported(drawing, { format: "png" })).toMatchObject({ issues: [{ path: "format" }] });
    expect(exported(drawing, {})).toMatchObject({ issues: [{ path: "format" }] });
  });
});

describe("the tools", () => {
  it("each have a name, a description and an object schema", () => {
    for (const tool of TOOLS) {
      expect(tool.name).toMatch(/^path2draw_[a-z_]+$/);
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputSchema).toMatchObject({ type: "object" });
    }
  });
});

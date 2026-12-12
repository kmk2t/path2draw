import { type DrawingData, eraserTool, moveTool, type Tool } from "path2draw";
import { describe, expect, it } from "vitest";
import { stubEncoder } from "../../testing/encoder.ts";
import fixture from "../../testing/pen-drawing-schema-1.json" with { type: "json" };
import { BLUE, type Board, board, NOTHING, RED, type XY } from "../../testing/pen-input.ts";

const SQUARE = "M100 100L300 100L300 300L100 300Z";
const LINE = "M100 450L700 450";

function setup(data?: DrawingData) {
  const events: string[] = [];
  const b = board(data ? { data } : {});
  b.drawing.addEventListener("change", () => events.push("change"));
  b.drawing.addEventListener("select", () => events.push("select"));
  return { ...b, events };
}

function threeSquares(drawing: Board["drawing"]) {
  const a = drawing.add("M0 0L10 0L10 10Z", { fillStyle: "#000" });
  const b = drawing.add("M20 0L30 0L30 10Z", { fillStyle: "#000" });
  const c = drawing.add("M40 0L50 0L50 10Z", { fillStyle: "#000" });
  return [a, b, c] as const;
}

describe("drawing.reorder", () => {
  it("moves a shape to an index of paths, as one undo step with one change event, and keeps its Path2D", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    events.length = 0;

    expect(drawing.reorder(c, 0)).toBe(true);
    expect(drawing.paths).toEqual([c, a, b]);
    expect(events).toEqual(["change"]);

    expect(drawing.reorder(c, 1)).toBe(true);
    expect(drawing.paths).toEqual([a, c, b]);

    drawing.undo();
    expect(drawing.paths).toEqual([c, a, b]);
    drawing.undo();
    expect(drawing.paths).toEqual([a, b, c]);
    drawing.redo();
    expect(drawing.paths).toEqual([c, a, b]);
    drawing.redo();
    expect(drawing.paths).toEqual([a, c, b]);
  });

  it("the new order is what is drawn, exported and saved", () => {
    const b = setup();
    const { drawing } = b;
    const blue = drawing.add(SQUARE, { fillStyle: "#3366cc" });
    drawing.add(SQUARE, { fillStyle: "#cc3333" });
    expect(b.pixel([200, 200])).toEqual(RED);

    drawing.reorder(blue, 1);

    expect(b.pixel([200, 200])).toEqual(BLUE);
    const svg = drawing.toSVG();
    expect(svg.indexOf("#cc3333")).toBeLessThan(svg.indexOf("#3366cc"));
    const again = setup(JSON.parse(JSON.stringify(drawing)));
    expect(again.drawing.paths.map((p) => again.drawing.get(p)?.style.fillStyle)).toEqual([
      "#cc3333",
      "#3366cc",
    ]);
  });

  it("an index out of range goes to the nearest end", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.reorder(a, 99);
    expect(drawing.paths).toEqual([b, c, a]);
    drawing.reorder(a, -5);
    expect(drawing.paths).toEqual([a, b, c]);
    drawing.reorder(a, Number.POSITIVE_INFINITY);
    expect(drawing.paths).toEqual([b, c, a]);
    drawing.reorder(a, Number.NaN);
    expect(drawing.paths).toEqual([a, b, c]);
  });

  it("to the place it is already in does nothing: no undo step, no change event", () => {
    const { drawing, events } = setup();
    const [a, , c] = threeSquares(drawing);
    drawing.undo();
    drawing.redo();
    events.length = 0;
    expect(drawing.reorder(c, 2)).toBe(true);
    expect(drawing.reorder(a, -1)).toBe(true);
    expect(events).toEqual([]);
    expect(drawing.canRedo).toBe(false);
    drawing.undo();
    expect(drawing.paths).toHaveLength(2);
  });

  it("returns false for a Path2D that is not in the drawing", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.remove(a);
    events.length = 0;
    expect(drawing.reorder(a, 0)).toBe(false);
    expect(drawing.reorder(new Path2D(), 0)).toBe(false);
    expect(events).toEqual([]);
  });

  it("works between two shapes that have the same z (saved by two people at once)", () => {
    const shape = (id: string, z: string, x: number) => ({
      type: "path",
      id,
      z,
      d: `M${x} 0L${x + 10} 0L${x + 10} 10Z`,
      style: { fillStyle: "#000" },
    });
    const data = {
      schema: 1,
      width: 800,
      height: 600,
      shapes: { a: shape("a", "V", 0), b: shape("b", "V", 20), c: shape("c", "a", 40) },
    } as DrawingData;
    const { drawing } = setup(data);
    const [a, b, c] = drawing.paths as [Path2D, Path2D, Path2D];

    expect(drawing.reorder(c, 1)).toBe(true);

    expect(drawing.paths).toEqual([a, c, b]);
    drawing.undo();
    expect(drawing.paths).toEqual([a, b, c]);
    expect(JSON.parse(JSON.stringify(drawing))).toEqual(data);
  });
});

describe("drawing.get().hidden / locked and drawing.update({ hidden, locked })", () => {
  it("a shape starts shown and unlocked; update({ hidden, locked }) changes only the flags it names, as one undo step", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
    events.length = 0;

    expect(drawing.update(a, { hidden: true })).toBe(a);
    expect(drawing.get(a)).toMatchObject({ hidden: true, locked: false });
    expect(drawing.update(a, { locked: true })).toBe(a);
    expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
    expect(drawing.update(a, { hidden: false, locked: false })).toBe(a);
    expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
    expect(events).toEqual(["change", "change", "change"]);

    drawing.undo();
    expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
    drawing.undo();
    expect(drawing.get(a)).toMatchObject({ hidden: true, locked: false });
    drawing.redo();
    expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
    expect(drawing.paths[0]).toBe(a);
  });

  it("flags the shape already has change nothing: no undo step, no change event", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.update(a, { locked: true });
    drawing.undo();
    drawing.redo();
    events.length = 0;
    expect(drawing.update(a, { locked: true, hidden: false })).toBe(a);
    expect(drawing.update(a, {})).toBe(a);
    expect(drawing.update(a, { hidden: undefined })).toBe(a);
    expect(events).toEqual([]);
    expect(drawing.canRedo).toBe(false);
  });

  it("a Path2D that is not in the drawing gives undefined", () => {
    const { drawing, events } = setup();
    events.length = 0;
    expect(drawing.get(new Path2D())).toBeUndefined();
    expect(drawing.update(new Path2D(), { hidden: true })).toBeUndefined();
    expect(events).toEqual([]);
  });

  it("the flags are returned as a new object (changing it changes nothing)", () => {
    const { drawing } = setup();
    const [a] = threeSquares(drawing);
    const flags = drawing.get(a);
    if (flags) Object.assign(flags, { hidden: true });
    expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
  });
});

describe("a hidden shape", () => {
  it("is not drawn, not in toSVG or toBlob, and not found by pathAt, but stays in paths and toJSON", async () => {
    const b = setup();
    const { drawing } = b;
    const blue = drawing.add(SQUARE, { fillStyle: "#3366cc" });
    drawing.update(blue, { hidden: true });

    expect(b.pixel([200, 200])).toEqual(NOTHING);
    expect(drawing.toSVG()).not.toContain("#3366cc");
    const encoded = stubEncoder();
    await drawing.toBlob();
    expect(encoded[0]?.pixel(200, 200)).toEqual(NOTHING);
    expect(drawing.pathAt(200, 200)).toBeUndefined();
    expect(drawing.paths).toEqual([blue]);
    expect(JSON.stringify(drawing)).toContain("#3366cc");

    drawing.update(blue, { hidden: false });
    expect(b.pixel([200, 200])).toEqual(BLUE);
    await drawing.toBlob();
    expect(encoded[1]?.pixel(200, 200)).toEqual(BLUE);
    expect(drawing.pathAt(200, 200)).toBe(blue);
  });

  it("the shape under it is found by pathAt and by the tool that moves a shape", () => {
    const b = setup();
    const { drawing } = b;
    const below = drawing.add(SQUARE, { fillStyle: "#cc3333" });
    const hidden = drawing.add(SQUARE, { fillStyle: "#3366cc" });
    drawing.update(hidden, { hidden: true });
    expect(drawing.pathAt(200, 200)).toBe(below);

    drawing.tool = moveTool();
    b.drag([200, 200], [250, 200]);

    expect(drawing.get(below)?.transform.e).toBe(50);
    expect(drawing.get(hidden)?.transform.e).toBe(0);
  });
});

describe("a locked shape", () => {
  it("is drawn and exported, but not found by pathAt", () => {
    const b = setup();
    const blue = b.drawing.add(SQUARE, { fillStyle: "#3366cc" });
    b.drawing.update(blue, { locked: true });
    expect(b.pixel([200, 200])).toEqual(BLUE);
    expect(b.drawing.toSVG()).toContain("#3366cc");
    expect(b.drawing.pathAt(200, 200)).toBeUndefined();
  });

  const tools: [string, () => Tool][] = [
    ["eraserTool", () => eraserTool()],
    ["eraserTool with a large radius", () => eraserTool({ radius: 60 })],
    ["moveTool", () => moveTool()],
    ["moveTool with a large tolerance", () => moveTool({ tolerance: 60 })],
  ];
  for (const [name, tool] of tools) {
    it(`does not change when ${name} goes over it`, () => {
      const b = setup();
      const { drawing } = b;
      const square = drawing.add(SQUARE, { strokeStyle: "#3366cc", lineWidth: 4 });
      const line = drawing.add(LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
      for (const p of [square, line]) drawing.update(p, { locked: true });
      const before = JSON.stringify(drawing);
      b.events.length = 0;

      const drags: [XY, XY][] = [
        [
          [100, 100],
          [200, 300],
        ],
        [
          [300, 200],
          [100, 200],
        ],
        [
          [400, 400],
          [400, 500],
        ],
        [
          [100, 450],
          [150, 500],
        ],
      ];
      for (const [from, to] of drags) {
        drawing.tool = tool();
        b.drag(from, to);
      }

      expect(JSON.stringify(drawing)).toBe(before);
      expect(b.events.filter((e) => e === "change")).toEqual([]);
      expect(drawing.selected).toBeNull();
    });
  }

  it("the same drags change the shape once it is unlocked (the drags do reach it)", () => {
    const b = setup();
    const line = b.drawing.add(LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
    b.drawing.update(line, { locked: true });
    b.drawing.update(line, { locked: false });
    b.drawing.tool = eraserTool({ radius: 60 });
    b.drag([400, 400], [400, 500]);
    expect(b.drawing.paths).toEqual([]);
  });

  it("remove and clear still remove hidden and locked shapes", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update(a, { locked: true });
    drawing.update(b, { hidden: true });
    expect(drawing.remove(a)).toBe(true);
    expect(drawing.paths).toEqual([b, c]);
    drawing.clear();
    expect(drawing.paths).toEqual([]);
    drawing.undo();
    expect(drawing.paths).toEqual([b, c]);
    expect(drawing.get(b)).toMatchObject({ hidden: true, locked: false });
  });
});

describe("selection and the flags", () => {
  it("a hidden or locked shape cannot be selected: select returns false and the selection stays", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update(a, { hidden: true });
    drawing.update(b, { locked: true });
    drawing.select(c);
    events.length = 0;
    expect(drawing.select(a)).toBe(false);
    expect(drawing.select(b)).toBe(false);
    expect(drawing.selected).toBe(c);
    expect(events).toEqual([]);
  });

  it("hiding or locking the selected shape clears the selection and fires select", () => {
    for (const flags of [{ hidden: true }, { locked: true }]) {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      drawing.select(a);
      events.length = 0;
      drawing.update(a, flags);
      expect(drawing.selected).toBeNull();
      expect(events).toEqual(["select", "change"]);
    }
  });

  it("an undo or redo that hides or locks the selected shape also clears it", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.update(a, { locked: true });
    drawing.undo();
    expect(drawing.select(a)).toBe(true);
    events.length = 0;

    drawing.redo();

    expect(drawing.selected).toBeNull();
    expect(events).toEqual(["select", "change"]);
    drawing.undo();
    expect(drawing.selected).toBeNull();
    expect(drawing.select(a)).toBe(true);
  });

  it("reorder keeps the selection", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.select(a);
    events.length = 0;
    drawing.reorder(a, 2);
    expect(drawing.selected).toBe(a);
    expect(events).toEqual(["change"]);
  });

  it("the frame of moveTool is not drawn once the selected shape is locked or hidden", () => {
    const b = board({ tool: moveTool({ frame: "#0000ff" }) });
    const framed = (): boolean => {
      b.drawing.redraw();
      const ctx = b.canvas.getContext("2d", {
        willReadFrequently: true,
      }) as CanvasRenderingContext2D;
      const { data } = ctx.getImageData(0, 0, b.canvas.width, b.canvas.height);
      for (let i = 0; i < data.length; i += 4) {
        if (
          (data[i + 2] as number) > 200 &&
          (data[i] as number) < 60 &&
          (data[i + 1] as number) < 60
        ) {
          return true;
        }
      }
      return false;
    };
    const [a, c] = [
      b.drawing.add(SQUARE, { strokeStyle: "#111", lineWidth: 4 }),
      b.drawing.add("M400 100L600 100L600 300L400 300Z", { strokeStyle: "#111", lineWidth: 4 }),
    ];

    expect(framed()).toBe(false);
    b.drawing.select(a);
    expect(framed()).toBe(true);

    b.drawing.update(a, { locked: true });
    expect(framed()).toBe(false);
    b.drawing.select(c);
    expect(framed()).toBe(true);
    b.drawing.update(c, { hidden: true });
    expect(framed()).toBe(false);
  });
});

describe("saving the flags", () => {
  it("hidden and locked are saved, only when true, and read back", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update(a, { hidden: true });
    drawing.update(b, { locked: true });
    drawing.update(c, { hidden: true, locked: true });
    drawing.update(c, { hidden: false, locked: false });
    const saved = JSON.parse(JSON.stringify(drawing));
    const shapes = Object.values(saved.shapes) as Record<string, unknown>[];
    expect(shapes.filter((s) => "hidden" in s).map((s) => s.hidden)).toEqual([true]);
    expect(shapes.filter((s) => "locked" in s).map((s) => s.locked)).toEqual([true]);

    const again = setup(saved);
    expect(again.drawing.paths.map((p) => again.drawing.get(p))).toMatchObject([
      { hidden: true, locked: false },
      { hidden: false, locked: true },
      { hidden: false, locked: false },
    ]);
    expect(JSON.parse(JSON.stringify(again.drawing))).toEqual(saved);
  });

  it("a drawing saved by 0.0.2 (no flags) is read with every shape shown and unlocked", () => {
    const { drawing } = setup(fixture as unknown as DrawingData);
    expect(drawing.paths.length).toBeGreaterThan(0);
    for (const p of drawing.paths)
      expect(drawing.get(p)).toMatchObject({ hidden: false, locked: false });
    expect(JSON.parse(JSON.stringify(drawing))).toEqual(fixture);
  });
});

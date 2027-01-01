import {
  type DrawingChange,
  type DrawingData,
  eraserTool,
  moveTool,
  shapeAt,
  type Tool,
} from "path2draw";
import { describe, expect, it } from "vitest";
import { stubEncoder } from "../../testing/encoder.ts";
import fixture from "../../testing/pen-drawing-schema-1.json" with { type: "json" };
import {
  BLUE,
  type Board,
  board,
  catches,
  NOTHING,
  RED,
  type XY,
} from "../../testing/pen-input.ts";
import { addShape, idsOf, shapeOf } from "../../testing/shapes.ts";

const SQUARE = "M100 100L300 100L300 300L100 300Z";
const LINE = "M100 450L700 450";

function setup(data?: DrawingData) {
  const events: string[] = [];
  const calls: DrawingChange[] = [];
  const b = board(data ? { data } : {});
  b.drawing.onChange((change) => {
    calls.push(change);
    if (change.selection) events.push("select");
    if (Object.keys(change.shapes).length > 0) events.push("change");
  });
  return { ...b, events, calls };
}

function threeSquares(drawing: Board["drawing"]) {
  const a = addShape(drawing, "M0 0L10 0L10 10Z", { fillStyle: "#000" });
  const b = addShape(drawing, "M20 0L30 0L30 10Z", { fillStyle: "#000" });
  const c = addShape(drawing, "M40 0L50 0L50 10Z", { fillStyle: "#000" });
  return [a, b, c] as const;
}

const flagsOf = (drawing: Board["drawing"], id: string) => ({
  hidden: shapeOf(drawing, id)?.hidden,
  locked: shapeOf(drawing, id)?.locked,
});

describe("drawing.update({ z })", () => {
  it("moves a shape in the stack, as one undo step with one call of onChange, and keeps its id", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    events.length = 0;

    drawing.update([{ id: c, z: { below: a } }]);
    expect(idsOf(drawing)).toEqual([c, a, b]);
    expect(events).toEqual(["change"]);

    drawing.update([{ id: c, z: { above: a } }]);
    expect(idsOf(drawing)).toEqual([a, c, b]);

    drawing.undo();
    expect(idsOf(drawing)).toEqual([c, a, b]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual([a, b, c]);
    drawing.redo();
    expect(idsOf(drawing)).toEqual([c, a, b]);
    drawing.redo();
    expect(idsOf(drawing)).toEqual([a, c, b]);
  });

  it("the new order is what is drawn, exported and saved", () => {
    const b = setup();
    const { drawing } = b;
    const blue = addShape(drawing, SQUARE, { fillStyle: "#3366cc" });
    const red = addShape(drawing, SQUARE, { fillStyle: "#cc3333" });
    expect(b.pixel([200, 200])).toEqual(RED);

    drawing.update([{ id: blue, z: { above: red } }]);

    expect(b.pixel([200, 200])).toEqual(BLUE);
    const svg = drawing.toSVG();
    expect(svg.indexOf("#cc3333")).toBeLessThan(svg.indexOf("#3366cc"));
    const again = setup(JSON.parse(JSON.stringify(drawing)));
    expect(again.drawing.shapes.map((s) => s.style.fillStyle)).toEqual(["#cc3333", "#3366cc"]);
  });

  it("goes to the top with the id of the top shape, and to the bottom with the id of the bottom shape", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update([{ id: a, z: { above: c } }]);
    expect(idsOf(drawing)).toEqual([b, c, a]);
    drawing.update([{ id: a, z: { below: b } }]);
    expect(idsOf(drawing)).toEqual([a, b, c]);
    drawing.update([{ id: a, z: { above: idsOf(drawing).at(-1) as string } }]);
    expect(idsOf(drawing)).toEqual([b, c, a]);
    drawing.update([{ id: a, z: { below: idsOf(drawing)[0] as string } }]);
    expect(idsOf(drawing)).toEqual([a, b, c]);
  });

  it("changes only the z of the shape it moves", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    const before = drawing.getByIds([b, c]).map((s) => s.z);
    drawing.update([{ id: a, z: { above: c } }]);
    expect(drawing.getByIds([b, c]).map((s) => s.z)).toEqual(before);
    expect(shapeOf(drawing, a)?.z).not.toBe(shapeOf(drawing, c)?.z);
  });

  it("to the place it is already in does nothing: no undo step, no call of onChange", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.undo();
    drawing.redo();
    events.length = 0;
    drawing.update([{ id: c, z: shapeOf(drawing, c)?.z as string }]);
    drawing.update([{ id: a, z: shapeOf(drawing, a)?.z as string }]);
    expect(events).toEqual([]);
    expect(drawing.canRedo).toBe(false);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(2);
    drawing.redo();

    const zs = drawing.shapes.map((shape) => shape.z);
    events.length = 0;
    drawing.update([{ id: c, z: { above: b } }]);
    drawing.update([{ id: a, z: { below: b } }]);
    expect(idsOf(drawing)).toEqual([a, b, c]);
    expect(drawing.shapes.map((shape) => shape.z)).toEqual(zs);
    expect(events).toEqual([]);
    expect(drawing.canRedo).toBe(false);
  });

  it("throws, and writes nothing, for a shape that is not in the drawing", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.remove([a]);
    events.length = 0;
    expect(catches(() => drawing.update([{ id: a, z: { above: b } }]))).toBeInstanceOf(TypeError);
    expect(catches(() => drawing.update([{ id: b, z: { above: a } }]))).toBeInstanceOf(RangeError);
    expect(catches(() => drawing.update([{ id: b, z: { below: "nope" } }]))).toBeInstanceOf(
      RangeError,
    );
    expect(events).toEqual([]);
    expect(idsOf(drawing)).toEqual([b, c]);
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
      schema: 2,
      width: 800,
      height: 600,
      shapes: { a: shape("a", "V", 0), b: shape("b", "V", 20), c: shape("c", "a", 40) },
    } as DrawingData;
    const { drawing } = setup(data);
    expect(idsOf(drawing)).toEqual(["a", "b", "c"]);

    drawing.update([{ id: "c", z: { above: "a" } }]);

    expect(idsOf(drawing)).toEqual(["a", "c", "b"]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual(["a", "b", "c"]);
    expect(JSON.parse(JSON.stringify(drawing))).toEqual(data);
  });
});

describe("shape.hidden / locked and drawing.update({ hidden, locked })", () => {
  it("a shape starts shown and unlocked; update({ hidden, locked }) changes only the flags it names, as one undo step", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    expect(flagsOf(drawing, a)).toEqual({ hidden: undefined, locked: undefined });
    events.length = 0;

    drawing.update([{ id: a, hidden: true }]);
    expect(flagsOf(drawing, a)).toEqual({ hidden: true, locked: undefined });
    drawing.update([{ id: a, locked: true }]);
    expect(flagsOf(drawing, a)).toEqual({ hidden: true, locked: true });
    drawing.update([{ id: a, hidden: false, locked: false }]);
    expect(flagsOf(drawing, a)).toEqual({ hidden: undefined, locked: undefined });
    expect(events).toEqual(["change", "change", "change"]);

    drawing.undo();
    expect(flagsOf(drawing, a)).toEqual({ hidden: true, locked: true });
    drawing.undo();
    expect(flagsOf(drawing, a)).toEqual({ hidden: true, locked: undefined });
    drawing.redo();
    expect(flagsOf(drawing, a)).toEqual({ hidden: true, locked: true });
    expect(drawing.shapes[0]?.id).toBe(a);
  });

  it("the flags are never false: a shape that is shown and unlocked has no hidden and no locked", () => {
    const { drawing } = setup();
    const [a] = threeSquares(drawing);
    drawing.update([{ id: a, hidden: true, locked: true }]);
    drawing.update([{ id: a, hidden: false, locked: false }]);
    const shape = shapeOf(drawing, a);
    expect(shape).not.toHaveProperty("hidden");
    expect(shape).not.toHaveProperty("locked");
  });

  it("flags the shape already has change nothing: no undo step, no call of onChange", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.update([{ id: a, locked: true }]);
    drawing.undo();
    drawing.redo();
    events.length = 0;
    drawing.update([{ id: a, locked: true, hidden: false }]);
    drawing.update([{ id: a }]);
    drawing.update([{ id: a, hidden: undefined }]);
    expect(events).toEqual([]);
    expect(drawing.canRedo).toBe(false);
  });

  it("an id that is not in the drawing gives nothing, and writes nothing", () => {
    const { drawing, events } = setup();
    events.length = 0;
    expect(drawing.getByIds(["nope"])).toEqual([]);
    expect(catches(() => drawing.update([{ id: "nope", hidden: true }]))).toBeInstanceOf(TypeError);
    expect(events).toEqual([]);
  });

  it("the shape that is read is frozen (changing it changes nothing)", () => {
    const { drawing } = setup();
    const [a] = threeSquares(drawing);
    const shape = shapeOf(drawing, a);
    if (!shape) throw new Error("the shape is in the drawing");
    expect(() => Object.assign(shape, { hidden: true })).toThrow(TypeError);
    expect(flagsOf(drawing, a)).toEqual({ hidden: undefined, locked: undefined });
  });
});

describe("a hidden shape", () => {
  it("is not drawn, not in toSVG or toBlob, and not found by shapeAt, but stays in shapes and toJSON", async () => {
    const b = setup();
    const { drawing } = b;
    const blue = addShape(drawing, SQUARE, { fillStyle: "#3366cc" });
    drawing.update([{ id: blue, hidden: true }]);

    expect(b.pixel([200, 200])).toEqual(NOTHING);
    expect(drawing.toSVG()).not.toContain("#3366cc");
    const encoded = stubEncoder();
    await drawing.toBlob();
    expect(encoded[0]?.pixel(200, 200)).toEqual(NOTHING);
    expect(shapeAt(drawing.shapes, 200, 200)).toBeUndefined();
    expect(idsOf(drawing)).toEqual([blue]);
    expect(JSON.stringify(drawing)).toContain("#3366cc");

    drawing.update([{ id: blue, hidden: false }]);
    expect(b.pixel([200, 200])).toEqual(BLUE);
    await drawing.toBlob();
    expect(encoded[1]?.pixel(200, 200)).toEqual(BLUE);
    expect(shapeAt(drawing.shapes, 200, 200)?.id).toBe(blue);
  });

  it("the shape under it is found by shapeAt and by the tool that moves a shape", () => {
    const b = setup();
    const { drawing } = b;
    const below = addShape(drawing, SQUARE, { fillStyle: "#cc3333" });
    const hidden = addShape(drawing, SQUARE, { fillStyle: "#3366cc" });
    drawing.update([{ id: hidden, hidden: true }]);
    expect(shapeAt(drawing.shapes, 200, 200)?.id).toBe(below);

    drawing.tool = moveTool();
    b.drag([200, 200], [250, 200]);

    expect(shapeOf(drawing, below)?.transform?.[4]).toBe(50);
    expect(shapeOf(drawing, hidden)?.transform).toBeUndefined();
  });
});

describe("a locked shape", () => {
  it("is drawn and exported, but not found by shapeAt", () => {
    const b = setup();
    const blue = addShape(b.drawing, SQUARE, { fillStyle: "#3366cc" });
    b.drawing.update([{ id: blue, locked: true }]);
    expect(b.pixel([200, 200])).toEqual(BLUE);
    expect(b.drawing.toSVG()).toContain("#3366cc");
    expect(shapeAt(b.drawing.shapes, 200, 200)).toBeUndefined();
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
      const square = addShape(drawing, SQUARE, { strokeStyle: "#3366cc", lineWidth: 4 });
      const line = addShape(drawing, LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
      for (const id of [square, line]) drawing.update([{ id, locked: true }]);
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
      expect(drawing.selection.ids).toEqual([]);
    });
  }

  it("the same drags change the shape once it is unlocked (the drags do reach it)", () => {
    const b = setup();
    const line = addShape(b.drawing, LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
    b.drawing.update([{ id: line, locked: true }]);
    b.drawing.update([{ id: line, locked: false }]);
    b.drawing.tool = eraserTool({ radius: 60 });
    b.drag([400, 400], [400, 500]);
    expect(b.drawing.shapes).toEqual([]);
  });

  it("remove still removes hidden and locked shapes", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update([{ id: a, locked: true }]);
    drawing.update([{ id: b, hidden: true }]);
    expect(drawing.remove([a])).toEqual([a]);
    expect(idsOf(drawing)).toEqual([b, c]);
    drawing.remove(idsOf(drawing));
    expect(drawing.shapes).toEqual([]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual([b, c]);
    expect(flagsOf(drawing, b)).toEqual({ hidden: true, locked: undefined });
  });
});

describe("selection and the flags", () => {
  it("a hidden or locked shape cannot be selected: select returns false and the others are selected", () => {
    const { drawing, events } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update([{ id: a, hidden: true }]);
    drawing.update([{ id: b, locked: true }]);
    drawing.select([c]);
    events.length = 0;
    expect(drawing.select([a, c])).toBe(false);
    expect(drawing.select([b, c])).toBe(false);
    expect(drawing.selection.ids).toEqual([c]);
    expect(events).toEqual([]);

    expect(drawing.select([a])).toBe(false);
    expect(drawing.select([b])).toBe(false);
    expect(drawing.selection.ids).toEqual([]);
    expect(events).toEqual(["select"]);
  });

  it("hiding or locking the selected shape clears the selection, with one call of onChange", () => {
    for (const flags of [{ hidden: true }, { locked: true }]) {
      const { drawing, events, calls } = setup();
      const [a] = threeSquares(drawing);
      drawing.select([a]);
      events.length = 0;
      calls.length = 0;
      drawing.update([{ id: a, ...flags }]);
      expect(drawing.selection.ids).toEqual([]);
      expect(events).toEqual(["select", "change"]);
      expect(calls).toHaveLength(1);
    }
  });

  it("an undo or redo that hides or locks the selected shape also clears it", () => {
    const { drawing, events } = setup();
    const [a] = threeSquares(drawing);
    drawing.update([{ id: a, locked: true }]);
    drawing.undo();
    expect(drawing.select([a])).toBe(true);
    events.length = 0;

    drawing.redo();

    expect(drawing.selection.ids).toEqual([]);
    expect(events).toEqual(["select", "change"]);
    drawing.undo();
    expect(drawing.selection.ids).toEqual([]);
    expect(drawing.select([a])).toBe(true);
  });

  it("moving a shape in the stack keeps the selection", () => {
    const { drawing, events } = setup();
    const [a, , c] = threeSquares(drawing);
    drawing.select([a]);
    events.length = 0;
    drawing.update([{ id: a, z: { above: c } }]);
    expect(drawing.selection.ids).toEqual([a]);
    expect(events).toContain("change");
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
      addShape(b.drawing, SQUARE, { strokeStyle: "#111", lineWidth: 4 }),
      addShape(b.drawing, "M400 100L600 100L600 300L400 300Z", {
        strokeStyle: "#111",
        lineWidth: 4,
      }),
    ] as [string, string];

    expect(framed()).toBe(false);
    b.drawing.select([a]);
    expect(framed()).toBe(true);

    b.drawing.update([{ id: a, locked: true }]);
    expect(framed()).toBe(false);
    b.drawing.select([c]);
    expect(framed()).toBe(true);
    b.drawing.update([{ id: c, hidden: true }]);
    expect(framed()).toBe(false);
  });
});

describe("saving the flags", () => {
  it("hidden and locked are saved, only when true, and read back", () => {
    const { drawing } = setup();
    const [a, b, c] = threeSquares(drawing);
    drawing.update([{ id: a, hidden: true }]);
    drawing.update([{ id: b, locked: true }]);
    drawing.update([{ id: c, hidden: true, locked: true }]);
    drawing.update([{ id: c, hidden: false, locked: false }]);
    const saved = JSON.parse(JSON.stringify(drawing));
    const shapes = Object.values(saved.shapes) as Record<string, unknown>[];
    expect(shapes.filter((s) => "hidden" in s).map((s) => s.hidden)).toEqual([true]);
    expect(shapes.filter((s) => "locked" in s).map((s) => s.locked)).toEqual([true]);

    const again = setup(saved);
    expect(again.drawing.shapes.map((s) => [s.hidden, s.locked])).toEqual([
      [true, undefined],
      [undefined, true],
      [undefined, undefined],
    ]);
    expect(JSON.parse(JSON.stringify(again.drawing))).toEqual(saved);
  });

  it("a drawing saved by 0.0.2 (no flags) is read with every shape shown and unlocked", () => {
    const { drawing } = setup(fixture as unknown as DrawingData);
    expect(drawing.shapes.length).toBeGreaterThan(0);
    for (const shape of drawing.shapes) {
      expect(shape.hidden).toBeUndefined();
      expect(shape.locked).toBeUndefined();
    }
    const out = JSON.parse(JSON.stringify(drawing)) as typeof fixture;
    expect({ ...out, shapes: {} }).toEqual({ ...fixture, schema: 2, shapes: {} });
    expect(Object.keys(out.shapes).sort()).toEqual(Object.keys(fixture.shapes).sort());
    for (const [id, was] of Object.entries(fixture.shapes) as [string, Record<string, unknown>][]) {
      const now = (out.shapes as Record<string, Record<string, unknown>>)[id];
      if (was.type === "stroke") {
        // A pen line kept as points is read as the path the pen writes now
        const { type, points, pressures, ...kept } = was;
        expect(now).toMatchObject({ ...kept, type: "path" });
        expect(now?.d).toEqual(expect.any(String));
        expect(now).not.toHaveProperty("points");
        expect(now).not.toHaveProperty("pressures");
      } else {
        expect(now).toEqual(was);
      }
    }
  });
});
// 時間を測るための一時的な行

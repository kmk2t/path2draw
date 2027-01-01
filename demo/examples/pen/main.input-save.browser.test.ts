import {
  type DrawingData,
  type DrawOptions,
  draw,
  editTool,
  eraserTool,
  isValidationError,
  moveTool,
  penTool,
  shapeAt,
  shapeTool,
} from "path2draw";
import { describe, expect, it, vi } from "vitest";
import fixture from "../../testing/pen-drawing-schema-1.json" with { type: "json" };
import { board, catches, frames, newCanvas, pen, saved, type XY } from "../../testing/pen-input.ts";
import { addShape, shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const ON_RECT_TOP_EDGE: XY = [600, 60];
const TRIANGLE_BEFORE_MOVE: XY = [500, 330];
const TRIANGLE_AFTER_MOVE: XY = [560, 400];
const EMPTY_PLACE: XY = [400, 500];

const blank = () => board({ background: "#fff" });

function drawPicture(b: ReturnType<typeof board>) {
  const { drawing } = b;
  drawing.tool = penTool({ strokeStyle: "#111", lineWidth: 4 });
  b.stroke(
    [
      [100, 100],
      [140, 130],
      [200, 120],
    ],
    pen,
  );
  drawing.tool = penTool({ strokeStyle: "#c33", lineWidth: 6 });
  b.stroke([
    [100, 300],
    [180, 340],
    [260, 300],
  ]);
  drawing.tool = shapeTool({ strokeStyle: "#36c", lineWidth: 3 });
  b.drag([500, 60], [700, 180]);

  const triangle = addShape(drawing, "M450 300L550 300L500 380Z", { fillStyle: "#2a7" });
  drawing.tool = moveTool();
  b.drag(TRIANGLE_BEFORE_MOVE, TRIANGLE_AFTER_MOVE);
  drawing.tool = null;

  const dashed = addShape(drawing, "M80 500L320 500", {
    strokeStyle: "#804000",
    lineWidth: 5,
    lineCap: "square",
    lineDash: [12, 6],
    lineDashOffset: 3,
    globalAlpha: 0.75,
  });
  return { triangle, dashed };
}

function attach(options: DrawOptions, canvas = newCanvas()) {
  return board(options, canvas);
}

describe("saving and loading", () => {
  it("JSON.stringify(drawing) → JSON.parse → data gives the same drawing on a new canvas", async () => {
    const first = blank();
    drawPicture(first);
    const svg = first.drawing.toSVG();
    expect(svg.match(/<path /g)).toHaveLength(5);

    const text = JSON.stringify(first.drawing);
    expect(typeof text).toBe("string");
    const second = attach({ data: JSON.parse(text) });

    expect(second.drawing.toSVG()).toBe(svg);
    expect(second.drawing.shapes).toHaveLength(first.drawing.shapes.length);
    expect([second.drawing.width, second.drawing.height]).toEqual([800, 600]);
    expect(JSON.stringify(second.drawing)).toBe(text);
    await frames();
    expect(second.inked(ON_RECT_TOP_EDGE)).toBe(true);
    expect(second.inked(EMPTY_PLACE)).toBe(false);
  });

  it("keeps where a moved shape is, each style, and the lines the pen tool drew", () => {
    const first = blank();
    const { triangle, dashed } = drawPicture(first);
    const second = attach({ data: JSON.parse(JSON.stringify(first.drawing)) });
    const [penLine, , , movedTriangle, dashedLine] = second.drawing.shapes;

    expect(shapeOf(first.drawing, triangle)?.transform).toEqual([1, 0, 0, 1, 60, 70]);
    expect(movedTriangle?.transform).toEqual([1, 0, 0, 1, 60, 70]);
    expect(movedTriangle?.id).toBe(triangle);
    expect(shapeAt(second.drawing.shapes, ...TRIANGLE_AFTER_MOVE)).toBe(movedTriangle);
    expect(shapeAt(second.drawing.shapes, ...TRIANGLE_BEFORE_MOVE)).toBeUndefined();
    expect(dashedLine?.style).toEqual(shapeOf(first.drawing, dashed)?.style);
    expect(dashedLine?.style.lineDash).toEqual([12, 6]);

    expect(penLine?.style).toEqual(first.drawing.shapes[0]?.style);
    expect(penLine?.d).toBe(first.drawing.shapes[0]?.d);
    const lines = Object.values(saved(second.drawing).shapes).filter((s) => s.d?.startsWith("M"));
    expect(lines.length).toBeGreaterThanOrEqual(3);
  });

  it("the loaded drawing starts with an empty undo history, and is edited like any other", async () => {
    const first = blank();
    const onSavedLine: XY = [200, 100];
    addShape(first.drawing, "M100 100L300 100", { strokeStyle: "#111", lineWidth: 8 });
    addShape(first.drawing, "M100 300L300 300", { strokeStyle: "#111", lineWidth: 8 });
    first.drawing.undo();
    expect([first.drawing.canUndo, first.drawing.canRedo]).toEqual([true, true]);

    const b = attach({ data: JSON.parse(JSON.stringify(first.drawing)) });
    const { drawing } = b;
    expect(drawing.shapes).toHaveLength(1);
    expect([drawing.canUndo, drawing.canRedo]).toEqual([false, false]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(1);

    drawing.tool = penTool();
    b.drag([400, 400], [500, 450]);
    expect(drawing.shapes).toHaveLength(2);
    expect(b.changes.at(-1)).toBe(2);
    drawing.tool = eraserTool({ radius: 8 });
    b.drag([200, 95], [200, 105]);
    expect(drawing.shapes).toHaveLength(1);
    await frames();
    expect(b.inked(onSavedLine)).toBe(false);

    drawing.undo();
    drawing.undo();
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.canUndo).toBe(false);
    await frames();
    expect(b.inked(onSavedLine)).toBe(true);
  });

  it("the saved size and background win over width, height and background", () => {
    const first = blank();
    addShape(first.drawing, "M100 100L300 100", { strokeStyle: "#111" });
    const data: DrawingData = JSON.parse(JSON.stringify(first.drawing));

    const { drawing } = attach({ width: 400, height: 400, background: "#000", data });
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    expect(drawing.toSVG()).toBe(first.drawing.toSVG());
    expect(drawing.toSVG()).toContain('fill="#fff"');
  });

  it("data: undefined is the same as no data: a blank drawing of the given size", () => {
    const { drawing } = attach({ width: 400, height: 300, data: undefined });
    expect([drawing.width, drawing.height, drawing.shapes.length]).toEqual([400, 300, 0]);
  });

  it("opens another saved drawing on the same canvas after destroy()", async () => {
    const onLineOfFirstDrawing: XY = [200, 100];
    const onLineOfSavedDrawing: XY = [200, 400];
    const other = blank();
    addShape(other.drawing, "M100 400L300 400", { strokeStyle: "#111", lineWidth: 8 });
    const data: DrawingData = JSON.parse(JSON.stringify(other.drawing));

    const canvas = newCanvas();
    const before = attach({ width: 800, height: 600, background: "#fff" }, canvas);
    addShape(before.drawing, "M100 100L300 100", { strokeStyle: "#111", lineWidth: 8 });
    await frames();
    expect(before.inked(onLineOfFirstDrawing)).toBe(true);
    before.drawing.destroy();

    const next = attach({ data }, canvas);
    await frames();
    expect(next.drawing.shapes).toHaveLength(1);
    expect(next.inked(onLineOfFirstDrawing)).toBe(false);
    expect(next.inked(onLineOfSavedDrawing)).toBe(true);
  });

  it("historyLimit and tool work together with data", () => {
    const first = blank();
    const b = attach({
      data: first.drawing.toJSON(),
      historyLimit: 1,
      tool: shapeTool(),
    });
    b.drag([100, 100], [200, 200]);
    b.drag([300, 300], [400, 400]);
    expect(b.drawing.shapes).toHaveLength(2);
    b.drawing.undo();
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(1);
  });
});

describe("drawing.toJSON", () => {
  it("returns plain data: a new value on every call, sharing nothing with the drawing", () => {
    const { drawing } = blank();
    addShape(drawing, "M100 100L300 100", { strokeStyle: "#111", lineDash: [4, 4] });
    const svg = drawing.toSVG();
    const a = drawing.toJSON();
    const b = drawing.toJSON();
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
    expect(a.schema).toBe(2);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);

    const inside = a as unknown as {
      width: number;
      shapes: Record<string, { d: string; style: { lineDash: number[] } }>;
    };
    inside.width = 1;
    for (const shape of Object.values(inside.shapes)) {
      shape.d = "M0 0L1 1";
      shape.style.lineDash.push(99);
    }
    for (const id of Object.keys(inside.shapes)) delete inside.shapes[id];
    expect(drawing.toSVG()).toBe(svg);
    expect(drawing.toJSON()).toEqual(b);
  });

  it("leaves out a line that is still being drawn, and the preview", () => {
    const b = blank();
    const { drawing } = b;
    addShape(drawing, "M100 100L300 100", { strokeStyle: "#111" });
    const before = JSON.stringify(drawing);

    drawing.preview({ d: "M400 400L600 400", style: { strokeStyle: "#c33" } });
    expect(JSON.stringify(drawing)).toBe(before);
    drawing.preview(null);

    drawing.tool = penTool();
    b.fire("pointerdown", [400, 400]);
    b.fire("pointermove", [500, 450]);
    expect(drawing.active).toBe(true);
    expect(JSON.stringify(drawing)).toBe(before);
    expect(drawing.shapes).toHaveLength(1);

    b.fire("pointerup", [500, 450]);
    expect(drawing.shapes).toHaveLength(2);
    expect(Object.keys(saved(drawing).shapes)).toHaveLength(2);
  });

  it("no change of shapes comes during a drag; the one after the release sees the drawing as it is, not active", () => {
    const b = blank();
    const { drawing } = b;
    addShape(drawing, "M100 100L300 100", { strokeStyle: "#111" });
    const before = JSON.stringify(drawing);
    const seen: { active: boolean; saved: string }[] = [];
    drawing.onChange((change) => {
      if (Object.keys(change.shapes).length === 0) return;
      seen.push({ active: drawing.active, saved: JSON.stringify(drawing) });
    });

    drawing.tool = penTool();
    b.fire("pointerdown", [400, 400]);
    b.fire("pointermove", [500, 450]);
    b.fire("pointermove", [600, 400]);
    expect(seen).toEqual([]);
    expect(JSON.stringify(drawing)).toBe(before);

    seen.length = 0;
    b.fire("pointerup", [600, 400]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => !s.active)).toBe(true);
    expect(seen.at(-1)?.saved).toBe(JSON.stringify(drawing));
    expect(seen.at(-1)?.saved).not.toBe(before);
  });

  it("a press that no tool takes is not a drag: active stays false", () => {
    const b = blank();
    b.drawing.tool = editTool();
    b.fire("pointerdown", EMPTY_PLACE);
    expect(b.drawing.active).toBe(false);
    b.fire("pointerup", EMPTY_PLACE);
  });

  it("follows undo and redo: it is the drawing as it is now", () => {
    const { drawing } = blank();
    const empty = JSON.stringify(drawing);
    addShape(drawing, "M100 100L300 100", { strokeStyle: "#111" });
    const one = JSON.stringify(drawing);
    expect(one).not.toBe(empty);
    drawing.undo();
    expect(JSON.stringify(drawing)).toBe(empty);
    drawing.redo();
    expect(JSON.stringify(drawing)).toBe(one);
  });

  it("a drawing with open and closed paths, moved ones and lines the pen drew loads back the same", () => {
    const b = blank();
    addShape(b.drawing, "M100 40l180 80l-190 -10z", { strokeStyle: "#111" });
    const open = addShape(b.drawing, "M400 40l100 0l100 0l0 100", { strokeStyle: "#111" });
    b.drawing.update([{ id: open, transform: { a: 1, d: 1, e: 10, f: 20 } }]);
    b.drawing.tool = penTool();
    b.stroke([
      [10, 500],
      [50, 520],
      [90, 500],
    ]);
    const json = saved(b.drawing);

    const other = newCanvas();
    const loaded = draw(other, { data: json as unknown as DrawingData, tool: null });
    later(() => loaded.destroy());
    expect(JSON.parse(JSON.stringify(loaded))).toEqual(json);
    expect(loaded.toSVG()).toBe(b.drawing.toSVG());
    expect(loaded.shapes).toHaveLength(3);
  });

  it("two lines the line tool drew load back the same: toJSON, then data", () => {
    const b = board({ width: 800, height: 600, background: "#ffffff" });
    b.drawing.tool = penTool({ strokeStyle: "#1d4ed8", lineWidth: 12 });
    b.drag([100, 100], [500, 300]);
    b.drag([200, 400], [700, 420]);
    expect(b.drawing.shapes).toHaveLength(2);
    const text = JSON.stringify(b.drawing);
    const again = draw(newCanvas(), { data: JSON.parse(text), tool: null });
    later(() => again.destroy());
    expect(JSON.stringify(again)).toBe(text);
    expect(again.toSVG()).toBe(b.drawing.toSVG());
  });
});

describe("data that is not a saved drawing", () => {
  const good = () => {
    const b = blank();
    addShape(b.drawing, "M100 100L300 100", { strokeStyle: "#111" });
    return saved(b.drawing) as unknown as {
      schema: number;
      width: number;
      shapes: Record<string, Record<string, unknown>>;
    };
  };
  const firstShape = (data: ReturnType<typeof good>) =>
    Object.values(data.shapes)[0] as Record<string, unknown>;

  function pressesTaken(): boolean[] {
    const taken: boolean[] = [];
    const listener = (event: Event): void => {
      taken.push(event.defaultPrevented);
    };
    document.body.addEventListener("pointerdown", listener);
    later(() => document.body.removeEventListener("pointerdown", listener));
    return taken;
  }

  const cases: [name: string, make: () => unknown, where: string | RegExp][] = [
    ["null", () => null, ""],
    ["a string of JSON that was not parsed", () => JSON.stringify(good()), ""],
    ["an array", () => [good()], ""],
    ["a number", () => 1, ""],
    ["schema 0", () => ({ ...good(), schema: 0 }), "schema"],
    ["a newer schema", () => ({ ...good(), schema: 3 }), "schema"],
    ["no schema", () => ({ ...good(), schema: undefined }), "schema"],
    ["a width of 0", () => ({ ...good(), width: 0 }), "width"],
    ["no shapes", () => ({ ...good(), shapes: undefined }), "shapes"],
    ["an unknown property", () => ({ ...good(), onload: "alert(1)" }), "onload"],
    [
      "a shape of an unknown type",
      () => {
        const data = good();
        firstShape(data).type = "image";
        return data;
      },
      /^shapes\.[\w-]+\.type$/,
    ],
    [
      "a shape with a style that is not one",
      () => {
        const data = good();
        firstShape(data).style = { lineWidth: "wide" };
        return data;
      },
      /^shapes\.[\w-]+\.style\.lineWidth$/,
    ],
    [
      "a shape under another shape's key",
      () => {
        const data = good();
        firstShape(data).id = "someone-else";
        return data;
      },
      /^shapes\.[\w-]+\.id$/,
    ],
  ];

  for (const [name, make, where] of cases) {
    it(`${name}: throws a ValidationError that says where, and leaves the canvas alone`, () => {
      const data = make();
      const canvas = newCanvas();
      canvas.style.touchAction = "pan-y";
      const style = canvas.getAttribute("style");
      const size = [canvas.width, canvas.height];
      const taken = pressesTaken();

      const thrown = catches(() => draw(canvas, { data: data as DrawingData, tool: penTool() }));
      expect(isValidationError(thrown)).toBe(true);
      if (!isValidationError(thrown)) return;
      expect(thrown.name).toBe("ValidationError");
      const places = thrown.issues.map((issue) => issue.path);
      if (typeof where === "string") expect(places).toContain(where);
      else expect(places.some((place) => where.test(place))).toBe(true);
      expect(thrown.message).not.toMatch(/\bScene\b/);

      expect(canvas.style.touchAction).toBe("pan-y");
      expect(canvas.getAttribute("style")).toBe(style);
      expect([canvas.width, canvas.height]).toEqual(size);
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, cancelable: true, isPrimary: true }),
      );
      canvas.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true }));
      expect(taken).toEqual([false]);
    });
  }

  it("the same options attach once the data is good", () => {
    const taken = pressesTaken();
    const b = attach({ data: good() as DrawingData, tool: penTool() });
    expect(b.canvas.style.touchAction).toBe("none");
    expect(b.drawing.shapes).toHaveLength(1);
    b.tap([100, 100]);
    expect(taken).toEqual([true]);
    expect(b.drawing.shapes).toHaveLength(2);
  });

  it("data on a canvas without a CSS size is not a TypeError", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const canvas = document.createElement("canvas");
    const drawing = draw(canvas, { data: good() as DrawingData });
    later(() => drawing.destroy());
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
  });

  it("changing the value after attaching does not change the drawing", () => {
    const data = good();
    const { drawing } = attach({ data: data as unknown as DrawingData });
    const svg = drawing.toSVG();
    data.width = 1;
    firstShape(data).d = "M0 0L1 1";
    for (const id of Object.keys(data.shapes)) delete data.shapes[id];
    expect(drawing.toSVG()).toBe(svg);
    expect(drawing.shapes).toHaveLength(1);
  });
});

describe("the schema 1 sample", () => {
  it("attaches, draws its six shapes, and saves as the same JSON", async () => {
    const b = attach({ data: fixture as unknown as DrawingData });
    const { drawing } = b;
    expect(drawing.shapes).toHaveLength(6);
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    expect(drawing.toSVG().match(/<path /g)).toHaveLength(6);
    // The sample is the older form: its pen lines (type "stroke") are saved as path data now, the rest as it was
    const out = saved(drawing);
    expect({ ...out, shapes: undefined }).toEqual({ ...fixture, schema: 2, shapes: undefined });
    for (const [id, was] of Object.entries(fixture.shapes)) {
      const now = out.shapes[id];
      if (was.type === "path") {
        expect(now).toEqual(was);
        continue;
      }
      const { points, pressures, type, ...kept } = was as Record<string, unknown>;
      expect(now).toMatchObject({ ...kept, type: "path" });
      expect(now?.d).toMatch(/^M/);
    }
    const again = draw(newCanvas(), { data: out as unknown as DrawingData, tool: null });
    later(() => again.destroy());
    expect(saved(again)).toEqual(out);
    await frames();
    const insideMovedTriangle: XY = [560, 410];
    const whereTriangleWasSaved: XY = [500, 330];
    const onTap: XY = [400, 100];
    const tap = drawing.shapes[2];
    expect(b.inked(ON_RECT_TOP_EDGE)).toBe(true);
    expect(b.inked(insideMovedTriangle)).toBe(true);
    expect(b.inked(whereTriangleWasSaved)).toBe(false);
    expect(shapeAt(drawing.shapes, ...onTap)).toBe(tap);
  });
});
// 時間を測るための一時的な行

import { isValidationError, moveTool, type PathStyle, penTool, shapeAt } from "path2draw";
import { describe, expect, it } from "vitest";
import {
  BLUE,
  board,
  catches,
  frames,
  IDENTITY,
  NOTHING,
  newCanvas,
  numbers,
} from "../../testing/pen-input.ts";
import { addShape, idsOf, matrixOf, shapeOf } from "../../testing/shapes.ts";

describe("drawing.shapes, update, remove, shapeAt", () => {
  it("update adds path data under an id, and the shape is in shapes", () => {
    const { drawing } = board();
    const id = addShape(drawing, "M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    expect(drawing.shapes.at(-1)?.id).toBe(id);
    expect(shapeAt(drawing.shapes, 50, 30)?.id).toBe(id);
    expect(shapeAt(drawing.shapes, 300, 300)).toBeUndefined();
    expect(drawing.remove([id])).toEqual([id]);
    expect(drawing.remove([id])).toEqual([]);
    expect(drawing.shapes).toEqual([]);
  });

  it("update takes a function that draws, and the new shape goes on top", () => {
    const { drawing } = board();
    const triangle = addShape(drawing, "M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    const circle = addShape(drawing, (path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
      strokeStyle: "#c33",
    });
    expect(idsOf(drawing)).toEqual([triangle, circle]);
    expect(shapeAt(drawing.shapes, 50, 30)?.id).toBe(circle);
    expect(shapeAt(drawing.shapes, 15, 12)?.id).toBe(triangle);
    expect(drawing.toSVG()).toContain("<path");
  });

  it("README: draws drawing.shapes on another context", () => {
    const { drawing } = board();
    addShape(drawing, "M0 0L100 0L100 100L0 100Z", { fillStyle: "#000" });
    addShape(drawing, "M200 50L300 50", { strokeStyle: "#000", lineWidth: 10 });
    const thumbnail = document.createElement("canvas");
    thumbnail.width = 400;
    thumbnail.height = 100;
    const ctx = thumbnail.getContext("2d") as CanvasRenderingContext2D;
    for (const shape of drawing.shapes) {
      const path = new Path2D(shape.d);
      ctx.fill(path);
      ctx.stroke(path);
    }
    const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    expect(alpha(50, 50)).toBe(255);
    expect(alpha(250, 50)).toBeGreaterThan(0);
    expect(alpha(150, 50)).toBe(0);
  });

  it("README: pointOf, shapeAt, remove on dblclick", () => {
    const { drawing, canvas } = board();
    const id = addShape(drawing, "M100 100L300 100L300 300L100 300Z", { fillStyle: "#36c" });
    canvas.addEventListener("dblclick", (event) => {
      const { x, y } = drawing.pointOf(event);
      const hit = shapeAt(drawing.shapes, x, y);
      if (hit) drawing.remove([hit.id]);
    });
    canvas.dispatchEvent(
      new MouseEvent("dblclick", { clientX: 20 + 100, clientY: 30 + 100, bubbles: true }),
    );
    expect(drawing.shapes).toEqual([]);
    expect(shapeAt(drawing.shapes, 200, 200)).toBeUndefined();
    expect(drawing.remove([id])).toEqual([]);
  });

  it("README: a circle tool written with the standard pointer events only", () => {
    const b = board();
    const { drawing, canvas } = b;
    const style = { strokeStyle: "#111", lineWidth: 2 };
    let start: DOMPoint | null = null;
    const circleTo = (event: PointerEvent) => (path: CanvasPath) => {
      const { x, y } = drawing.pointOf(event);
      if (!start) return;
      path.arc(start.x, start.y, Math.hypot(x - start.x, y - start.y), 0, Math.PI * 2);
    };
    canvas.addEventListener("pointerdown", (event) => {
      start = drawing.pointOf(event);
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (start) drawing.preview({ d: circleTo(event), style });
    });
    canvas.addEventListener("pointerup", (event) => {
      if (!start) return;
      drawing.preview(null);
      drawing.update([{ id: crypto.randomUUID(), d: circleTo(event), style }]);
      start = null;
    });

    b.fire("pointerdown", [400, 300]);
    b.fire("pointermove", [450, 300]);
    expect(drawing.shapes).toEqual([]);
    expect(b.changes).toHaveLength(0);
    b.fire("pointermove", [500, 300]);
    b.fire("pointerup", [500, 300]);
    expect(drawing.shapes).toHaveLength(1);
    expect(b.changes).toHaveLength(1);
    expect(shapeAt(drawing.shapes, 500, 300)?.id).toBe(drawing.shapes[0]?.id);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
  });

  it("add then undo removes it from shapes, redo brings it back with the same id, also after a redraw", async () => {
    const { drawing } = board();
    const added = addShape(drawing, "M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
    expect(shapeAt(drawing.shapes, 50, 30)).toBeUndefined();
    await frames(1);
    drawing.redo();
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.shapes[0]?.id).toBe(added);
    expect(shapeAt(drawing.shapes, 50, 30)?.id).toBe(added);
  });

  it("remove then undo brings the shape back with the same id, also after a redraw", async () => {
    const { drawing } = board();
    const id = addShape(drawing, "M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.remove([id]);
    await frames(1);
    drawing.undo();
    expect(drawing.shapes[0]?.id).toBe(id);
    expect(drawing.remove([id])).toEqual([id]);
  });

  it("remove is one undo step", () => {
    const { drawing } = board();
    const id = addShape(drawing, "M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.remove([id]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(1);
  });

  it("remove gives back no id for an id that is not in the drawing", () => {
    const { drawing } = board();
    const other = board({}, newCanvas()).drawing;
    const foreign = addShape(other, "M0 0L10 10", { strokeStyle: "#000" });
    expect(drawing.remove([foreign])).toEqual([]);
    expect(drawing.remove(["nope"])).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(idsOf(other)).toEqual([foreign]);
  });

  it("shapes is the same array object until the drawing changes", () => {
    const { drawing } = board();
    expect(drawing.shapes).toBe(drawing.shapes);
    const empty = drawing.shapes;
    const id = addShape(drawing, "M10 10L90 10", { strokeStyle: "#000" });
    const one = drawing.shapes;
    expect(one).not.toBe(empty);
    expect(drawing.shapes).toBe(one);
    drawing.remove([id]);
    expect(drawing.shapes).not.toBe(one);
  });
});

describe("invalid input of update and preview", () => {
  it("throws ValidationError (not SyntaxError) for unreadable path data, and writes nothing", () => {
    const b = board();
    const { drawing } = b;
    const error = catches(() => drawing.update([{ id: "a", d: "M10" }]));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SyntaxError);
    expect(isValidationError(error)).toBe(true);
    expect(isValidationError(error) && error.issues[0]?.path).toBe("d");
    expect(isValidationError(catches(() => drawing.update([{ id: "a", d: "hello" }])))).toBe(true);
    expect(
      isValidationError(
        catches(() =>
          drawing.update([{ id: "a", d: "M0 0L1 1", style: { strokeStyle: 5 } as never }]),
        ),
      ),
    ).toBe(true);
    expect(
      isValidationError(
        catches(() => drawing.update([{ id: "a", d: "M0 0L1 1", style: { nope: 1 } as never }])),
      ),
    ).toBe(true);
    expect(isValidationError(catches(() => drawing.preview({ d: "M10" })))).toBe(true);
    expect(drawing.shapes).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("is a ValidationError with its issues, for what update and preview throw", () => {
    const { drawing } = board();
    let seen: readonly { path?: string }[] = [];
    try {
      drawing.update([{ id: "a", d: "M 0 0 L x" }]);
    } catch (error) {
      if (!isValidationError(error)) throw error;
      seen = error.issues;
      expect(error.name).toBe("ValidationError");
    }
    expect(seen[0]?.path).toBe("d");

    seen = [];
    try {
      drawing.preview({ d: "M0 0L10 10", style: { lineWidth: -1 } });
    } catch (error) {
      if (!isValidationError(error)) throw error;
      seen = error.issues;
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(drawing.shapes).toEqual([]);
  });

  it("is not a ValidationError for the TypeError of a wrong argument", () => {
    const { drawing } = board();
    const caught = catches(() =>
      drawing.update([{ id: "a", d: new Path2D() as unknown as string }]),
    );
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as Error).name).not.toBe("ValidationError");
    expect(caught).not.toHaveProperty("issues");
  });

  it("writes a string and a function in the order given, and both give path data", () => {
    const { drawing } = board();
    drawing.update([
      { id: "from-string", d: "M10 10L90 10", style: { strokeStyle: "#000" } },
      {
        id: "from-function",
        d: (path) => {
          path.moveTo(0, 0);
          path.lineTo(50, 50);
        },
        style: { strokeStyle: "#000" },
      },
    ]);
    expect(idsOf(drawing)).toEqual(["from-string", "from-function"]);
    expect(drawing.shapes[0]?.d).toBe("M10 10L90 10");
    expect(drawing.shapes[1]?.d).toBe("M0 0L50 50");
  });

  it("throws a clear TypeError for a Path2D object, null, a number and no path data, and writes nothing", () => {
    const b = board();
    const { drawing } = b;
    for (const bad of [new Path2D("M0 0L1 1"), null, 5, undefined]) {
      const error = catches(() => drawing.update([{ id: "a", d: bad as never }]));
      expect(error, `update(${String(bad)})`).toBeInstanceOf(TypeError);
      expect((error as TypeError).message).toContain("drawing.update:");
    }
    for (const bad of [new Path2D("M0 0L1 1"), 5, undefined, "M0 0L1 1"]) {
      const error = catches(() => drawing.preview(bad as never));
      expect(error, `preview(${String(bad)})`).toBeInstanceOf(TypeError);
      expect((error as TypeError).message).toContain("drawing.preview:");
    }
    const notAnArray = catches(() => drawing.update({ id: "a", d: "M0 0L1 1" } as never));
    expect(notAnArray).toBeInstanceOf(TypeError);
    expect(drawing.shapes).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("preview(null) still works, also after preview refused a Path2D object", () => {
    const { drawing } = board();
    drawing.preview({ d: "M0 100L800 100", style: { strokeStyle: "#000", lineWidth: 20 } });
    expect(catches(() => drawing.preview({ d: new Path2D() as never }))).toBeInstanceOf(TypeError);
    expect(catches(() => drawing.preview(null))).toBeUndefined();
  });
});

describe("preview", () => {
  const LINE_STYLE = { strokeStyle: "#000", lineWidth: 20 };

  it("is shown, but is not in shapes, the SVG, the undo history or a call of onChange", async () => {
    const b = board();
    b.drawing.preview({ d: "M0 100L800 100", style: LINE_STYLE });
    await frames(1);
    expect(b.inked([400, 100])).toBe(true);
    expect(b.drawing.shapes).toEqual([]);
    expect(b.drawing.toSVG()).not.toContain("<path");
    expect(b.drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("is replaced by the next preview, and cleared by preview(null)", () => {
    const b = board();
    b.drawing.preview({ d: "M0 100L800 100", style: LINE_STYLE });
    expect(b.inked([400, 100])).toBe(true);
    b.drawing.preview({ d: "M0 400L800 400", style: LINE_STYLE });
    expect(b.inked([400, 100])).toBe(false);
    expect(b.inked([400, 400])).toBe(true);
    b.drawing.preview(null);
    expect(b.inked([400, 400])).toBe(false);
  });

  it("is kept by update, and cleared by cancel()", () => {
    const b = board();
    b.drawing.preview({ d: "M0 100L800 100", style: LINE_STYLE });
    addShape(b.drawing, "M0 400L800 400", LINE_STYLE);
    expect(b.inked([400, 100])).toBe(true);
    expect(b.inked([400, 400])).toBe(true);
    b.drawing.cancel();
    expect(b.inked([400, 100])).toBe(false);
    expect(b.inked([400, 400])).toBe(true);
  });
});

describe("what a tool does to shapes", () => {
  it("a tool that moves a shape: its id stays the same and shapeAt follows", () => {
    const b = board();
    const id = addShape(b.drawing, "M100 100L200 100L200 200L100 200Z", { fillStyle: "#36c" });
    b.drawing.tool = moveTool();

    b.drag([150, 150], [450, 350]);

    expect(new Set(b.selects)).toEqual(new Set([id]));
    expect(b.drawing.selection.ids).toEqual([id]);
    expect(b.drawing.shapes.at(-1)?.id).toBe(id);
    expect(idsOf(b.drawing)).toEqual([id]);
    expect(shapeAt(b.drawing.shapes, 450, 350)?.id).toBe(id);
    expect(shapeAt(b.drawing.shapes, 150, 150)).toBeUndefined();
    b.fire("pointerdown", [700, 500]);
    expect(b.selects.at(-1)).toBeNull();
  });

  it("restyling, moving, reordering and changing the geometry all keep the id", () => {
    const { drawing } = board();
    const first = addShape(drawing, "M0 0L10 10", { strokeStyle: "#000" });
    const second = addShape(drawing, "M20 20L30 30", { strokeStyle: "#000" });
    drawing.update([{ id: first, style: { strokeStyle: "#f00" } }]);
    drawing.update([{ id: first, transform: { a: 1, d: 1, e: 5, f: 5 } }]);
    drawing.update([{ id: first, z: { above: second } }]);
    expect(idsOf(drawing)).toEqual([second, first]);
    drawing.update([{ id: first, d: "M0 0L50 50" }]);
    expect(idsOf(drawing)).toEqual([second, first]);
    expect(shapeOf(drawing, first)?.d).toBe("M0 0L50 50");
    expect(drawing.remove([first])).toEqual([first]);
    expect(drawing.remove([first])).toEqual([]);
  });

  it("a line that a tool is drawing joins shapes when the drag ends", () => {
    const b = board({ tool: penTool({ strokeStyle: "#111", lineWidth: 4 }) });
    const lengths: number[] = [];
    b.drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) lengths.push(b.drawing.shapes.length);
    });

    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 150]);
    b.fire("pointermove", [300, 100]);
    expect(b.drawing.shapes).toEqual([]);
    expect(shapeAt(b.drawing.shapes, 100, 100)).toBeUndefined();
    b.fire("pointerup", [300, 100]);
    expect(b.drawing.shapes).toHaveLength(1);
    expect(lengths.at(-1)).toBe(1);
    expect(shapeAt(b.drawing.shapes, 100, 100)?.id).toBe(b.drawing.shapes[0]?.id);
  });
});

describe("removing every shape", () => {
  const SQUARE = "M100 100L200 100L200 200L100 200Z";
  const removeAll = (drawing: ReturnType<typeof board>["drawing"]) =>
    drawing.remove(drawing.shapes.map((s) => s.id));

  it("is one undo step; undo brings back the same ids", async () => {
    const b = board();
    const { drawing } = b;
    const a = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    const c1 = addShape(drawing, "M300 300L500 300", { strokeStyle: "#c33", lineWidth: 6 });
    const c = addShape(drawing, (path) => path.arc(600, 150, 40, 0, Math.PI * 2), {
      fillStyle: "#111",
    });
    drawing.tool = moveTool();
    b.drag([150, 150], [250, 350]);
    drawing.tool = null;
    const before = idsOf(drawing);
    expect(before).toEqual([a, c1, c]);
    expect(shapeOf(drawing, a)?.transform).toEqual([1, 0, 0, 1, 100, 200]);
    await frames();
    b.changes.length = 0;

    removeAll(drawing);
    expect(drawing.shapes).toEqual([]);
    expect(b.changes).toEqual([0]);
    expect(drawing.canUndo).toBe(true);
    expect(drawing.toSVG()).not.toContain("<path");
    await frames();

    drawing.undo();
    expect(drawing.shapes).toHaveLength(3);
    expect(idsOf(drawing)).toEqual(before);
    expect(shapeOf(drawing, a)?.transform).toEqual([1, 0, 0, 1, 100, 200]);
    expect(shapeOf(drawing, c1)?.style).toEqual({ strokeStyle: "#c33", lineWidth: 6 });
    expect(shapeAt(drawing.shapes, 250, 350)?.id).toBe(a);

    drawing.redo();
    expect(drawing.shapes).toEqual([]);
    drawing.undo();
    drawing.undo();
    expect(shapeOf(drawing, a)?.transform).toBeUndefined();
    expect(drawing.shapes[0]?.id).toBe(a);
  });

  it("a shape that undo brings back is known again at once, also when a redraw came in between", async () => {
    const { drawing } = board();
    const a = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    removeAll(drawing);
    await frames();
    expect(shapeOf(drawing, a)?.style).toBeUndefined();
    expect(drawing.remove([a])).toEqual([]);

    drawing.undo();
    expect(shapeOf(drawing, a)?.style).toEqual({ fillStyle: "#36c" });
    expect(shapeOf(drawing, a)?.transform).toBeUndefined();
    expect(drawing.remove([a])).toEqual([a]);
    expect(drawing.shapes).toEqual([]);
  });

  it("does nothing on an empty drawing: no undo step, no call of onChange", () => {
    const b = board();
    removeAll(b.drawing);
    b.drawing.remove([]);
    expect(b.changes).toEqual([]);
    expect(b.drawing.canUndo).toBe(false);

    addShape(b.drawing, SQUARE, { fillStyle: "#36c" });
    removeAll(b.drawing);
    b.changes.length = 0;
    removeAll(b.drawing);
    expect(b.changes).toEqual([]);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(1);
  });

  it("goes on with a drag in progress, as an undo step of its own, and the line being drawn is drawn after it", () => {
    const b = board();
    const kept = addShape(b.drawing, SQUARE, { fillStyle: "#36c" });
    b.drawing.tool = penTool();
    b.fire("pointerdown", [400, 400]);
    b.fire("pointermove", [500, 450]);
    expect(b.drawing.active).toBe(true);

    expect(removeAll(b.drawing)).toEqual([kept]);
    expect(b.drawing.active).toBe(true);
    expect(b.drawing.shapes).toEqual([]);
    b.fire("pointermove", [600, 400]);
    b.fire("pointerup", [600, 400]);
    expect(b.drawing.shapes).toHaveLength(1);

    b.drawing.undo();
    expect(b.drawing.shapes).toEqual([]);
    b.drawing.undo();
    expect(idsOf(b.drawing)).toEqual([kept]);
    expect(b.drawing.canUndo).toBe(true);
    b.drawing.undo();
    expect(b.drawing.shapes).toEqual([]);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("keeps the size and the background, and a preview that is shown", () => {
    const withBackground = board({ background: "#ffe" });
    addShape(withBackground.drawing, SQUARE, { fillStyle: "#36c" });
    withBackground.drawing.preview({
      d: "M400 400L600 400",
      style: { strokeStyle: "#111", lineWidth: 8 },
    });
    expect(withBackground.drawing.toSVG()).toContain("<path");

    removeAll(withBackground.drawing);
    withBackground.drawing.preview(null);
    expect([withBackground.drawing.width, withBackground.drawing.height]).toEqual([800, 600]);
    const svg = withBackground.drawing.toSVG();
    expect(svg).toContain("#ffe");
    expect(svg).not.toContain("<path");
    expect(withBackground.pixel([500, 400])).toEqual([255, 255, 238, 255]);

    const bare = board({}, newCanvas());
    addShape(bare.drawing, SQUARE, { fillStyle: "#36c" });
    bare.drawing.preview({ d: "M400 400L600 400", style: { strokeStyle: "#111", lineWidth: 8 } });
    expect(bare.inked([500, 400])).toBe(true);
    removeAll(bare.drawing);
    expect(bare.inked([500, 400])).toBe(true);
    expect(bare.inked([150, 150])).toBe(false);
    bare.drawing.preview(null);
    expect(bare.inked([500, 400])).toBe(false);
  });
});

describe("shape.transform and shape.style", () => {
  const SQUARE = "M100 100L200 100L200 200L100 200Z";
  const ownContext = (): CanvasRenderingContext2D =>
    document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;

  it("a moved shape keeps its id; with the transform applied it is hit at the new place, not the old", () => {
    const b = board({ tool: moveTool() });
    const { drawing } = b;
    const id = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    const square = new Path2D(SQUARE);
    const ctx = ownContext();
    expect(shapeOf(drawing, id)?.transform).toBeUndefined();
    expect(numbers(matrixOf(shapeOf(drawing, id)))).toEqual(IDENTITY);

    b.drag([150, 150], [450, 350]);
    expect(idsOf(drawing)).toEqual([id]);

    expect(ctx.isPointInPath(square, 150, 150)).toBe(true);
    expect(ctx.isPointInPath(square, 450, 350)).toBe(false);

    const m = matrixOf(shapeOf(drawing, id));
    expect(numbers(m)).toEqual([1, 0, 0, 1, 300, 200]);
    ctx.setTransform(m);
    expect(ctx.isPointInPath(square, 450, 350)).toBe(true);
    expect(ctx.isPointInPath(square, 150, 150)).toBe(false);

    const moved = new Path2D();
    moved.addPath(square, m);
    ctx.resetTransform();
    expect(ctx.isPointInPath(moved, 450, 350)).toBe(true);
    expect(ctx.isPointInPath(moved, 150, 150)).toBe(false);

    drawing.undo();
    expect(shapeOf(drawing, id)?.transform).toBeUndefined();
  });

  it("a drag of a tool that moves a shape is shown, and in the selection, before the release, and the transform is written when it ends", () => {
    const b = board({ tool: moveTool({ frame: false }) });
    const id = addShape(b.drawing, SQUARE, { fillStyle: "#3366cc" });
    b.fire("pointerdown", [150, 150]);
    b.fire("pointermove", [180, 190]);
    expect(b.drawing.selection.shapes[0]?.transform).toEqual([1, 0, 0, 1, 30, 40]);
    expect(b.pixel([220, 230])).toEqual(BLUE);
    expect(b.pixel([110, 110])).toEqual(NOTHING);
    expect(shapeOf(b.drawing, id)?.transform).toBeUndefined();
    b.fire("pointermove", [250, 150]);
    expect(b.drawing.selection.shapes[0]?.transform).toEqual([1, 0, 0, 1, 100, 0]);
    expect(b.pixel([290, 110])).toEqual(BLUE);
    expect(idsOf(b.drawing)).toEqual([id]);
    b.fire("pointerup", [250, 150]);
    expect(shapeOf(b.drawing, id)?.transform).toEqual([1, 0, 0, 1, 100, 0]);

    b.fire("pointerdown", [250, 150]);
    b.fire("pointermove", [300, 190]);
    b.drawing.cancel();
    expect(shapeOf(b.drawing, id)?.transform).toEqual([1, 0, 0, 1, 100, 0]);
    expect(b.drawing.selection.shapes[0]).toBe(shapeOf(b.drawing, id));
    expect(b.pixel([290, 110])).toEqual(BLUE);
    expect(b.pixel([340, 150])).toEqual(NOTHING);
  });

  it("the style is the style a shape was added with, and the style a tool gave it", () => {
    const b = board();
    const { drawing } = b;
    const style: PathStyle = {
      strokeStyle: "#111",
      lineWidth: 4,
      lineCap: "round",
      lineDash: [8, 8],
      globalAlpha: 0.5,
    };
    const line = addShape(drawing, "M100 100L300 100", style);
    expect(shapeOf(drawing, line)?.style).toEqual(style);
    expect(shapeOf(drawing, addShape(drawing, "M0 0L10 10"))?.style).toEqual({});

    drawing.tool = penTool({ strokeStyle: "#c33", lineWidth: 6 });
    b.drag([400, 400], [500, 450]);
    expect(drawing.shapes.at(-1)?.style).toEqual({
      strokeStyle: "#c33",
      lineWidth: 6,
      lineCap: "round",
      lineJoin: "round",
    });
  });

  it("a shape is frozen and is the same object each time: changing it does not change the drawing", () => {
    const { drawing } = board();
    const line = addShape(drawing, "M100 100L300 100", {
      strokeStyle: "#111",
      lineWidth: 4,
      lineDash: [8, 8],
    });
    const shape = shapeOf(drawing, line);
    if (!shape) throw new Error("the line is in the drawing");
    expect(Object.isFrozen(shape)).toBe(true);
    expect(() => Object.assign(shape, { style: { strokeStyle: "#f00" } })).toThrow(TypeError);
    expect(shapeOf(drawing, line)).toBe(shape);
    expect(shape.style).toEqual({ strokeStyle: "#111", lineWidth: 4, lineDash: [8, 8] });

    const m = matrixOf(shape);
    m.translateSelf(50, 50);
    expect(shapeOf(drawing, line)?.transform).toBeUndefined();
    expect(numbers(matrixOf(shapeOf(drawing, line)))).toEqual(IDENTITY);
    expect(shapeAt(drawing.shapes, 200, 100)?.id).toBe(line);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.canUndo).toBe(false);
  });

  it("both are undefined for an id that is not in the drawing", () => {
    const { drawing } = board();
    const other = board({}, newCanvas()).drawing;
    const foreign = addShape(other, SQUARE, { fillStyle: "#36c" });
    const removed = addShape(drawing, SQUARE, { fillStyle: "#36c" });
    drawing.remove([removed]);
    for (const id of [foreign, removed, "nope"]) {
      expect(shapeOf(drawing, id)?.transform).toBeUndefined();
      expect(shapeOf(drawing, id)?.style).toBeUndefined();
    }
    drawing.undo();
    expect(shapeOf(drawing, removed)?.style).toEqual({ fillStyle: "#36c" });
  });

  it("a part of a tool's options can be passed", () => {
    const b = board({ tool: penTool({ lineWidth: 6 }) });
    b.drag([100, 100], [300, 100]);
    expect(b.drawing.shapes[0]?.style).toMatchObject({
      strokeStyle: "#000",
      lineWidth: 6,
    });
  });

  it("is drawn where the transform says: the pixel under a moved square", () => {
    const b = board({ tool: moveTool({ frame: false }) });
    addShape(b.drawing, SQUARE, { fillStyle: "#3366cc" });
    expect(b.pixel([150, 150])).toEqual(BLUE);
    b.drag([150, 150], [450, 350]);
    expect(b.pixel([450, 350])).toEqual(BLUE);
    expect(b.pixel([150, 150])).toEqual(NOTHING);
  });
});
// 時間を測るための一時的な行

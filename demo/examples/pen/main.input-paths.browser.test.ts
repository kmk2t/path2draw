import { isValidationError, moveTool, type PathStyle, penTool } from "path2draw";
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

describe("drawing.paths, add, remove, pathAt", () => {
  it("add takes path data and returns the Path2D that is in paths", () => {
    const { drawing } = board();
    const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    expect(p).toBeInstanceOf(Path2D);
    expect(drawing.paths.at(-1)).toBe(p);
    expect(drawing.pathAt(50, 30)).toBe(p);
    expect(drawing.pathAt(300, 300)).toBeUndefined();
    expect(drawing.remove(p)).toBe(true);
    expect(drawing.remove(p)).toBe(false);
    expect(drawing.paths).toEqual([]);
  });

  it("add takes a function that draws, and the new shape goes on top", () => {
    const { drawing } = board();
    const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
      strokeStyle: "#c33",
    });
    expect(drawing.paths).toEqual([triangle, circle]);
    expect(drawing.pathAt(50, 30)).toBe(circle);
    expect(drawing.pathAt(15, 12)).toBe(triangle);
    expect(drawing.toSVG()).toContain("<path");
  });

  it("README: draws drawing.paths on another context", () => {
    const { drawing } = board();
    drawing.add("M0 0L100 0L100 100L0 100Z", { fillStyle: "#000" });
    drawing.add("M200 50L300 50", { strokeStyle: "#000", lineWidth: 10 });
    const thumbnail = document.createElement("canvas");
    thumbnail.width = 400;
    thumbnail.height = 100;
    const ctx = thumbnail.getContext("2d") as CanvasRenderingContext2D;
    for (const path of drawing.paths) {
      ctx.fill(path);
      ctx.stroke(path);
    }
    const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    expect(alpha(50, 50)).toBe(255);
    expect(alpha(250, 50)).toBeGreaterThan(0);
    expect(alpha(150, 50)).toBe(0);
  });

  it("README: pointOf, pathAt, remove on dblclick", () => {
    const { drawing, canvas } = board();
    const p = drawing.add("M100 100L300 100L300 300L100 300Z", { fillStyle: "#36c" });
    canvas.addEventListener("dblclick", (event) => {
      const { x, y } = drawing.pointOf(event);
      const hit = drawing.pathAt(x, y);
      if (hit) drawing.remove(hit);
    });
    canvas.dispatchEvent(
      new MouseEvent("dblclick", { clientX: 20 + 100, clientY: 30 + 100, bubbles: true }),
    );
    expect(drawing.paths).toEqual([]);
    expect(drawing.pathAt(200, 200)).toBeUndefined();
    expect(drawing.remove(p)).toBe(false);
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
      if (start) drawing.preview(circleTo(event), style);
    });
    canvas.addEventListener("pointerup", (event) => {
      if (!start) return;
      drawing.add(circleTo(event), style);
      start = null;
    });

    b.fire("pointerdown", [400, 300]);
    b.fire("pointermove", [450, 300]);
    expect(drawing.paths).toEqual([]);
    expect(b.changes).toHaveLength(0);
    b.fire("pointermove", [500, 300]);
    b.fire("pointerup", [500, 300]);
    expect(drawing.paths).toHaveLength(1);
    expect(b.changes).toHaveLength(1);
    expect(drawing.pathAt(500, 300)).toBe(drawing.paths[0]);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.paths).toEqual([]);
  });

  it("add then undo removes it from paths, redo brings it back with the same Path2D, also after a redraw", async () => {
    const { drawing } = board();
    const added = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.undo();
    expect(drawing.paths).toEqual([]);
    expect(drawing.pathAt(50, 30)).toBeUndefined();
    await frames(1);
    drawing.redo();
    expect(drawing.paths).toHaveLength(1);
    expect(drawing.paths[0]).toBe(added);
    expect(drawing.pathAt(50, 30)).toBe(added);
  });

  it("remove then undo brings the shape back with the same Path2D, also after a redraw", async () => {
    const { drawing } = board();
    const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.remove(p);
    await frames(1);
    drawing.undo();
    expect(drawing.paths[0]).toBe(p);
    expect(drawing.remove(p)).toBe(true);
  });

  it("remove is one undo step", () => {
    const { drawing } = board();
    const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    drawing.remove(p);
    drawing.undo();
    expect(drawing.paths).toHaveLength(1);
  });

  it("remove returns false for a Path2D that is not in the drawing", () => {
    const { drawing } = board();
    const other = board({}, newCanvas()).drawing;
    const foreign = other.add("M0 0L10 10", { strokeStyle: "#000" });
    expect(drawing.remove(foreign)).toBe(false);
    expect(drawing.remove(new Path2D("M0 0L10 10"))).toBe(false);
    expect(other.paths).toEqual([foreign]);
  });

  it("paths is the same array object until the drawing changes", () => {
    const { drawing } = board();
    expect(drawing.paths).toBe(drawing.paths);
    const empty = drawing.paths;
    const p = drawing.add("M10 10L90 10", { strokeStyle: "#000" });
    const one = drawing.paths;
    expect(one).not.toBe(empty);
    expect(drawing.paths).toBe(one);
    drawing.remove(p);
    expect(drawing.paths).not.toBe(one);
  });
});

describe("invalid input of add and preview", () => {
  it("throws ValidationError (not SyntaxError) for unreadable path data, and writes nothing", () => {
    const b = board();
    const { drawing } = b;
    const error = catches(() => drawing.add("M10"));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SyntaxError);
    expect(isValidationError(error)).toBe(true);
    expect(isValidationError(error) && error.issues[0]?.path).toBe("d");
    expect(isValidationError(catches(() => drawing.add("hello")))).toBe(true);
    expect(
      isValidationError(catches(() => drawing.add("M0 0L1 1", { strokeStyle: 5 } as never))),
    ).toBe(true);
    expect(isValidationError(catches(() => drawing.add("M0 0L1 1", { nope: 1 } as never)))).toBe(
      true,
    );
    expect(isValidationError(catches(() => drawing.preview("M10")))).toBe(true);
    expect(drawing.paths).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("is a ValidationError with its issues, for what add and preview throw", () => {
    const { drawing } = board();
    let seen: readonly { path?: string }[] = [];
    try {
      drawing.add("M 0 0 L x");
    } catch (error) {
      if (!isValidationError(error)) throw error;
      seen = error.issues;
      expect(error.name).toBe("ValidationError");
    }
    expect(seen[0]?.path).toBe("d");

    seen = [];
    try {
      drawing.preview("M0 0L10 10", { lineWidth: -1 });
    } catch (error) {
      if (!isValidationError(error)) throw error;
      seen = error.issues;
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(drawing.paths).toEqual([]);
  });

  it("is not a ValidationError for the TypeError of a wrong argument", () => {
    const { drawing } = board();
    const caught = catches(() => drawing.add(new Path2D() as unknown as string));
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as Error).name).not.toBe("ValidationError");
    expect(caught).not.toHaveProperty("issues");
  });

  it("add returns the same object as the matching element of paths, for a string and for a function", () => {
    const { drawing } = board();
    const fromString = drawing.add("M10 10L90 10", { strokeStyle: "#000" });
    const fromFunction = drawing.add(
      (path) => {
        path.moveTo(0, 0);
        path.lineTo(50, 50);
      },
      { strokeStyle: "#000" },
    );
    expect(drawing.paths[0]).toBe(fromString);
    expect(drawing.paths[1]).toBe(fromFunction);
  });

  it("throws a clear TypeError for a Path2D object, null, a number and undefined, and writes nothing", () => {
    const b = board();
    const { drawing } = b;
    for (const bad of [new Path2D("M0 0L1 1"), null, 5, undefined]) {
      for (const method of ["add", "preview"] as const) {
        if (method === "preview" && bad === null) continue;
        const error = catches(() => drawing[method](bad as never));
        expect(error, `${method}(${String(bad)})`).toBeInstanceOf(TypeError);
        expect((error as TypeError).message).toBe(
          `drawing.${method}: pass SVG path data (a string) or a function that draws on a CanvasPath; a Path2D object cannot be passed in`,
        );
      }
    }
    expect(drawing.paths).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("preview(null) still works, also after preview refused a Path2D object", () => {
    const { drawing } = board();
    drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
    expect(catches(() => drawing.preview(new Path2D() as never))).toBeInstanceOf(TypeError);
    expect(catches(() => drawing.preview(null))).toBeUndefined();
  });
});

describe("preview", () => {
  const LINE_STYLE = { strokeStyle: "#000", lineWidth: 20 };

  it("is shown, but is not in paths, the SVG, the undo history or a change event", async () => {
    const b = board();
    b.drawing.preview("M0 100L800 100", LINE_STYLE);
    await frames(1);
    expect(b.inked([400, 100])).toBe(true);
    expect(b.drawing.paths).toEqual([]);
    expect(b.drawing.toSVG()).not.toContain("<path");
    expect(b.drawing.canUndo).toBe(false);
    expect(b.changes).toEqual([]);
  });

  it("is replaced by the next preview, and cleared by preview(null)", () => {
    const b = board();
    b.drawing.preview("M0 100L800 100", LINE_STYLE);
    expect(b.inked([400, 100])).toBe(true);
    b.drawing.preview("M0 400L800 400", LINE_STYLE);
    expect(b.inked([400, 100])).toBe(false);
    expect(b.inked([400, 400])).toBe(true);
    b.drawing.preview(null);
    expect(b.inked([400, 400])).toBe(false);
  });

  it("is cleared by add and by cancel()", () => {
    const b = board();
    b.drawing.preview("M0 100L800 100", LINE_STYLE);
    b.drawing.add("M0 400L800 400", LINE_STYLE);
    expect(b.inked([400, 100])).toBe(false);
    expect(b.inked([400, 400])).toBe(true);
    b.drawing.preview("M0 100L800 100", LINE_STYLE);
    expect(b.inked([400, 100])).toBe(true);
    b.drawing.cancel();
    expect(b.inked([400, 100])).toBe(false);
  });
});

describe("what a tool does to paths", () => {
  it("a tool that moves a shape: its Path2D stays the same object and pathAt follows", () => {
    const b = board();
    const p = b.drawing.add("M100 100L200 100L200 200L100 200Z", { fillStyle: "#36c" });
    const selected: unknown[] = [];
    b.drawing.tool = moveTool({ onSelect: (s) => selected.push(s) });
    const before = b.drawing.paths;

    b.drag([150, 150], [450, 350]);

    expect(selected).toEqual([p]);
    expect(selected[0]).toBe(p);
    expect(b.drawing.paths.at(-1)).toBe(p);
    expect(b.drawing.paths).toBe(before);
    expect(b.drawing.pathAt(450, 350)).toBe(p);
    expect(b.drawing.pathAt(150, 150)).toBeUndefined();
    b.fire("pointerdown", [700, 500]);
    expect(selected.at(-1)).toBeNull();
  });

  it("restyling, moving and reordering keep the Path2D; changing the geometry replaces it", () => {
    const { drawing } = board();
    const first = drawing.add("M0 0L10 10", { strokeStyle: "#000" });
    drawing.add("M20 20L30 30", { strokeStyle: "#000" });
    drawing.update(first, { style: { strokeStyle: "#f00" } });
    drawing.update(first, { transform: { a: 1, d: 1, e: 5, f: 5 } });
    drawing.reorder(first, 1);
    expect(drawing.paths[1]).toBe(first);
    const next = drawing.update(first, { shape: "M0 0L50 50" }) as Path2D;
    expect(drawing.paths).toHaveLength(2);
    expect(drawing.paths[1]).toBe(next);
    expect(next).not.toBe(first);
    expect(drawing.remove(first)).toBe(false);
    expect(drawing.remove(next)).toBe(true);
  });

  it("a line that a tool is drawing joins paths when the drag ends", () => {
    const b = board({ tool: penTool({ strokeStyle: "#111", lineWidth: 4 }) });
    const lengths: number[] = [];
    b.drawing.addEventListener("change", () => lengths.push(b.drawing.paths.length));

    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 150]);
    b.fire("pointermove", [300, 100]);
    expect(b.drawing.paths).toEqual([]);
    expect(b.drawing.pathAt(100, 100)).toBeUndefined();
    b.fire("pointerup", [300, 100]);
    expect(b.drawing.paths).toHaveLength(1);
    expect(lengths.at(-1)).toBe(1);
    expect(b.drawing.pathAt(100, 100)).toBe(b.drawing.paths[0]);
  });
});

describe("drawing.clear", () => {
  const SQUARE = "M100 100L200 100L200 200L100 200Z";

  it("removes every shape as one undo step; undo brings back the same Path2D objects", async () => {
    const b = board();
    const { drawing } = b;
    const a = drawing.add(SQUARE, { fillStyle: "#36c" });
    const c1 = drawing.add("M300 300L500 300", { strokeStyle: "#c33", lineWidth: 6 });
    const c = drawing.add((path) => path.arc(600, 150, 40, 0, Math.PI * 2), {
      fillStyle: "#111",
    });
    drawing.tool = moveTool();
    b.drag([150, 150], [250, 350]);
    drawing.tool = null;
    const before = [...drawing.paths];
    expect(before).toEqual([a, c1, c]);
    expect(numbers(drawing.get(a)?.transform)).toEqual([1, 0, 0, 1, 100, 200]);
    await frames();
    b.changes.length = 0;

    drawing.clear();
    expect(drawing.paths).toEqual([]);
    expect(b.changes).toEqual([0]);
    expect(drawing.canUndo).toBe(true);
    expect(drawing.toSVG()).not.toContain("<path");
    await frames();

    drawing.undo();
    expect(drawing.paths).toHaveLength(3);
    for (const [i, path] of before.entries()) expect(drawing.paths[i]).toBe(path);
    expect(numbers(drawing.get(a)?.transform)).toEqual([1, 0, 0, 1, 100, 200]);
    expect(drawing.get(c1)?.style).toEqual({ strokeStyle: "#c33", lineWidth: 6 });
    expect(drawing.pathAt(250, 350)).toBe(a);

    drawing.redo();
    expect(drawing.paths).toEqual([]);
    drawing.undo();
    drawing.undo();
    expect(numbers(drawing.get(a)?.transform)).toEqual(IDENTITY);
    expect(drawing.paths[0]).toBe(a);
  });

  it("a shape that undo brings back is known again at once, also when a redraw came in between", async () => {
    const { drawing } = board();
    const a = drawing.add(SQUARE, { fillStyle: "#36c" });
    drawing.clear();
    await frames();
    expect(drawing.get(a)?.style).toBeUndefined();
    expect(drawing.remove(a)).toBe(false);

    drawing.undo();
    expect(drawing.get(a)?.style).toEqual({ fillStyle: "#36c" });
    expect(numbers(drawing.get(a)?.transform)).toEqual(IDENTITY);
    expect(drawing.remove(a)).toBe(true);
    expect(drawing.paths).toEqual([]);
  });

  it("does nothing on an empty drawing: no undo step, no change event", () => {
    const b = board();
    b.drawing.clear();
    expect(b.changes).toEqual([]);
    expect(b.drawing.canUndo).toBe(false);

    b.drawing.add(SQUARE, { fillStyle: "#36c" });
    b.drawing.clear();
    b.changes.length = 0;
    b.drawing.clear();
    expect(b.changes).toEqual([]);
    b.drawing.undo();
    expect(b.drawing.paths).toHaveLength(1);
  });

  it("cancels a drag in progress first, so the line being drawn does not come back with undo", () => {
    const b = board();
    const kept = b.drawing.add(SQUARE, { fillStyle: "#36c" });
    b.drawing.tool = penTool();
    b.fire("pointerdown", [400, 400]);
    b.fire("pointermove", [500, 450]);
    expect(b.drawing.active).toBe(true);

    b.drawing.clear();
    expect(b.drawing.active).toBe(false);
    expect(b.drawing.paths).toEqual([]);
    b.fire("pointermove", [600, 400]);
    b.fire("pointerup", [600, 400]);
    expect(b.drawing.paths).toEqual([]);

    b.drawing.undo();
    expect(b.drawing.paths).toEqual([kept]);
    expect(b.drawing.canUndo).toBe(true);
    b.drawing.undo();
    expect(b.drawing.paths).toEqual([]);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("clears the preview, and keeps the size and the background", () => {
    const withBackground = board({ background: "#ffe" });
    withBackground.drawing.add(SQUARE, { fillStyle: "#36c" });
    withBackground.drawing.preview("M400 400L600 400", { strokeStyle: "#111", lineWidth: 8 });
    expect(withBackground.drawing.toSVG()).toContain("<path");

    withBackground.drawing.clear();
    expect([withBackground.drawing.width, withBackground.drawing.height]).toEqual([800, 600]);
    const svg = withBackground.drawing.toSVG();
    expect(svg).toContain("#ffe");
    expect(svg).not.toContain("<path");
    expect(withBackground.pixel([500, 400])).toEqual([255, 255, 238, 255]);

    const bare = board({}, newCanvas());
    bare.drawing.add(SQUARE, { fillStyle: "#36c" });
    bare.drawing.preview("M400 400L600 400", { strokeStyle: "#111", lineWidth: 8 });
    expect(bare.inked([500, 400])).toBe(true);
    bare.drawing.clear();
    expect(bare.inked([500, 400])).toBe(false);
    expect(bare.inked([150, 150])).toBe(false);
  });
});

describe("drawing.get().transform and drawing.get().style", () => {
  const SQUARE = "M100 100L200 100L200 200L100 200Z";
  const ownContext = (): CanvasRenderingContext2D =>
    document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;

  it("a moved shape keeps its Path2D; with get().transform applied it is hit at the new place, not the old", () => {
    const b = board({ tool: moveTool() });
    const { drawing } = b;
    const square = drawing.add(SQUARE, { fillStyle: "#36c" });
    const ctx = ownContext();
    expect(drawing.get(square)?.transform).toBeInstanceOf(DOMMatrix);
    expect(numbers(drawing.get(square)?.transform)).toEqual(IDENTITY);

    b.drag([150, 150], [450, 350]);
    expect(drawing.paths).toEqual([square]);

    expect(ctx.isPointInPath(square, 150, 150)).toBe(true);
    expect(ctx.isPointInPath(square, 450, 350)).toBe(false);

    const m = drawing.get(square)?.transform as DOMMatrix;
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
    expect(numbers(drawing.get(square)?.transform)).toEqual(IDENTITY);
  });

  it("get().transform follows a drag of a tool that moves a shape before the release", () => {
    const b = board({ tool: moveTool() });
    const square = b.drawing.add(SQUARE, { fillStyle: "#36c" });
    b.fire("pointerdown", [150, 150]);
    b.fire("pointermove", [180, 190]);
    expect(numbers(b.drawing.get(square)?.transform)).toEqual([1, 0, 0, 1, 30, 40]);
    b.fire("pointermove", [250, 150]);
    expect(numbers(b.drawing.get(square)?.transform)).toEqual([1, 0, 0, 1, 100, 0]);
    expect(b.drawing.paths).toEqual([square]);
    b.drawing.cancel();
    expect(numbers(b.drawing.get(square)?.transform)).toEqual(IDENTITY);
  });

  it("get().style returns the style a shape was added with, and the style a tool gave it", () => {
    const b = board();
    const { drawing } = b;
    const style: PathStyle = {
      strokeStyle: "#111",
      lineWidth: 4,
      lineCap: "round",
      lineDash: [8, 8],
      globalAlpha: 0.5,
    };
    const line = drawing.add("M100 100L300 100", style);
    expect(drawing.get(line)?.style).toEqual(style);
    expect(drawing.get(drawing.add("M0 0L10 10"))?.style).toEqual({});

    drawing.tool = penTool({ strokeStyle: "#c33", lineWidth: 6 });
    b.drag([400, 400], [500, 450]);
    expect(drawing.get(drawing.paths.at(-1) as Path2D)?.style).toEqual({
      strokeStyle: "#c33",
      lineWidth: 6,
      lineCap: "round",
      lineJoin: "round",
    });
  });

  it("both return copies: changing them does not change the drawing", () => {
    const { drawing } = board();
    const line = drawing.add("M100 100L300 100", {
      strokeStyle: "#111",
      lineWidth: 4,
      lineDash: [8, 8],
    });
    const style = drawing.get(line)?.style as PathStyle;
    style.strokeStyle = "#f00";
    (style.lineDash as number[] | undefined)?.push(99);
    expect(drawing.get(line)?.style).toEqual({
      strokeStyle: "#111",
      lineWidth: 4,
      lineDash: [8, 8],
    });
    expect(drawing.get(line)?.style).not.toBe(drawing.get(line)?.style);

    const m = drawing.get(line)?.transform as DOMMatrix;
    m.translateSelf(50, 50);
    expect(numbers(drawing.get(line)?.transform)).toEqual(IDENTITY);
    expect(drawing.pathAt(200, 100)).toBe(line);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.canUndo).toBe(false);
  });

  it("both are undefined for a Path2D that is not in the drawing", () => {
    const { drawing } = board();
    const other = board({}, newCanvas()).drawing;
    const foreign = other.add(SQUARE, { fillStyle: "#36c" });
    const removed = drawing.add(SQUARE, { fillStyle: "#36c" });
    drawing.remove(removed);
    for (const path of [foreign, removed, new Path2D(SQUARE)]) {
      expect(drawing.get(path)?.transform).toBeUndefined();
      expect(drawing.get(path)?.style).toBeUndefined();
    }
    drawing.undo();
    expect(drawing.get(removed)?.style).toEqual({ fillStyle: "#36c" });
  });

  it("a part of a tool's options can be passed", () => {
    const b = board({ tool: penTool({ lineWidth: 6 }) });
    b.drag([100, 100], [300, 100]);
    expect(b.drawing.get(b.drawing.paths[0] as Path2D)?.style).toMatchObject({
      strokeStyle: "#000",
      lineWidth: 6,
    });
  });

  it("is drawn where get().transform says: the pixel under a moved square", () => {
    const b = board({ tool: moveTool({ frame: false }) });
    b.drawing.add(SQUARE, { fillStyle: "#3366cc" });
    expect(b.pixel([150, 150])).toEqual(BLUE);
    b.drag([150, 150], [450, 350]);
    expect(b.pixel([450, 350])).toEqual(BLUE);
    expect(b.pixel([150, 150])).toEqual(NOTHING);
  });
});

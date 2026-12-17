import { draw, eraserTool, lineTool, penTool, polylineTool, shapeTool } from "path2draw";
import { describe, expect, it, vi } from "vitest";
import { stubEncoder } from "../../testing/encoder.ts";
import {
  board,
  catches,
  frames,
  HEIGHT,
  LEFT,
  newCanvas,
  WIDTH,
  type XY,
} from "../../testing/pen-input.ts";
import { addShape, shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const PEN = { strokeStyle: "#111", lineWidth: 4 };
const LINE: XY[] = [
  [100, 100],
  [200, 150],
  [300, 100],
];

describe("draw: the README quick start and the tool", () => {
  it("draws, undoes, then erases, and the drawing is plain JSON", () => {
    const b = board({ tool: penTool(PEN) });
    b.stroke(LINE);
    expect(b.drawing.shapes).toHaveLength(1);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);

    b.drawing.tool = penTool(PEN);
    b.stroke(LINE);
    expect(b.drawing.shapes).toHaveLength(1);

    b.drawing.tool = eraserTool({ radius: 8 });
    b.stroke([
      [90, 100],
      [150, 120],
      [210, 150],
    ]);
    expect(b.drawing.shapes).toHaveLength(0);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(1);
    expect(JSON.parse(JSON.stringify(b.drawing)).shapes).toBeTypeOf("object");
  });

  it("changing drawing.tool in the middle of a drag leaves nothing in the drawing or the history", () => {
    const b = board({ tool: penTool(PEN) });
    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 150]);
    expect(b.drawing.active).toBe(true);

    b.drawing.tool = eraserTool({ radius: 8 });
    expect(b.drawing.active).toBe(false);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);

    b.fire("pointermove", [300, 150]);
    b.fire("pointerup", [300, 150]);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("cancel() cancels the drag, and what the drag showed goes away with it", () => {
    const b = board({ tool: eraserTool({ radius: 8 }) });
    addShape(b.drawing, "M100 100L300 100", { strokeStyle: "#000", lineWidth: 4 });
    expect(b.inked([200, 100])).toBe(true);

    b.fire("pointerdown", [150, 100]);
    expect(b.drawing.active).toBe(true);
    b.drawing.cancel();
    expect(b.drawing.active).toBe(false);
    expect(b.inked([200, 100])).toBe(true);
    expect(b.drawing.shapes).toHaveLength(1);
    b.fire("pointerup", [150, 100]);
    expect(b.drawing.shapes).toHaveLength(1);
  });

  it("a null tool only displays", () => {
    const b = board();
    b.drag([100, 100], [200, 200]);
    expect(b.drawing.tool).toBeNull();
    expect(b.drawing.shapes).toHaveLength(0);
  });

  it("sizes the canvas from its CSS size and the pixel ratio, and sets touch-action", async () => {
    const b = board({ maxPixelRatio: 1 });
    expect(b.canvas.width).toBe(400);
    expect(b.canvas.height).toBe(300);
    expect(b.canvas.style.touchAction).toBe("none");

    b.canvas.style.width = "200px";
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(b.canvas.width).toBe(200);
    expect(b.canvas.height).toBe(150);
  });

  it("redraws when the drawing changes, once per frame", async () => {
    let draws = 0;
    const b = board({ afterDraw: () => draws++ });
    await frames(2);
    const before = draws;
    for (const x of [10, 20, 30]) addShape(b.drawing, `M${x} 0L${x} 10`, { strokeStyle: "#000" });
    await frames(2);
    expect(draws - before).toBe(1);
  });

  it("destroy removes the listeners and cancels a drag in progress", () => {
    const b = board({ tool: penTool(PEN) });
    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [150, 120]);
    expect(b.drawing.active).toBe(true);
    b.drawing.destroy();
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
    b.drag([100, 100], [200, 200]);
    expect(b.drawing.shapes).toHaveLength(0);
  });
});

describe("draw with width and height", () => {
  const blank = () => board({ tool: penTool(PEN) });

  it("draws a line, undoes it and redoes it, and says what can be undone", () => {
    const b = blank();
    expect([b.drawing.width, b.drawing.height]).toEqual([WIDTH, HEIGHT]);
    expect([b.drawing.canUndo, b.drawing.canRedo]).toEqual([false, false]);
    expect(b.drawing.toSVG()).not.toContain("<path");

    b.stroke(LINE);
    expect([b.drawing.canUndo, b.drawing.canRedo]).toEqual([true, false]);
    const drawn = b.drawing.toSVG();
    expect(drawn).toMatch(/<(path|polyline)/);

    b.drawing.undo();
    expect([b.drawing.canUndo, b.drawing.canRedo]).toEqual([false, true]);
    expect(b.drawing.toSVG()).not.toMatch(/<(path|polyline)/);

    b.drawing.redo();
    expect([b.drawing.canUndo, b.drawing.canRedo]).toEqual([true, false]);
    expect(b.drawing.toSVG()).toBe(drawn);
  });

  it('fires "change" after a line, undo and redo, but not while a line is being shown', () => {
    const b = board({ tool: lineTool(PEN) });
    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 200]);
    b.fire("pointermove", [300, 300]);
    expect(b.changes).toHaveLength(0);
    expect(b.drawing.shapes).toHaveLength(0);
    b.fire("pointerup", [300, 300]);
    expect(b.changes.length).toBeGreaterThan(0);
    const afterLine = b.changes.length;
    b.drawing.undo();
    expect(b.changes).toHaveLength(afterLine + 1);
    b.drawing.redo();
    expect(b.changes).toHaveLength(afterLine + 2);
  });

  it("onChange calls the listener after every change but not at once, until it is stopped", () => {
    const b = blank();
    const seen: boolean[][] = [];
    const stop = b.drawing.onChange(() => seen.push([b.drawing.canUndo, b.drawing.canRedo]));
    expect(seen).toEqual([]);

    b.stroke(LINE);
    expect(seen.at(-1)).toEqual([true, false]);
    b.drawing.undo();
    expect(seen.at(-1)).toEqual([false, true]);
    b.drawing.redo();
    expect(seen.at(-1)).toEqual([true, false]);

    const calls = seen.length;
    b.drawing.preview({ d: "M0 0L10 10", style: { strokeStyle: "#000" } });
    expect(seen.length).toBe(calls);

    stop();
    b.drawing.undo();
    expect(seen.length).toBe(calls);
  });

  it("onChange: two listeners that are one function are independent, and destroy stops them", () => {
    const { drawing } = blank();
    let calls = 0;
    const listener = () => calls++;
    const stopFirst = drawing.onChange(listener);
    drawing.onChange(listener);
    expect(calls).toBe(0);

    addShape(drawing, "M0 0L10 10", { strokeStyle: "#000" });
    expect(calls).toBe(2);
    stopFirst();
    addShape(drawing, "M0 0L20 20", { strokeStyle: "#000" });
    expect(calls).toBe(3);

    drawing.destroy();
    drawing.undo();
    expect(calls).toBe(3);
  });

  it("without width and height, the drawing takes the canvas's CSS size", () => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:400px;height:300px;padding:5px;border:2px solid";
    document.body.append(canvas);
    later(() => canvas.remove());
    const drawing = draw(canvas);
    later(() => drawing.destroy());
    expect([drawing.width, drawing.height]).toEqual([400, 300]);
  });

  it("takes the CSS size only for the side that is left out", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const drawing = board({ width: 800, height: undefined }).drawing;
    expect([drawing.width, drawing.height]).toEqual([800, 300]);
  });

  it("throws TypeError without a size when the canvas has no CSS size", () => {
    const detached = document.createElement("canvas");
    expect(() => draw(detached)).toThrow(TypeError);
    const hidden = newCanvas();
    hidden.style.display = "none";
    expect(() => draw(hidden, { width: 800 })).toThrow(
      /give the canvas a CSS size, or pass `width` and `height`/,
    );
    expect(hidden.style.touchAction).toBe("");
  });

  it("pointOf gives the point in the drawing when the CSS size differs", () => {
    const b = blank();
    const p = b.drawing.pointOf(new PointerEvent("pointermove", { clientX: 120, clientY: 105 }));
    expect(p).toBeInstanceOf(DOMPoint);
    expect([p.x, p.y]).toEqual([200, 150]);
    expect(b.canvas.clientWidth).toBe(400);
    const q = b.drawing.pointOf({ clientX: LEFT + 100, clientY: 30 + 75 });
    expect([q.x, q.y]).toEqual([200, 150]);
  });

  it("toBlob hands the drawing over as PNG at its size, and passes the options on", async () => {
    const b = blank();
    b.stroke(LINE);
    const encoded = stubEncoder();
    await b.drawing.toBlob();
    await b.drawing.toBlob({ type: "image/jpeg", quality: 0.9, scale: 2 });
    const [png, jpeg] = encoded;
    expect([png?.type, png?.raster.width, png?.raster.height]).toEqual(["image/png", 800, 600]);
    expect(png?.pixel(100, 100)[3]).toBeGreaterThan(0);
    expect(png?.pixel(100, 300)).toEqual([0, 0, 0, 0]);
    expect([jpeg?.type, jpeg?.quality, jpeg?.raster.width]).toEqual(["image/jpeg", 0.9, 1600]);
  });

  it("validates draw options eagerly with consistent TypeError / RangeError", () => {
    const canvas = newCanvas();
    for (const bad of [
      { width: -1 },
      { width: 0 },
      { width: Number.POSITIVE_INFINITY },
      { height: Number.NaN },
      { background: "a".repeat(201) },
      { historyLimit: -1 },
      { historyLimit: Number.NaN },
      { maxPixelRatio: 0 },
      { maxPixelRatio: -1 },
      { maxPixelRatio: Number.NaN },
      { maxZoom: 0.5 },
      { maxZoom: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => draw(canvas, { width: 800, height: 600, ...bad }), JSON.stringify(bad)).toThrow(
        RangeError,
      );
    }
    for (const bad of [
      { width: "800" as never },
      { height: null as never },
      { background: 123 as never },
      { historyLimit: "10" as never },
      { maxPixelRatio: "2" as never },
      { maxZoom: "8" as never },
    ]) {
      expect(() => draw(canvas, { width: 800, height: 600, ...bad }), JSON.stringify(bad)).toThrow(
        TypeError,
      );
    }
    expect(canvas.style.touchAction).toBe("");
  });

  it("finishTool asks the tool to finish, and says whether it had anything to finish", () => {
    const b = blank();
    expect(b.drawing.finishTool()).toBe(false);
    b.drawing.tool = null;
    expect(b.drawing.finishTool()).toBe(false);

    b.drawing.tool = polylineTool(PEN);
    expect(b.drawing.finishTool()).toBe(false);
    b.drag([100, 100], [200, 100]);
    expect(b.drawing.shapes).toHaveLength(1);
    expect(b.drawing.finishTool()).toBe(true);
    expect(b.drawing.finishTool()).toBe(false);
    b.drag([100, 200], [200, 200]);
    expect(b.drawing.shapes).toHaveLength(2);
  });

  it("throws a structured ValidationError with code and 0-based offset for invalid path data", () => {
    const { drawing } = blank();
    const caught = catches(() => drawing.update([{ id: "bad", d: "M10 10L20 x" }]));
    expect(caught).toBeInstanceOf(Error);
    expect(caught).toMatchObject({ name: "ValidationError" });
    const { issues, message } = caught as { issues: unknown[]; message: string };
    expect(issues[0]).toEqual({
      path: "d",
      code: "invalid_path",
      offset: 10,
      message: "a number is required",
    });
    expect(message).toContain("at character 11 of 11");
  });

  it("defensively copies style and lineDash in update() and preview()", () => {
    const b = blank();
    const dash = [6, 3];
    const style = { strokeStyle: "#112233", lineWidth: 4, lineDash: dash };
    const added = addShape(b.drawing, "M10 10L50 50", style);

    style.strokeStyle = "#ff0000";
    style.lineWidth = 20;
    dash.push(10);

    const expected = { strokeStyle: "#112233", lineWidth: 4, lineDash: [6, 3] };
    expect(shapeOf(b.drawing, added)?.style).toEqual(expected);
    expect(b.drawing.toSVG()).toContain("#112233");
    expect(b.drawing.toSVG()).not.toContain("#ff0000");

    b.drawing.undo();
    b.drawing.redo();
    expect(shapeOf(b.drawing, added)?.style).toEqual(expected);

    const previewDash = [4, 4];
    const previewStyle = { strokeStyle: "#00aa00", lineDash: previewDash };
    b.drawing.preview({ d: "M20 20L60 60", style: previewStyle });
    previewStyle.strokeStyle = "#0000ff";
    previewDash[0] = 99;
    const [, g, blue] = b.pixel([20, 20]);
    expect(g).toBeGreaterThan(blue);
  });

  it("rejects attaching a second drawing to the same canvas until destroy() is called", () => {
    const b = blank();
    expect(() => draw(b.canvas, { width: 800, height: 600 })).toThrow(/destroy/);
    b.drawing.destroy();
    const next = draw(b.canvas, { width: 800, height: 600 });
    later(() => next.destroy());
    expect(next.width).toBe(800);
  });

  it("treats mutations, setters, and events as safe no-ops after destroy()", () => {
    const { drawing } = blank();
    const shape = addShape(drawing, "M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    addShape(drawing, "M20 20L60 60", { strokeStyle: "#000", lineWidth: 2 });
    drawing.select([shape]);

    let changes = 0;
    let selects = 0;
    let zooms = 0;
    drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) changes++;
      if (change.selection) selects++;
      if (change.view) zooms++;
    });

    drawing.destroy();
    const snapshot = JSON.stringify(drawing.toJSON());

    expect(drawing.active).toBe(false);
    drawing.tool = lineTool();
    drawing.color = "#ff0000";
    drawing.lineWidth = 10;
    drawing.changeCanvas({ fit: "width" });
    drawing.changeCanvas({ zoom: 2 });
    drawing.changeCanvas({ zoom: 3, at: { x: 100, y: 100 } });
    drawing.changeCanvas({ scrollBy: { x: 20, y: 20 } });
    drawing.undo();
    drawing.redo();
    drawing.update([{ id: "late", d: "M0 0L10 10" }]);
    expect(drawing.remove([shape])).toEqual([]);
    drawing.update([{ id: shape, style: { strokeStyle: "#ff0000" } }]);
    drawing.update([{ id: shape, z: { above: drawing.shapes.at(-1)?.id as string } }]);
    expect(drawing.select([])).toBe(false);
    expect(drawing.finishTool()).toBe(false);
    drawing.preview({ d: "M0 0L10 10" });
    drawing.cancel();
    drawing.remove(drawing.shapes.map((s) => s.id));
    drawing.redraw();

    expect(JSON.stringify(drawing.toJSON())).toBe(snapshot);
    expect(changes).toBe(0);
    expect(selects).toBe(0);
    expect(zooms).toBe(0);
  });

  it("a tool made without options draws in the color #000 and the width 2", () => {
    const b = board({ tool: shapeTool() });
    b.drag([400, 300], [600, 500]);
    expect(b.drawing.shapes[0]?.style).toMatchObject({
      strokeStyle: "#000",
      lineWidth: 2,
    });
    b.drawing.tool = penTool();
    b.drag([100, 100], [300, 100]);
    expect(b.drawing.shapes[1]?.style).toMatchObject({
      strokeStyle: "#000",
      lineWidth: 2,
    });
    b.drawing.tool = lineTool({ lineWidth: 6 });
    b.drag([100, 200], [300, 200]);
    expect(b.drawing.shapes[2]?.style).toMatchObject({
      strokeStyle: "#000",
      lineWidth: 6,
    });
  });

  it("an eraser without options reaches a line within its default radius of 8 units", () => {
    const b = board();
    addShape(b.drawing, "M100 100L300 100", { strokeStyle: "#000", lineWidth: 2 });
    b.drawing.tool = eraserTool();
    const justOutOfReach = 100 + 1 + 8 + 3;
    const justInReach = 100 + 1 + 8 - 1;
    b.drag([200, justOutOfReach], [200, justOutOfReach]);
    expect(b.drawing.shapes).toHaveLength(1);
    b.drag([200, justInReach], [200, justInReach]);
    expect(b.drawing.shapes).toHaveLength(0);
  });
});

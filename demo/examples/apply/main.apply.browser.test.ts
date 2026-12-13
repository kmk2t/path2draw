import {
  type DrawingChangeEvent,
  draw,
  moveTool,
  penTool,
  type ShapeChanges,
  type ShapeData,
} from "path2draw";
import { describe, expect, it } from "vitest";
import { fire, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

const line = (id: string, y: number, more: Partial<ShapeData> = {}): ShapeData =>
  ({
    type: "path",
    id,
    z: "V",
    d: `M100 ${y}L700 ${y}`,
    style: { strokeStyle: "#000", lineWidth: 8 },
    ...more,
  }) as ShapeData;

function board() {
  const canvas = openPage(html) as HTMLCanvasElement;
  const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });
  const events: DrawingChangeEvent[] = [];
  drawing.addEventListener("change", (event) => events.push(event));
  const ids = () => Object.keys(drawing.toJSON().shapes).sort();
  return { canvas, drawing, events, ids };
}

describe("drawing.apply writes shapes by id, outside the undo history", () => {
  it("puts a shape by id, removes one with null, and leaves the shapes it does not name", async () => {
    const { canvas, drawing, ids } = board();
    const own = drawing.get(drawing.add("M100 500L700 500", { strokeStyle: "#000" }) as Path2D)
      ?.id as string;
    expect(drawing.apply({ a: line("a", 100), b: line("b", 200) })).toBe(true);
    expect(ids()).toEqual([own, "a", "b"].sort());
    await frames();
    expect([isDark(canvas, 400, 100), isDark(canvas, 400, 200)]).toEqual([true, true]);

    expect(drawing.apply({ a: line("a", 300), b: null })).toBe(true);
    expect(ids()).toEqual([own, "a"].sort());
    expect(drawing.toJSON().shapes.a).toEqual(line("a", 300));
    await frames();
    expect([
      isWhite(canvas, 400, 100),
      isWhite(canvas, 400, 200),
      isDark(canvas, 400, 300),
    ]).toEqual([true, true, true]);
  });

  it("is not an undo step: undo() and redo() go over your own steps and leave what it wrote", () => {
    const { drawing, ids } = board();
    const own = drawing.get(drawing.add("M100 500L700 500", { strokeStyle: "#000" }) as Path2D)
      ?.id as string;
    drawing.apply({ a: line("a", 100) });
    expect([drawing.canUndo, drawing.canRedo]).toEqual([true, false]);
    drawing.undo();
    expect(ids()).toEqual(["a"]);
    drawing.apply({ b: line("b", 200) });
    expect([drawing.canUndo, drawing.canRedo]).toEqual([false, true]);
    drawing.redo();
    expect(ids()).toEqual([own, "a", "b"].sort());
  });

  it('fires one "change" with applied: true and the shapes it wrote', () => {
    const { drawing, events } = board();
    drawing.apply({ a: line("a", 100), b: line("b", 200) });
    drawing.apply({ a: null });
    expect(events.map((e) => [e.applied, e.shapes])).toEqual([
      [true, { a: line("a", 100), b: line("b", 200) }],
      [true, { a: null }],
    ]);
  });

  it("shows at once while the pen is pressed, the pen goes on, and cancelling the press leaves it", async () => {
    const { canvas, drawing, events, ids } = board();
    drawing.tool = penTool({ lineWidth: 6 });
    fire(canvas, "pointerdown", 100, 400);
    fire(canvas, "pointermove", 300, 400);
    events.length = 0;
    drawing.apply({ a: line("a", 100) });
    expect(drawing.paths.length).toBe(1);
    expect(drawing.get("a")?.id).toBe("a");
    expect(events.map((e) => [e.applied, Object.keys(e.shapes)])).toEqual([[true, ["a"]]]);
    await frames();
    expect(isDark(canvas, 400, 100)).toBe(true);
    expect(drawing.active).toBe(true);

    fire(canvas, "pointermove", 500, 400);
    fire(canvas, "pointerup", 500, 400);
    await frames();
    expect(drawing.paths.length).toBe(2);
    expect(isDark(canvas, 400, 400)).toBe(true);
    const own = ids().find((id) => id !== "a") as string;
    const ended = events.at(-1) as DrawingChangeEvent;
    expect([ended.applied, Object.keys(ended.shapes)]).toEqual([false, [own]]);

    fire(canvas, "pointerdown", 100, 500);
    fire(canvas, "pointermove", 300, 500);
    drawing.apply({ b: line("b", 200) });
    drawing.cancel();
    expect(ids()).toEqual([own, "a", "b"].sort());
    drawing.undo();
    expect(ids()).toEqual(["a", "b"]);
  });

  it("takes a transform that rotates, and pathAt finds the shape where it is drawn", () => {
    const { drawing } = board();
    const turned = new DOMMatrix().translate(400, 300).rotate(90).translate(-400, -300);
    const { a, b, c, d, e, f } = turned;
    drawing.apply({
      v: line("v", 300, { transform: [a, b, c, d, e, f] }),
    });
    const path = drawing.paths[0];
    expect(drawing.pathAt(400, 100)).toBe(path);
    expect(drawing.pathAt(200, 300)).toBeUndefined();
  });

  it("skips a shape that is not valid, writes the others and returns false", () => {
    const { drawing, ids, events } = board();
    const broken: Record<string, unknown> = {
      ok: line("ok", 100),
      d: line("d", 200, { d: "M0 0 L" } as Partial<ShapeData>),
      style: line("style", 200, { style: { lineWidth: -1 } }),
      z: line("z", 200, { z: "0" }),
      type: { ...line("type", 200), type: "text" },
      key: line("other", 200),
      shape: 5,
    };
    expect(drawing.apply(broken as ShapeChanges)).toBe(false);
    expect(ids()).toEqual(["ok"]);
    expect(events.length).toBe(1);
  });

  it("throws TypeError for a value that is not shapes by id, and writes nothing", () => {
    const { drawing, ids, events } = board();
    for (const value of [null, undefined, [line("a", 100)], "a", 5]) {
      expect(() => drawing.apply(value as unknown as ShapeChanges)).toThrow(TypeError);
    }
    expect(ids()).toEqual([]);
    expect(events).toEqual([]);
  });

  it('can be called from a "change" listener', () => {
    const { drawing, ids } = board();
    const errors: unknown[] = [];
    let seen = 0;
    drawing.addEventListener("change", (event) => {
      seen++;
      if (event.applied) return;
      try {
        drawing.apply({ echo: line("echo", 300) });
      } catch (error) {
        errors.push(error);
      }
    });
    const own = drawing.get(drawing.add("M100 500L700 500", { strokeStyle: "#000" }) as Path2D)
      ?.id as string;
    expect(errors).toEqual([]);
    expect(seen).toBe(2);
    expect(ids()).toEqual([own, "echo"].sort());
  });

  it("removes a shape that the move tool is dragging: the press ends without an error and the shape stays removed", async () => {
    const { canvas, drawing, events, ids } = board();
    drawing.apply({ a: line("a", 300), b: line("b", 500) });
    drawing.tool = moveTool();
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.error ?? event.message);
      event.preventDefault();
    };
    window.addEventListener("error", onError);
    try {
      fire(canvas, "pointerdown", 400, 300);
      fire(canvas, "pointermove", 420, 320);
      events.length = 0;

      expect(drawing.apply({ a: null })).toBe(true);
      expect(ids()).toEqual(["b"]);
      expect(events.map((e) => [e.applied, e.shapes])).toEqual([[true, { a: null }]]);

      fire(canvas, "pointermove", 440, 340);
      fire(canvas, "pointerup", 440, 340);
      await frames();
      expect(errors).toEqual([]);
      expect(ids()).toEqual(["b"]);
      expect(drawing.active).toBe(false);

      drawing.undo();
      expect(ids()).toEqual(["b"]);
    } finally {
      window.removeEventListener("error", onError);
    }
  });
});

import { type DrawingChangeEvent, draw, eraserTool, penTool, type ShapeChanges } from "path2draw";
import { describe, expect, it } from "vitest";
import { drag, fire, frames, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

function board() {
  const canvas = openPage(html) as HTMLCanvasElement;
  const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });
  const events: DrawingChangeEvent[] = [];
  drawing.addEventListener("change", (event) => events.push(event));
  const takeChangedKinds = () => {
    const seen = events.splice(0).map((e) => e.shapes);
    return seen.map((shapes) => kinds(shapes));
  };
  return { canvas, drawing, events, takeChangedKinds };
}

const kinds = (shapes: ShapeChanges) =>
  Object.entries(shapes)
    .map(([id, shape]) => [id, shape === null ? null : shape.type] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));

const idOf = (drawing: ReturnType<typeof draw>, path: Path2D | undefined) =>
  drawing.get(path as Path2D)?.id as string;

describe('the "change" event tells which shapes changed', () => {
  it("a pen line: empty while it is pressed, then that one line when it is released", async () => {
    const { canvas, drawing, events } = board();
    drawing.tool = penTool({ lineWidth: 4 });
    fire(canvas, "pointerdown", 100, 100);
    fire(canvas, "pointermove", 200, 120);
    fire(canvas, "pointermove", 300, 160);
    await frames();
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => Object.keys(e.shapes).length === 0)).toBe(true);
    expect(events.every((e) => e.applied === false)).toBe(true);
    events.length = 0;

    fire(canvas, "pointerup", 300, 160);
    await frames();
    expect(events.length).toBe(1);
    const [event] = events as [DrawingChangeEvent];
    const id = idOf(drawing, drawing.paths[0]);
    expect(Object.keys(event.shapes)).toEqual([id]);
    expect(event.shapes[id]).toEqual(drawing.toJSON().shapes[id]);
    expect(event.shapes[id]?.type).toBe("path");
    expect(event.applied).toBe(false);
  });

  it("add, remove, update, reorder, clear, undo and redo tell only the shapes they changed", () => {
    const { drawing, takeChangedKinds } = board();
    const a = drawing.add("M10 10L100 10", { strokeStyle: "#000" });
    const b = drawing.add("M10 50L100 50", { strokeStyle: "#000" });
    const c = drawing.add("M10 90L100 90", { strokeStyle: "#000" });
    const [ida, idb, idc] = [a, b, c].map((p) => idOf(drawing, p)) as [string, string, string];
    expect(takeChangedKinds()).toEqual([[[ida, "path"]], [[idb, "path"]], [[idc, "path"]]]);

    drawing.update(b, { style: { strokeStyle: "#f00" } });
    drawing.update(b, { transform: { a: 2, d: 2, e: 5, f: 5 } });
    drawing.update(b, { hidden: true });
    drawing.update(b, { hidden: false, locked: true });
    expect(takeChangedKinds()).toEqual([
      [[idb, "path"]],
      [[idb, "path"]],
      [[idb, "path"]],
      [[idb, "path"]],
    ]);
    const reshaped = drawing.update(b, { shape: "M0 0L1 1" });
    expect(takeChangedKinds()).toEqual([[[idb, "path"]]]);
    expect(drawing.get(reshaped as Path2D)?.id).toBe(idb);

    drawing.reorder(c, 0);
    expect(takeChangedKinds()).toEqual([[[idc, "path"]]]);

    drawing.remove(a);
    expect(takeChangedKinds()).toEqual([[[ida, null]]]);
    drawing.undo();
    expect(takeChangedKinds()).toEqual([[[ida, "path"]]]);
    drawing.redo();
    expect(takeChangedKinds()).toEqual([[[ida, null]]]);

    drawing.clear();
    expect(takeChangedKinds()).toEqual([kinds({ [idb]: null, [idc]: null })]);
    drawing.undo();
    expect(takeChangedKinds()).toEqual([
      [
        [idb, "path"],
        [idc, "path"],
      ].sort(([x], [y]) => ((x as string) < (y as string) ? -1 : 1)),
    ]);
  });

  it("the shape it tells is what toJSON has, and a new object each time", () => {
    const { drawing, events } = board();
    const path = drawing.add("M10 10L100 10", { strokeStyle: "#000", lineDash: [4, 2] });
    const id = idOf(drawing, path);
    const [event] = events.splice(0) as [DrawingChangeEvent];
    expect(event.shapes[id]).toEqual(drawing.toJSON().shapes[id]);
    const shape = event.shapes[id] as unknown as { style: { lineDash: number[] } };
    shape.style.lineDash[0] = 99;
    expect(drawing.get(path)?.style.lineDash).toEqual([4, 2]);
  });

  it("an eraser that erases a part of a line: one event with the cut line, its new part and the line it erased whole", async () => {
    const { canvas, drawing, takeChangedKinds } = board();
    const style = { strokeStyle: "#000", lineWidth: 6 };
    const cut = idOf(drawing, drawing.add("M100 300L700 300", style));
    const gone = idOf(drawing, drawing.add("M397 280L403 280", style));
    drawing.add("M100 500L700 500", style);
    takeChangedKinds();
    drawing.tool = eraserTool({ part: true, radius: 10 });
    await drag(canvas, [
      [400, 250],
      [400, 350],
    ]);
    const [shapes, ...more] = takeChangedKinds() as [ReturnType<typeof kinds>];
    expect(more).toEqual([]);
    const added = shapes.filter(([key]) => key !== cut && key !== gone);
    expect(shapes.filter(([key]) => key === cut || key === gone)).toEqual(
      kinds({ [cut]: drawing.toJSON().shapes[cut] ?? null, [gone]: null }),
    );
    expect(added.map(([, type]) => type)).toEqual(["path"]);
    expect(drawing.paths.length).toBe(3);
  });

  it("get(path).id and get(id) are the same shape, and an unknown id is undefined", () => {
    const { drawing } = board();
    const path = drawing.add("M10 10L100 10", { strokeStyle: "#000" });
    const byPath = drawing.get(path);
    const byId = drawing.get(byPath?.id as string);
    expect(byId).toEqual(byPath);
    expect(Object.keys(drawing.toJSON().shapes)).toEqual([byPath?.id]);
    expect(drawing.get("no-such-id")).toBeUndefined();
    drawing.remove(path);
    expect(drawing.get(byPath?.id as string)).toBeUndefined();
  });

  it("a shape added with a method while a tool is pressed comes when the press ends, also if the press changed nothing or was cancelled", async () => {
    const { canvas, drawing, events } = board();
    drawing.tool = eraserTool();
    fire(canvas, "pointerdown", 400, 250);
    fire(canvas, "pointermove", 400, 300);
    drawing.add("M10 10L50 50", { strokeStyle: "#000" });
    expect(events.every((e) => Object.keys(e.shapes).length === 0)).toBe(true);
    events.length = 0;

    fire(canvas, "pointerup", 400, 300);
    await frames();
    const [first] = Object.keys(drawing.toJSON().shapes) as [string];
    expect(events.length).toBe(1);
    expect(Object.keys(events[0]?.shapes ?? {})).toEqual([first]);
    expect(events[0]?.applied).toBe(false);
    expect(events[0]?.shapes[first]).toEqual(drawing.toJSON().shapes[first]);
    events.length = 0;

    fire(canvas, "pointerdown", 400, 250);
    fire(canvas, "pointermove", 400, 300);
    drawing.add("M10 60L50 90", { strokeStyle: "#000" });
    events.length = 0;
    drawing.cancel();
    const second = Object.keys(drawing.toJSON().shapes).filter((id) => id !== first);
    expect(second.length).toBe(1);
    expect(events.length).toBe(1);
    expect(Object.keys(events[0]?.shapes ?? {})).toEqual(second);
    expect(events[0]?.applied).toBe(false);

    events.length = 0;
    fire(canvas, "pointerdown", 400, 250);
    fire(canvas, "pointermove", 400, 300);
    fire(canvas, "pointerup", 400, 300);
    await frames();
    expect(events).toEqual([]);
  });
});

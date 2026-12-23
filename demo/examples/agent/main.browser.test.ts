import { describe, expect, it } from "vitest";
import { $, button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

interface Shape {
  id: string;
  bounds: { x: number; y: number; width: number; height: number } | null;
  style: Record<string, unknown>;
  groups?: string[];
}
interface State {
  width: number;
  height: number;
  shapes: Shape[];
  canUndo: boolean;
  canRedo: boolean;
}
interface Edited extends State {
  added: string[];
  undoSteps: number;
}

const call = async <T>(name: string, input?: unknown) =>
  (await window.path2drawTools.call(name, input)) as T;

describe("the page agent", () => {
  it("reads, adds, changes, removes, undoes and exports through the tools of the page", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();

    expect(await window.path2drawTools.registered).toBeNull();
    await eventually(() => expect($("#surface").textContent).toContain("not found"));
    expect(window.path2drawTools.list().map((tool) => tool.name)).toEqual([
      "path2draw_read_drawing",
      "path2draw_edit_shapes",
      "path2draw_undo",
      "path2draw_redo",
      "path2draw_export",
    ]);

    const empty = await call<State>("path2draw_read_drawing");
    expect(empty).toMatchObject({ width: 800, height: 600, shapes: [], canUndo: false });

    const added = await call<Edited>("path2draw_edit_shapes", {
      add: [
        { id: "box", rect: { x: 100, y: 100, width: 200, height: 100 } },
        { id: "bar", line: { x1: 400, y1: 100, x2: 700, y2: 100 } },
      ],
    });
    await frames();
    expect(added.added).toEqual(["box", "bar"]);
    expect(added.undoSteps).toBe(1);
    expect(isDark(canvas, 100, 150)).toBe(true);
    expect(isDark(canvas, 550, 100)).toBe(true);

    const read = await call<State>("path2draw_read_drawing");
    expect(read.shapes.map(({ id, bounds }) => [id, bounds])).toEqual([
      ["box", { x: 100, y: 100, width: 200, height: 100 }],
      ["bar", { x: 400, y: 100, width: 300, height: 0 }],
    ]);

    const changed = await call<State>("path2draw_edit_shapes", {
      change: [
        { id: "box", moveBy: { dx: 100, dy: 0 } },
        { id: "bar", style: { strokeStyle: "#e03131", lineWidth: 8 } },
      ],
    });
    await frames();
    expect(changed.shapes[0]?.bounds).toEqual({ x: 200, y: 100, width: 200, height: 100 });
    expect(changed.shapes[1]?.style).toMatchObject({ strokeStyle: "#e03131", lineWidth: 8 });
    expect(isWhite(canvas, 100, 150)).toBe(true);
    expect(isDark(canvas, 200, 150)).toBe(true);

    const removed = await call<State>("path2draw_edit_shapes", { remove: ["bar"] });
    await frames();
    expect(removed.shapes.map((shape) => shape.id)).toEqual(["box"]);
    expect(isWhite(canvas, 550, 100)).toBe(true);

    const undone = await call<State & { undone: number }>("path2draw_undo");
    await frames();
    expect(undone.undone).toBe(1);
    expect(undone.shapes.map((shape) => shape.id)).toEqual(["box", "bar"]);
    expect(isWhite(canvas, 550, 100)).toBe(false);

    const exported = await call<{ svg: string }>("path2draw_export", { format: "svg" });
    expect(exported.svg.match(/<path /g)).toHaveLength(2);

    const wrong = await call<{ error: string; issues: { path: string }[] }>(
      "path2draw_edit_shapes",
      { add: [{ path: "M0 0 L 10 x" }] },
    );
    expect(wrong.issues[0]?.path).toBe("add[0].path");
    expect((await call<State>("path2draw_read_drawing")).shapes).toHaveLength(2);
  });

  it("adds a text with the box of its words, measured with the fonts of the device", async () => {
    openPage(html);
    await import("./main.ts?text-visit");
    await frames();

    const out = await call<Edited>("path2draw_edit_shapes", {
      add: [{ id: "label", text: { value: "a < b", x: 100, y: 100, size: 40 } }],
    });
    expect(out.added).toEqual(["label"]);
    const bounds = out.shapes[0]?.bounds;
    expect(bounds).toMatchObject({ x: 100, y: 100, height: 48 });
    expect(bounds?.width).toBeGreaterThan(40);

    const exported = await call<{ svg: string }>("path2draw_export", { format: "svg" });
    expect(exported.svg).toContain("a &#60; b");
  });

  it("calls the same tools from the buttons, and follows the person's pen", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    await frames();

    expect(button("move").disabled).toBe(true);
    expect(button("undo").disabled).toBe(true);

    await drag(canvas, [
      [100, 500],
      [300, 500],
    ]);
    expect(button("undo").disabled).toBe(false);
    expect((await call<State>("path2draw_read_drawing")).shapes).toHaveLength(1);

    button("add").click();
    await eventually(() => expect($<HTMLTextAreaElement>("#result").value).toContain('"added"'));
    await frames();
    const { shapes } = await call<State>("path2draw_read_drawing");
    expect(shapes.map((shape) => shape.groups)).toEqual([
      undefined,
      ["house-1"],
      ["house-1"],
      ["house-1"],
      undefined,
    ]);
    expect(button("move").disabled).toBe(false);

    button("move").click();
    await eventually(async () => {
      const { shapes } = await call<State>("path2draw_read_drawing");
      expect(shapes[1]?.bounds?.x).toBe(340);
    });

    button("remove").click();
    await eventually(async () => {
      expect((await call<State>("path2draw_read_drawing")).shapes).toHaveLength(1);
    });
    expect(button("move").disabled).toBe(true);

    button("undo").click();
    await eventually(async () => {
      expect((await call<State>("path2draw_read_drawing")).shapes).toHaveLength(5);
    });
    expect(button("move").disabled).toBe(false);
    expect(button("redo").disabled).toBe(false);
    expect(isDark(canvas, 200, 500)).toBe(true);
  });
});

import { describe, expect, it, vi } from "vitest";
import { drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the editor works on a real drawing and gives it the tools of path2draw
import { draw, penTool } from "../index.ts";
import { createEditor, type Editor } from "./editor.ts";
// colocation-ignore: the editor switches between the real tools, by what they paint and select
import { allTools, edit, eraser, move, pen, rect, type ToolContext } from "./tools.ts";

const RED = "#e03131";
const BLUE = "#1c7ed6";

function setup(options: Partial<Parameters<typeof createEditor>[1]> = {}) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  later(() => editor.destroy());
  return { canvas, drawing, editor };
}

function drawShape(editor: Editor, color: string): Path2D {
  return editor.drawing.add("M100 100L300 300", { strokeStyle: color, lineWidth: 5 });
}

const lastStyle = (editor: Editor) => {
  const path = editor.drawing.paths.at(-1);
  return path && editor.drawing.get(path)?.style;
};

describe("createEditor", () => {
  it("starts with the first tool, the first color, no fill and the middle width, and gives the drawing its tool", () => {
    const { drawing, editor } = setup();
    expect(editor.tool).toBe("pen");
    expect(editor.color).toBe("#1f2328");
    expect(editor.fill).toBeNull();
    expect(drawing.fill).toBeNull();
    expect(editor.width).toBe(5);
    expect(drawing.tool).not.toBeNull();
    expect(editor.colors.map((c) => c.label)).toEqual(["Black", "Red", "Orange", "Green", "Blue"]);
    expect(editor.widths.map((w) => w.value)).toEqual([2, 5, 12]);
  });

  it("takes the first values and the lists from the options", () => {
    const { editor } = setup({
      tool: "rect",
      colors: ["#000", { value: "#f00", label: "Signal" }],
      widths: [1, 3],
      color: "#f00",
      width: 3,
      lang: "ja",
    });
    expect([editor.tool, editor.color, editor.width]).toEqual(["rect", "#f00", 3]);
    expect(editor.colors).toEqual([
      { value: "#000", label: "#000" },
      { value: "#f00", label: "Signal" },
    ]);
    expect(editor.labels.pen).toBe("ペン");
  });

  it("refuses no tools, two tools with one id and an unknown tool", () => {
    const { drawing } = setupDrawing(draw);
    expect(() => createEditor(drawing, { tools: [] })).toThrow(/no tool/);
    expect(() => createEditor(drawing, { tools: [pen(), pen()] })).toThrow(/same id/);
    expect(() => createEditor(drawing, { tools: [pen()], tool: "rect" })).toThrow(/rect/);
    const editor = createEditor(drawing, { tools: [pen()] });
    expect(() => editor.setTool("rect")).toThrow(/rect/);
  });

  it("puts the color and the width on the drawing, and makes the tool with a reach of 16 for a finger and 8 otherwise", () => {
    const seen: ToolContext[] = [];
    const spy = pen({
      make: (context) => {
        seen.push(context);
        return penTool();
      },
    });
    const { drawing } = setup({ tools: [spy], color: RED, width: 12 });
    expect([drawing.color, drawing.lineWidth]).toEqual([RED, 12]);
    const context = seen.at(-1)!;
    expect(Object.keys(context)).toEqual(["reach"]);
    expect(context.reach(new PointerEvent("pointerdown", { pointerType: "touch" }))).toBe(16);
    expect(context.reach(new PointerEvent("pointerdown", { pointerType: "mouse" }))).toBe(8);
    expect(context.reach(new PointerEvent("pointerdown", { pointerType: "pen" }))).toBe(8);
  });
});

describe("setColor and setWidth", () => {
  it("with a selected shape, restyle only that shape and keep the current color and width", () => {
    const { drawing, editor } = setup({ tool: "move" });
    const other = drawShape(editor, BLUE);
    const shape = drawShape(editor, BLUE);
    drawing.select(shape);
    const tool = drawing.tool;

    editor.setColor(RED);
    editor.setWidth(12);

    expect(drawing.get(shape)?.style).toMatchObject({ strokeStyle: RED, lineWidth: 12 });
    expect(drawing.get(other)?.style).toMatchObject({ strokeStyle: BLUE, lineWidth: 5 });
    expect([editor.color, editor.width, editor.tool]).toEqual(["#1f2328", 5, "move"]);
    expect(drawing.tool).toBe(tool);
    expect(drawing.selected).toBe(shape);
  });

  it("restyle the selected shape again with the color that is already current", () => {
    const { drawing, editor } = setup({ tool: "move", color: RED });
    const shape = drawShape(editor, BLUE);
    drawing.select(shape);

    editor.setColor(RED);

    expect(drawing.get(shape)?.style.strokeStyle).toBe(RED);
    drawing.update(shape, { style: { strokeStyle: BLUE } });
    editor.setColor(RED);
    expect(drawing.get(shape)?.style.strokeStyle).toBe(RED);
  });

  it("with no selected shape, change the color and the width of the drawing and keep the tool, so the next line has them", () => {
    const { canvas, drawing, editor } = setup();
    const tool = drawing.tool;

    editor.setColor(RED);
    editor.setWidth(12);

    expect([editor.color, editor.width]).toEqual([RED, 12]);
    expect([drawing.color, drawing.lineWidth]).toEqual([RED, 12]);
    expect(drawing.tool).toBe(tool);
    drag(canvas, [
      [100, 100],
      [200, 150],
      [300, 300],
    ]);
    expect(lastStyle(editor)).toMatchObject({ strokeStyle: RED, lineWidth: 12 });
  });

  it("switch a tool that does not paint to the first tool that paints", () => {
    const { editor } = setup({ tools: [eraser(), rect(), pen()], tool: "eraser" });
    editor.setColor(RED);
    expect(editor.tool).toBe("rect");
    editor.setTool("eraser");
    editor.setWidth(2);
    expect(editor.tool).toBe("rect");
  });

  it("take a color that is not in the list", () => {
    const { canvas, editor } = setup();
    editor.setColor("#7048e8");
    expect(editor.color).toBe("#7048e8");
    drag(canvas, [
      [100, 100],
      [300, 300],
    ]);
    expect(lastStyle(editor)?.strokeStyle).toBe("#7048e8");
  });
});

describe("setFill", () => {
  it("takes an initial fill option and updates drawing.fill when unselected", () => {
    const { canvas, drawing, editor } = setup({ tool: "rect", fill: BLUE });
    expect(editor.fill).toBe(BLUE);
    expect(drawing.fill).toBe(BLUE);

    drag(canvas, [
      [100, 100],
      [200, 200],
    ]);
    expect(lastStyle(editor)?.fillStyle).toBe(BLUE);

    editor.setFill(null);
    expect(editor.fill).toBeNull();
    expect(drawing.fill).toBeNull();
    drag(canvas, [
      [220, 100],
      [320, 200],
    ]);
    expect(lastStyle(editor)?.fillStyle).toBeUndefined();
  });

  it("with a selected shape, updates fillStyle in one undo step without changing editor.fill", () => {
    const { drawing, editor } = setup({ tool: "move" });
    const shape = drawShape(editor, BLUE);
    drawing.select(shape);

    editor.setFill(RED);
    expect(drawing.get(shape)?.style.fillStyle).toBe(RED);
    expect(editor.fill).toBeNull();
    expect(editor.tool).toBe("move");

    editor.setFill(null);
    expect(drawing.get(shape)?.style.fillStyle).toBeUndefined();
    drawing.undo();
    expect(drawing.get(shape)?.style.fillStyle).toBe(RED);
    drawing.undo();
    expect(drawing.get(shape)?.style.fillStyle).toBeUndefined();
  });

  it("switches a non-painting tool to the first shape tool, or the first painting tool when none", () => {
    const { editor: withShapes } = setup({ tools: [eraser(), pen(), rect()], tool: "eraser" });
    withShapes.setFill(RED);
    expect(withShapes.tool).toBe("rect");

    const { editor: noShapes } = setup({ tools: [eraser(), pen()], tool: "eraser" });
    noShapes.setFill(RED);
    expect(noShapes.tool).toBe("pen");

    const { editor: alreadyPainting } = setup({ tools: [pen(), rect()], tool: "pen" });
    alreadyPainting.setFill(RED);
    expect(alreadyPainting.tool).toBe("pen");
  });
});

describe("setTool", () => {
  it("clears the selection when the new tool does not select, and keeps it when it does", () => {
    const { drawing, editor } = setup({ tools: [pen(), move(), edit()], tool: "move" });
    const shape = drawShape(editor, BLUE);
    drawing.select(shape);

    editor.setTool("edit");
    expect(drawing.selected).toBe(shape);

    editor.setTool("pen");
    expect(drawing.selected).toBeNull();
    expect(editor.tool).toBe("pen");
  });

  it("gives the drawing the new tool", () => {
    const { drawing, editor } = setup();
    const before = drawing.tool;
    editor.setTool("eraser");
    expect(drawing.tool).not.toBe(before);
    expect(drawing.tool).not.toBeNull();
  });
});

describe("watch", () => {
  it("calls now, and after a change of the editor and a change or a selection in the drawing", () => {
    const { drawing, editor } = setup({ tool: "move" });
    const listener = vi.fn();
    const stop = editor.watch(listener);
    expect(listener).toHaveBeenCalledTimes(1);

    editor.setTool("edit");
    expect(listener).toHaveBeenCalledTimes(2);
    const shape = drawShape(editor, BLUE);
    const afterAdd = listener.mock.calls.length;
    expect(afterAdd).toBeGreaterThan(2);
    drawing.select(shape);
    expect(listener.mock.calls.length).toBeGreaterThan(afterAdd);

    stop();
    const count = listener.mock.calls.length;
    editor.setTool("pen");
    drawShape(editor, RED);
    expect(listener).toHaveBeenCalledTimes(count);
  });

  it("stops every listener on destroy, and leaves the drawing as it is", () => {
    const { drawing, editor } = setup();
    const listener = vi.fn();
    editor.watch(listener);
    const tool = drawing.tool;
    editor.destroy();
    drawShape(editor, RED);
    editor.setTool("eraser");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(drawing.tool).toBe(tool);
    expect(drawing.paths).toHaveLength(1);
  });
});

describe("disabled", () => {
  it("takes the tool from the drawing, ignores setTool, setColor and setWidth, and gives a tool back", () => {
    const { canvas, drawing, editor } = setup({ tool: "move" });
    const shape = drawShape(editor, BLUE);
    drawing.select(shape);
    const changes = vi.fn();
    editor.addEventListener("change", changes);

    editor.disabled = true;
    expect(drawing.tool).toBeNull();
    expect(changes).toHaveBeenCalledTimes(1);
    editor.setColor(RED);
    editor.setFill(RED);
    editor.setTool("pen");
    editor.setWidth(12);
    expect([editor.tool, editor.color, editor.fill, editor.width]).toEqual([
      "move",
      "#1f2328",
      null,
      5,
    ]);
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
    drag(canvas, [
      [500, 100],
      [600, 200],
    ]);
    expect(drawing.paths).toHaveLength(1);

    editor.disabled = false;
    expect(drawing.tool).not.toBeNull();
    expect(changes).toHaveBeenCalledTimes(2);
  });
});

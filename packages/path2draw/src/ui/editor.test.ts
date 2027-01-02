import { describe, expect, it } from "vitest";
import type { Drawing, DrawingChange } from "../index.ts";
// colocation-ignore: the editor watches a drawing through its internals, which a fake drawing has to have
import { internals } from "../pointer/internals.ts";
import { createEditor, stepHistory } from "./editor.ts";
import { allTools } from "./tools.ts";

function fakeDrawing(): Drawing {
  return {
    tool: null,
    color: "#000",
    fill: null,
    lineWidth: 2,
    selection: { ids: [], shapes: [], bounds: null },
    select: () => true,
    onChange: () => () => {},
  } as unknown as Drawing;
}

describe("editor.watch and frozen shapes", () => {
  it("calls the listener when the freeze listener fires, and not after it was stopped", () => {
    const drawing = fakeDrawing();
    const freezeListeners = new Set<() => void>();
    internals.set(drawing, {
      writeShapes: () => true,
      onWrite: () => () => {},
      freezeShapes: () => {},
      frozenShapes: () => new Set(),
      onFreeze(listener) {
        freezeListeners.add(listener);
        return () => freezeListeners.delete(listener);
      },
      canvas: {} as HTMLCanvasElement,
      onPaint: () => () => {},
      align: () => [],
      patchesOf: () => ({ ids: [], patches: [] }),
      env: undefined,
    });
    const editor = createEditor(drawing, { tools: allTools() });
    const ofTheEditor = freezeListeners.size;
    let calls = 0;
    const stop = editor.watch(() => {
      calls++;
    });
    expect(calls).toBe(1);
    for (const listener of freezeListeners) listener();
    expect(calls).toBe(2);
    stop();
    expect(freezeListeners.size).toBe(ofTheEditor);
    for (const listener of freezeListeners) listener();
    expect(calls).toBe(2);
    editor.destroy();
    expect(freezeListeners.size).toBe(0);
  });
});

describe("editor.setFill", () => {
  it.each(["pen", "line"])("keeps the %s tool, and sets the fill of the next line", (tool) => {
    const editor = createEditor(fakeDrawing(), { tools: allTools(), tool });
    editor.setFill("#f08c00");
    expect(editor.tool).toBe(tool);
    expect(editor.fill).toBe("#f08c00");
    editor.setFill(null);
    expect(editor.tool).toBe(tool);
    expect(editor.fill).toBeNull();
  });

  it("switches from a tool that does not paint to the first shape tool", () => {
    const editor = createEditor(fakeDrawing(), { tools: allTools(), tool: "move" });
    editor.setFill("#f08c00");
    expect(editor.tool).toBe("rect");
  });
});

describe("stepHistory", () => {
  function steppingDrawing(after: { canUndo: boolean; canRedo: boolean }, tells: boolean) {
    const listeners = new Set<(change: DrawingChange) => void>();
    const drawing = {
      ...fakeDrawing(),
      canUndo: true,
      canRedo: false,
      onChange(listener: (change: DrawingChange) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      undo() {
        Object.assign(drawing, after);
        if (tells)
          for (const listener of listeners)
            listener({ shapes: { a: null }, selection: false, view: false });
      },
    };
    return drawing as unknown as Drawing;
  }
  const moved = { canUndo: false, canRedo: true };

  it("tells the watchers once for a step that changes shapes", () => {
    const editor = createEditor(steppingDrawing(moved, true), { tools: allTools() });
    let calls = 0;
    editor.watch(() => calls++);
    stepHistory(editor, "undo");
    expect(calls).toBe(2);
  });

  it("tells the watchers of a step that changes no shape but moves canUndo and canRedo", () => {
    const editor = createEditor(steppingDrawing(moved, false), { tools: allTools() });
    let calls = 0;
    editor.watch(() => calls++);
    stepHistory(editor, "undo");
    expect(calls).toBe(2);
  });

  it("does not tell them when nothing moved", () => {
    const editor = createEditor(steppingDrawing({ canUndo: true, canRedo: false }, false), {
      tools: allTools(),
    });
    let calls = 0;
    editor.watch(() => calls++);
    stepHistory(editor, "undo");
    expect(calls).toBe(1);
  });

  it("does not tell them after they were stopped", () => {
    const editor = createEditor(steppingDrawing(moved, false), { tools: allTools() });
    let calls = 0;
    editor.watch(() => calls++);
    editor.destroy();
    stepHistory(editor, "undo");
    expect(calls).toBe(1);
  });
});

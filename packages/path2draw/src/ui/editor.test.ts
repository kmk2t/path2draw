import { describe, expect, it } from "vitest";
import type { Drawing } from "../index.ts";
// colocation-ignore: the editor watches a drawing through its internals, which a fake drawing has to have
import { internals } from "../pointer/internals.ts";
import { createEditor } from "./editor.ts";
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
    });
    const editor = createEditor(drawing, { tools: allTools() });
    let calls = 0;
    const stop = editor.watch(() => {
      calls++;
    });
    expect(calls).toBe(1);
    for (const listener of freezeListeners) listener();
    expect(calls).toBe(2);
    stop();
    expect(freezeListeners.size).toBe(0);
    for (const listener of freezeListeners) listener();
    expect(calls).toBe(2);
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

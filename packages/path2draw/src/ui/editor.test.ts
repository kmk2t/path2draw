import { describe, expect, it } from "vitest";
import type { Drawing } from "../index.ts";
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

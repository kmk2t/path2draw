import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
// colocation-ignore: the tools act on a real drawing of draw
import { type Drawing, draw } from "../index.ts";
import { runTool, TOOLS } from "./tools.ts";

const call = (drawing: Drawing, name: string, input?: unknown) => {
  const tool = TOOLS.find((each) => each.name === `path2draw_${name}`);
  if (!tool) throw new Error(`no tool ${name}`);
  return runTool(tool, drawing, input) as {
    added: string[];
    shapes: { id: string; bounds: unknown }[];
    svg?: string;
    error?: string;
    issues?: { path: string; message: string }[];
  };
};

const add = (drawing: Drawing, item: unknown) => call(drawing, "edit_shapes", { add: [item] });

let drawing: Drawing;
beforeEach(() => {
  const canvas = fakeCanvas(400, 300);
  const context = {
    font: "",
    measureText(line: string) {
      return { width: line.length * Number.parseFloat(this.font) * 0.5 };
    },
  };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  drawing = draw(canvas, { width: 400, height: 300 });
});
afterEach(() => {
  drawing.destroy();
  vi.unstubAllGlobals();
});

describe("path2draw_edit_shapes: add a text", () => {
  it("adds the same kind of shape as the text tool, with its box where the text says", () => {
    const out = add(drawing, {
      id: "t",
      text: { value: "Hello\nyou", x: 40, y: 50, size: 30, family: "serif" },
      style: { fillStyle: "#c00" },
    });
    expect(out.error).toBeUndefined();
    expect(out.added).toEqual(["t"]);
    expect(drawing.shapes[0]).toMatchObject({
      d: "M0 0H75V72H0Z",
      text: { value: "Hello\nyou", size: 30, family: "serif" },
      style: { fillStyle: "#c00" },
      transform: [1, 0, 0, 1, 40, 50],
    });
    expect(Object.keys(drawing.shapes[0]?.style ?? {})).toEqual(["fillStyle"]);
    expect(out.shapes[0]?.bounds).toEqual({ x: 40, y: 50, width: 75, height: 72 });
  });

  it("takes size 20, sans-serif and the color of the pen when they are left out", () => {
    drawing.color = "#087f5b";
    add(drawing, { id: "t", text: { value: "a", x: 0, y: 0 } });
    expect(drawing.shapes[0]).toMatchObject({
      text: { value: "a", size: 20, family: "sans-serif" },
      style: { fillStyle: "#087f5b" },
    });
    expect(drawing.shapes[0]?.style).not.toHaveProperty("strokeStyle");
  });

  it("can then be selected, moved and undone", () => {
    add(drawing, { id: "t", text: { value: "ab", x: 10, y: 10 } });
    drawing.select(["t"]);
    expect(drawing.selection.ids).toEqual(["t"]);
    const moved = call(drawing, "edit_shapes", {
      change: [{ id: "t", moveBy: { dx: 5, dy: 7 } }],
    });
    expect(moved.shapes[0]?.bounds).toEqual({ x: 15, y: 17, width: 20, height: 24 });
    call(drawing, "undo");
    expect(drawing.shapes[0]?.transform).toEqual([1, 0, 0, 1, 10, 10]);
    call(drawing, "undo");
    expect(drawing.shapes).toEqual([]);
    call(drawing, "redo");
    expect(drawing.shapes.map((shape) => shape.id)).toEqual(["t"]);
  });

  it.each([
    ["add[0].text", "not an object"],
    ["add[0].text.value", { x: 0, y: 0 }],
    ["add[0].text.value", { value: "", x: 0, y: 0 }],
    ["add[0].text.value", { value: "  \n ", x: 0, y: 0 }],
    ["add[0].text.value", { value: "a".repeat(1001), x: 0, y: 0 }],
    ["add[0].text.x", { value: "a", x: "1", y: 0 }],
    ["add[0].text.y", { value: "a", x: 0, y: Number.NaN }],
    ["add[0].text.x", { value: "a", x: 1_000_001, y: 0 }],
    ["add[0].text.y", { value: "a", x: 0, y: -1_000_001 }],
    ["add[0].text.size", { value: "a", x: 0, y: 0, size: 0 }],
    ["add[0].text.size", { value: "a", x: 0, y: 0, size: 10_001 }],
    ["add[0].text.family", { value: "a", x: 0, y: 0, family: "Arial" }],
    ["add[0].text.color", { value: "a", x: 0, y: 0, color: "red" }],
  ])("writes nothing and names %s for %j", (path, text) => {
    add(drawing, { id: "r", rect: { x: 0, y: 0, width: 1, height: 1 } });
    const before = drawing.toJSON();
    const out = add(drawing, { text });
    expect(out.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(drawing.toJSON()).toEqual(before);
  });

  it("takes a text and numbers at the limits", () => {
    const out = add(drawing, {
      text: { value: "𠮷".repeat(1000), x: -1_000_000, y: 1_000_000, size: 10_000 },
    });
    expect(out.error).toBeUndefined();
  });

  it("refuses the paint of a line, and a second form", () => {
    const line = add(drawing, {
      text: { value: "a", x: 0, y: 0 },
      style: { strokeStyle: "red" },
    });
    expect(line.issues?.map((issue) => issue.path)).toEqual(["add[0].style.strokeStyle"]);
    const two = add(drawing, {
      text: { value: "a", x: 0, y: 0 },
      rect: { x: 0, y: 0, width: 1, height: 1 },
    });
    expect(two.issues?.map((issue) => issue.path)).toEqual(["add[0]"]);
    expect(drawing.shapes).toEqual([]);
  });

  it("writes the words into the SVG as text, not as markup", () => {
    add(drawing, {
      text: { value: `</tspan><script>"&'`, x: 0, y: 0 },
      style: { fillStyle: `"><script>` },
    });
    const svg = call(drawing, "export", { format: "svg" }).svg ?? "";
    expect(svg).toContain("&#60;/tspan&#62;&#60;script&#62;&#34;&#38;&#39;");
    expect(svg).not.toContain("<script");
  });
});

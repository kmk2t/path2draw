import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasForSquares, mouseOn } from "../../testing/squares.ts";
// colocation-ignore: the tools act on a real drawing of draw, pressed with moveTool
import { type Drawing, draw, moveTool } from "../index.ts";
import { runTool, TOOLS } from "./tools.ts";

interface Out {
  shapes: { id: string; groups?: string[] }[];
  removed: string[];
  undoSteps: number;
  error?: string;
  issues?: { path: string; message: string }[];
}

const call = (drawing: Drawing, name: string, input?: unknown) => {
  const tool = TOOLS.find((each) => each.name === `path2draw_${name}`);
  if (!tool) throw new Error(`no tool ${name}`);
  return runTool(tool, drawing, input) as Out;
};

const PARTS = ["head", "body", "arm", "leg", "tail"];
const square = (id: string, more: object = {}) => ({
  id,
  rect: { x: 0, y: 0, width: 30, height: 30 },
  style: { fillStyle: "#123" },
  ...more,
});
const CAT = { add: PARTS.map((id) => square(id, { groups: ["cat"] })) };

let drawing: Drawing;
let canvas: HTMLCanvasElement;
beforeEach(() => {
  canvas = canvasForSquares();
  drawing = draw(canvas, { width: 800, height: 600, tool: moveTool() });
});
afterEach(() => {
  drawing.destroy();
  vi.unstubAllGlobals();
});

const edit = (input: unknown) => call(drawing, "edit_shapes", input);
const groupsNow = () =>
  Object.fromEntries(call(drawing, "read_drawing").shapes.map((s) => [s.id, s.groups]));

describe("path2draw_edit_shapes: groups", () => {
  it("adds the shapes of a picture to one group in one call, which the read tool gives", () => {
    const out = edit(CAT);
    expect(out.error).toBeUndefined();
    expect(out.undoSteps).toBe(1);
    expect(groupsNow()).toEqual(Object.fromEntries(PARTS.map((id) => [id, ["cat"]])));
  });

  it("makes a group that one press of moveTool selects whole", () => {
    edit(CAT);
    edit({ change: PARTS.map((id, i) => ({ id, moveBy: { dx: i * 40, dy: 0 } })) });
    mouseOn(canvas).press(95, 15);
    expect(drawing.selection.ids).toEqual(PARTS);
  });

  it("puts a shape of the drawing in groups, and takes it out with []", () => {
    edit({ add: [square("a")] });
    edit({ change: [{ id: "a", groups: ["cat", "face"] }] });
    expect(groupsNow().a).toEqual(["cat", "face"]);
    const out = edit({ change: [{ id: "a", groups: [] }] });
    expect(out.undoSteps).toBe(1);
    expect(groupsNow().a).toBeUndefined();
  });

  it("takes the whole call back with one undo", () => {
    edit(CAT);
    call(drawing, "undo");
    expect(drawing.shapes).toHaveLength(0);
  });

  it.each([
    ["not an array", "cat"],
    ["an id that is not a string", ["cat", 1]],
    ["an id that is not of an id", ["a b"]],
    ["an id there twice", ["cat", "cat"]],
    ["more than 32 ids", Array.from({ length: 33 }, (_, i) => `g${i}`)],
  ])("writes nothing for %s, and names the item", (_, groups) => {
    edit({ add: [square("a", { groups: ["cat"] })] });
    const before = JSON.stringify(drawing.toJSON());
    for (const [input, path] of [
      [{ add: [square("b"), square("c", { groups })] }, "add[1].groups"],
      [{ change: [{ id: "a", groups }] }, "change[0].groups"],
    ] as const) {
      expect(edit(input).issues?.[0]?.path).toBe(path);
      expect(JSON.stringify(drawing.toJSON())).toBe(before);
    }
  });

  it("does not add a shape with the id of a group, of the drawing or of the call", () => {
    edit({ add: [square("a", { groups: ["cat"] })] });
    const before = JSON.stringify(drawing.toJSON());
    for (const [add, path] of [
      [[square("cat")], "add[0].id"],
      [[square("b", { groups: ["dog"] }), square("dog")], "add[1].id"],
    ] as const) {
      expect(edit({ add }).issues?.map((issue) => issue.path)).toEqual([path]);
      expect(JSON.stringify(drawing.toJSON())).toBe(before);
    }
  });

  it("keeps the motion of the group when a shape of it changes", () => {
    edit(CAT);
    const motion = { type: "rotate", turns: 1, duration: 2 } as const;
    drawing.update([{ id: "cat", motion }]);
    edit({ change: [{ id: "arm", style: { fillStyle: "#f00" }, moveBy: { dx: 5, dy: 0 } }] });
    edit({ change: [{ id: "leg", rect: { x: 0, y: 0, width: 9, height: 9 } }] });
    for (const shape of drawing.shapes) expect(shape.groupMotions).toEqual({ cat: motion });
  });

  it("does not take the id of a group in change and remove", () => {
    edit(CAT);
    expect(edit({ change: [{ id: "cat", hidden: true }] }).issues?.[0]?.path).toBe("change[0].id");
    expect(edit({ remove: ["cat"] }).issues?.[0]?.path).toBe("remove[0]");
  });

  it("takes a locked shape along when the rest of its group is removed, and says so", () => {
    edit({ add: [square("a", { groups: ["cat"] }), square("b", { groups: ["cat"] })] });
    edit({ change: [{ id: "b", locked: true }] });
    expect(edit({ remove: ["a"] }).removed).toEqual(["a", "b"]);
  });

  it("says in the input what groups are for", () => {
    const tool = TOOLS.find((each) => each.name === "path2draw_edit_shapes");
    const { properties } = (tool as (typeof TOOLS)[number]).inputSchema as {
      properties: Record<"add" | "change", { items: { properties: Record<string, unknown> } }>;
    };
    for (const list of [properties.add, properties.change]) {
      expect(list.items.properties.groups).toMatchObject({
        type: "array",
        description: expect.stringContaining("move"),
      });
    }
  });
});

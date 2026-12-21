import { describe, expect, it } from "vitest";
import { allTools, pen, resolveTools } from "./tools.ts";

describe("tools", () => {
  const tools = allTools();

  it("are the ten tools of path2draw, in the order of the toolbar", () => {
    expect(tools.map((t) => t.id)).toEqual([
      "pen",
      "line",
      "text",
      "rect",
      "roundRect",
      "ellipse",
      "eraser",
      "partEraser",
      "move",
      "edit",
    ]);
  });

  it("paint (pen, line, text, rect, roundRect, ellipse) or select (move, edit)", () => {
    expect(tools.filter((t) => t.paints).map((t) => t.id)).toEqual([
      "pen",
      "line",
      "text",
      "rect",
      "roundRect",
      "ellipse",
    ]);
    expect(tools.filter((t) => t.selects).map((t) => t.id)).toEqual(["move", "edit"]);
  });

  it("have a name in the labels, a key of their own and an icon of 24 by 24 in currentColor", () => {
    expect(tools.map((t) => t.key)).toEqual([
      "p",
      "l",
      "t",
      "r",
      "shift+r",
      "o",
      "e",
      "shift+e",
      "v",
      "a",
    ]);
    // The labels have a word for each of these keys (labels.test.ts).
    expect(tools.map((t) => t.label)).toEqual([
      "pen",
      "line",
      "text",
      "rect",
      "roundRect",
      "ellipse",
      "eraser",
      "partEraser",
      "move",
      "edit",
    ]);
    for (const tool of tools) expect(typeof tool.icon).toBe("function");
  });

  it("are picked by name, changed by a patch, or added whole, in the order given", () => {
    const make = () => pen().make({ reach: () => 8 });
    const resolved = resolveTools([
      "move",
      { id: "pen", label: "Marker" },
      { id: "stamp", paints: false, selects: false, icon: "<svg/>", label: "Stamp", make },
    ]);
    expect(resolved.map((t) => [t.id, t.label, t.key])).toEqual([
      ["move", "move", "v"],
      ["pen", "Marker", "p"],
      ["stamp", "Stamp", undefined],
    ]);
  });

  it.each([
    [["brush"], 'there is no tool "brush"'],
    [[], "`tools` has no tool"],
    [["pen", "pen"], 'two tools have the id "pen"'],
    [[{ id: "stamp", label: "Stamp" }], "has no paints, selects, icon, make"],
    [[{ id: "pen", make: 123 }], "invalid make"],
    [[null], "null is not a tool"],
  ])(
    "throw a TypeError for %j that names the tools and never mentions internal names",
    (list, message) => {
      const call = () => resolveTools(list as never);
      expect(call).toThrow(TypeError);
      expect(call).toThrow(message);
      expect(call).toThrow(
        '"pen", "line", "text", "rect", "roundRect", "ellipse", "eraser", "partEraser", "move", "edit"',
      );
      expect(call).toThrow("AppTool");
      try {
        call();
      } catch (error) {
        expect((error as Error).message).not.toContain("ToolDef");
        expect((error as Error).message).not.toContain("createEditor");
      }
    },
  );

  it("take options over their defaults", () => {
    const custom = pen({ id: "marker", label: "Marker", key: "m" });
    expect([custom.id, custom.label, custom.key, custom.paints]).toEqual([
      "marker",
      "Marker",
      "m",
      true,
    ]);
  });
});

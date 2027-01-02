import { describe, expect, it } from "vitest";
import {
  allTools,
  canEditPoints,
  DEFAULT_TOOL_NAMES,
  findTool,
  pen,
  resolveTools,
} from "./tools.ts";

describe("tools", () => {
  const tools = allTools();

  it("are the tools of path2draw, in the order of the toolbar", () => {
    expect(tools.map((t) => t.id)).toEqual([
      "select",
      "move",
      "edit",
      "pen",
      "eraser",
      "partEraser",
      "line",
      "rect",
      "roundRect",
      "ellipse",
      "text",
    ]);
  });

  it("paint (pen, line, rect, roundRect, ellipse, text) or select (select, move, edit)", () => {
    expect(tools.filter((t) => t.paints).map((t) => t.id)).toEqual([
      "pen",
      "line",
      "rect",
      "roundRect",
      "ellipse",
      "text",
    ]);
    expect(tools.filter((t) => t.selects).map((t) => t.id)).toEqual(["select", "move", "edit"]);
  });

  it("have a name in the labels, a key and an icon of 24 by 24 in currentColor", () => {
    expect(tools.map((t) => t.key)).toEqual([
      "v",
      "v",
      "a",
      "p",
      "e",
      "shift+e",
      "l",
      "r",
      "shift+r",
      "o",
      "t",
    ]);
    // The labels have a word for each of these keys (labels.test.ts).
    expect(tools.map((t) => t.label)).toEqual([
      "select",
      "move",
      "edit",
      "pen",
      "eraser",
      "partEraser",
      "line",
      "rect",
      "roundRect",
      "ellipse",
      "text",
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
        '"select", "move", "edit", "pen", "eraser", "partEraser", "line", "rect", "roundRect", "ellipse", "text"',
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

  it("are all in an app that names none, but for the two halves of the select tool", () => {
    expect(DEFAULT_TOOL_NAMES).toEqual(
      tools.map((t) => t.id).filter((id) => id !== "move" && id !== "edit"),
    );
  });

  it.each([
    [["select"], ["select", "select", "select"]],
    [
      ["select", "move"],
      ["select", "move", "select"],
    ],
    [
      ["select", "move", "edit"],
      ["select", "move", "edit"],
    ],
    [
      ["move", "edit"],
      [undefined, "move", "edit"],
    ],
    [["pen"], [undefined, undefined, undefined]],
  ])("of %j, the names select, move and edit find %j", (names, found) => {
    const list = resolveTools(names as never);
    expect(["select", "move", "edit"].map((id) => findTool(list, id)?.id)).toEqual(found);
  });

  it("can edit points with edit, and with select unless its make is replaced", () => {
    const { make } = pen();
    const lists = [
      ["edit"],
      ["select"],
      [{ id: "select", make }],
      [{ id: "select", make }, "edit"],
    ];
    expect([...lists, ["move"]].map((list) => canEditPoints(resolveTools(list as never)))).toEqual([
      true,
      true,
      false,
      true,
      false,
    ]);
  });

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

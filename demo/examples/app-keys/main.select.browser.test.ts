import { penTool } from "path2draw";
import { createRoom } from "path2draw/room";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { press as key } from "../../testing/app-layers-mount.ts";
import {
  CURVE,
  FILLED,
  INK,
  MIDDLE_OF_CURVE,
  RECT,
  selectApp,
  type XY,
} from "../../testing/select-app.ts";

const IMAGE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const curve = { id: "a", d: CURVE, style: INK };
const second = { id: "b", d: "M500 300l60 40l40 -60", style: INK };
const text = {
  id: "t",
  d: "M0 0H70V48H0Z",
  text: { value: "cat", size: 40, family: "sans-serif" },
  style: { fillStyle: "#111" },
  transform: [1, 0, 0, 1, 300, 300],
} as const;
const picture = {
  id: "p",
  d: "M0 0H100V100H0Z",
  image: { src: IMAGE, width: 100, height: 100 },
  transform: [1, 0, 0, 1, 300, 300],
} as const;
const ON_PICTURE: XY = [350, 350];

const open = (options?: DrawingAppOptions) => {
  const t = selectApp([curve, second], options);
  t.drawing.select(["a"]);
  return t;
};

describe("the keys of the select tool", () => {
  it.each(["Enter", "a"])(
    "%s shows the points, and Escape goes back one step at a time",
    (name) => {
      const t = open();
      expect(key(t.root, name).defaultPrevented).toBe(true);
      expect(t.stage()).toBe("points");
      key(t.root, "Escape");
      expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
      key(t.root, "Escape");
      expect([t.selected(), t.stage()]).toEqual([[], "none"]);
    },
  );

  it("A shows the points from another tool that keeps the selection", () => {
    const t = open({ tools: ["move", "select"], tool: "move" });
    key(t.root, "a");
    expect(t.app.tool).toBe("select");
    expect(t.stage()).toBe("points");
  });

  it.each(["Escape", "Enter", "a"])("%s does nothing in the middle of a drag", (name) => {
    const t = open();
    t.down(MIDDLE_OF_CURVE);
    t.fire("pointermove", [260, 100]);
    key(t.root, name);
    t.fire("pointermove", [280, 100]);
    t.fire("pointerup", [280, 100]);
    expect(t.movedBy("a")).toEqual([60, 0]);
    expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
  });

  it("Escape in the middle of a drag of a point keeps the points and the drag", () => {
    const t = open();
    t.pressTwice(MIDDLE_OF_CURVE);
    t.down(MIDDLE_OF_CURVE);
    t.fire("pointermove", [220, 140]);
    key(t.root, "Escape");
    t.fire("pointerup", [220, 160]);
    expect(t.shape("a").d).not.toBe(CURVE);
    expect(t.stage()).toBe("points");
  });

  it("V, and Ctrl or Cmd+A with every shape, go back to whole shapes", () => {
    const t = open();
    key(t.root, "Enter");
    key(t.root, "v");
    expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
    key(t.root, "Enter");
    key(t.root, "a", { ctrlKey: true });
    expect([t.selected(), t.stage()]).toEqual([["a", "b"], "whole"]);
    t.drawing.select([]);
    key(t.root, "a", { metaKey: true });
    expect(t.selected()).toEqual(["a", "b"]);
  });

  it.each(["Enter", "a"])("%s opens the field of a text, and does nothing on an image", (name) => {
    const t = selectApp([text, picture]);
    t.drawing.select(["p"]);
    key(t.root, name);
    t.pressTwice(ON_PICTURE);
    expect(t.marks()).toMatchObject({ dots: 0, corners: 4 });
    expect(t.field()).toBeNull();
    t.drawing.select(["t"]);
    key(t.root, name);
    expect(t.field()?.value).toBe("cat");
  });
});

describe("the names of the tools the select tool stands in for", () => {
  it("has select, and not move and edit, in an app that names no tools", () => {
    const t = selectApp([]);
    const ids = [...t.root.querySelectorAll<HTMLInputElement>(".p2d-toolbar input")];
    expect(ids.map((input) => input.value)).toEqual([
      "pen",
      "line",
      "text",
      "rect",
      "roundRect",
      "ellipse",
      "eraser",
      "partEraser",
      "select",
    ]);
  });

  it.each(["move", "edit"] as const)("starts with select for the option tool: %s", (tool) => {
    const t = selectApp([curve], { tool });
    expect(t.app.tool).toBe("select");
    expect(t.stage()).toBe("none");
  });

  it.each(["move", "select"] as const)(
    "goes back to the whole shape with app.tool = %s",
    (tool) => {
      const t = open({ tool: "pen" });
      t.app.tool = "move";
      expect(t.app.tool).toBe("select");
      t.drawing.select(["a"]);
      key(t.root, "Enter");
      t.app.tool = tool;
      expect([t.app.tool, t.selected(), t.stage()]).toEqual(["select", ["a"], "whole"]);
    },
  );

  it("shows the points of the one selected shape with app.tool = edit", () => {
    const t = open();
    t.app.tool = "edit";
    expect([t.app.tool, t.stage()]).toEqual(["select", "points"]);
    t.app.tool = "edit";
    expect(t.stage()).toBe("points");
    t.drawing.select(["b"]);
    expect(t.stage()).toBe("whole");
    t.drawing.select(["a", "b"]);
    t.app.tool = "edit";
    expect(t.stage()).toBe("whole");
  });

  it("shows no points when the shape is selected after app.tool = edit", () => {
    const t = selectApp([curve], { tool: "pen" });
    t.app.tool = "edit";
    t.drawing.select(["a"]);
    expect([t.app.tool, t.stage()]).toEqual(["select", "whole"]);
  });

  it("opens no text field with app.tool = edit", () => {
    const t = selectApp([text]);
    t.drawing.select(["t"]);
    t.app.tool = "edit";
    expect(t.app.tool).toBe("select");
    expect(t.field()).toBeNull();
  });

  it("keeps move and edit apart where tools names them, with the key A for edit", () => {
    const t = open({ tools: ["pen", "select", "move", "edit"] });
    t.app.tool = "move";
    expect(t.app.tool).toBe("move");
    t.app.tool = "edit";
    expect(t.app.tool).toBe("edit");
    t.app.tool = "select";
    t.editButton()?.click();
    expect(t.app.tool).toBe("edit");
    t.app.tool = "select";
    key(t.root, "a");
    expect(t.app.tool).toBe("edit");
    expect(t.stage()).toBe("points");
  });

  it("stands in only for the name that is missing", () => {
    const t = open({ tools: ["select", "move"], tool: "move" });
    expect(t.app.tool).toBe("move");
    t.app.tool = "edit";
    expect([t.app.tool, t.stage()]).toEqual(["select", "points"]);
  });

  it("does not show points, nor the button for them, when make is replaced", () => {
    const t = open({ tools: ["pen", { id: "select", make: () => penTool() }] });
    expect(t.editButton()?.hidden).toBe(true);
    t.app.tool = "edit";
    key(t.root, "Enter");
    t.drag([100, 400], [200, 450]);
    expect(t.app.tool).toBe("select");
    expect(t.drawing.shapes).toHaveLength(3);
    expect(t.marks().dots).toBe(0);
  });
});

describe("the points that the select tool shows", () => {
  const editing = (options?: DrawingAppOptions) => {
    const t = open(options);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    return t;
  };

  it("show and go with the button of the details, which stays in step", () => {
    const t = open();
    t.editButton()?.click();
    expect(t.stage()).toBe("points");
    t.editButton()?.click();
    expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
  });

  it("are those of the new path after drawing.update, and stay after undo", () => {
    const t = editing();
    const { dots } = t.marks();
    t.drawing.update([{ id: "a", d: "M100 100L200 100L300 100L300 200L200 200" }]);
    expect(t.stage()).toBe("points");
    expect(t.marks().dots).toBe(5);
    t.drawing.undo();
    expect(t.stage()).toBe("points");
    expect(t.marks().dots).toBe(dots);
  });

  it("go when the code removes the shape, and do not come back with it", () => {
    const t = editing();
    t.drawing.remove(["a"]);
    expect(t.editButton()?.getAttribute("aria-pressed")).toBe("false");
    t.drawing.undo();
    t.drawing.select(["a"]);
    expect(t.stage()).toBe("whole");
  });

  it("go when someone else in the room removes the shape", () => {
    const t = editing();
    const room = createRoom(t.drawing, { id: "me", send: () => {} });
    room.receive({ type: "edit", shapes: { a: null } });
    expect(t.editButton()?.getAttribute("aria-pressed")).toBe("false");
    expect(t.stage()).toBe("none");
  });

  it("go when another shape is selected in the list", () => {
    const t = editing();
    const top = t.root.querySelector<HTMLElement>(".p2d-layer-row .p2d-layer-name");
    expect(top).not.toBeNull();
    top?.click();
    expect([t.selected(), t.stage()]).toEqual([["b"], "whole"]);
  });

  it("go when Select is pressed again in the toolbar", async () => {
    const t = editing();
    const face = t.root.querySelector<HTMLElement>(
      '.p2d-toolbar [data-tool="select"] .p2d-tool-face',
    );
    await userEvent.click(face as HTMLElement);
    expect([t.app.tool, t.selected(), t.stage()]).toEqual(["select", ["a"], "whole"]);
  });

  it.each(["hidden", "locked"] as const)("go when the shape is %s", (how) => {
    const t = editing();
    t.drawing.update([{ id: "a", [how]: true }]);
    expect([t.selected(), t.stage()]).toEqual([[], "none"]);
  });

  it("go when the app is disabled", () => {
    const t = editing();
    t.app.disabled = true;
    expect(t.editButton()?.getAttribute("aria-pressed")).toBe("false");
    expect(t.marks().dots).toBe(0);
    t.app.disabled = false;
    t.drawing.select(["a"]);
    expect(t.stage()).toBe("whole");
  });

  it("are more for a small rectangle once the view is zoomed in", () => {
    const t = selectApp([{ id: "r", d: "M100 100H124V124H100Z", style: FILLED }]);
    t.pressTwice([112, 112]);
    const { dots } = t.marks();
    expect(dots).toBeGreaterThan(0);
    t.drawing.changeCanvas({ zoom: 6 });
    expect(t.stage()).toBe("points");
    expect(t.marks().dots).toBeGreaterThan(dots);
  });

  it("are the 8 of a rectangle", () => {
    const t = selectApp([{ id: "r", d: RECT, style: FILLED }]);
    t.pressTwice([200, 150]);
    expect(t.marks()).toMatchObject({ dots: 8, corners: 0, framed: true });
  });
});

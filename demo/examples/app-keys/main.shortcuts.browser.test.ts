import { penTool } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { dragOn, LINE, mountApp, press } from "../../testing/app-layers-mount.ts";
import { addShape, idsOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

function setup(options: DrawingAppOptions = {}) {
  const parts = mountApp(options);
  const { root } = parts;
  const field = (tag: string, attributes: Record<string, string> = {}): HTMLElement => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    root.append(element);
    later(() => element.remove());
    return element;
  };
  return { ...parts, field };
}

describe("the keys of the app", () => {
  it("undoes with Ctrl+Z and Meta+Z", () => {
    const { canvas, drawing, root } = setup();
    dragOn(canvas, LINE);
    dragOn(canvas, LINE);

    expect(press(root, "z", { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(drawing.shapes).toHaveLength(1);
    press(root, "z", { metaKey: true });
    expect(drawing.shapes).toHaveLength(0);
  });

  it("redoes with Ctrl+Shift+Z, Meta+Shift+Z, Ctrl+Y and Meta+Y", () => {
    const { canvas, drawing, root } = setup();
    for (let i = 0; i < 4; i++) dragOn(canvas, LINE);
    for (let i = 0; i < 4; i++) drawing.undo();

    press(root, "Z", { ctrlKey: true, shiftKey: true });
    expect(drawing.shapes).toHaveLength(1);
    press(root, "Z", { metaKey: true, shiftKey: true });
    expect(drawing.shapes).toHaveLength(2);
    press(root, "y", { ctrlKey: true });
    expect(drawing.shapes).toHaveLength(3);
    press(root, "y", { metaKey: true });
    expect(drawing.shapes).toHaveLength(4);
  });

  it("does not take Ctrl+Alt+Z, and Z alone is not Undo", () => {
    const { canvas, drawing, root } = setup();
    dragOn(canvas, LINE);
    expect(press(root, "z", { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(press(root, "z").defaultPrevented).toBe(false);
    expect(drawing.shapes).toHaveLength(1);
  });

  it("leaves out the keys of Undo and Redo with undo: false", () => {
    const { canvas, drawing, root } = setup({ undo: false });
    dragOn(canvas, LINE);
    expect(press(root, "z", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(drawing.shapes).toHaveLength(1);
  });

  it("removes the selected shape with Delete and with Backspace, and leaves the key alone if none is selected", () => {
    const { drawing, root } = setup();
    const a = addShape(drawing, "M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    const b = addShape(drawing, "M20 20L90 90", { strokeStyle: "#000", lineWidth: 2 });
    addShape(drawing, "M30 30L80 20", { strokeStyle: "#000", lineWidth: 2 });

    expect(press(root, "Delete").defaultPrevented).toBe(false);
    expect(drawing.shapes).toHaveLength(3);

    drawing.select([a]);
    expect(press(root, "Delete").defaultPrevented).toBe(true);
    expect(drawing.shapes).toHaveLength(2);
    expect(idsOf(drawing)).not.toContain(a);

    drawing.select([b]);
    press(root, "Backspace");
    expect(drawing.shapes).toHaveLength(1);
  });

  it("takes the selection off with Escape", () => {
    const { drawing, root } = setup();
    const shape = addShape(drawing, "M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    drawing.select([shape]);

    expect(press(root, "Escape").defaultPrevented).toBe(true);
    expect(drawing.selection.ids).toEqual([]);
    expect(drawing.shapes).toHaveLength(1);
    expect(press(root, "Escape").defaultPrevented).toBe(false);
  });

  it("switches to the tool whose key is pressed, Shift+E for the part eraser", () => {
    const { app, root } = setup();
    const keys: [string, KeyboardEventInit, string][] = [
      ["l", {}, "line"],
      ["r", {}, "rect"],
      ["R", { shiftKey: true }, "roundRect"],
      ["o", {}, "ellipse"],
      ["e", {}, "eraser"],
      ["E", { shiftKey: true }, "partEraser"],
      ["v", {}, "select"],
      ["a", {}, "select"],
      ["p", {}, "pen"],
    ];
    for (const [key, init, tool] of keys) {
      expect(press(root, key, init).defaultPrevented).toBe(true);
      expect(app.tool).toBe(tool);
    }
  });

  it("does not take a tool key that has Ctrl, Meta or Alt, or a Shift the key does not ask for", () => {
    const { app, root } = setup();
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
    ]) {
      expect(press(root, "l", init).defaultPrevented).toBe(false);
    }
    expect(app.tool).toBe("pen");
    press(root, "E", { shiftKey: false });
    expect(app.tool).toBe("eraser");
    press(root, "x");
    expect(app.tool).toBe("eraser");
  });

  it("uses the key of a tool of your own", () => {
    const { app, root } = setup({
      tools: [
        "pen",
        {
          id: "marker",
          key: "m",
          label: "Marker",
          paints: true,
          selects: false,
          icon: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4"/></svg>',
          make: () => penTool({ lineWidth: 20 }),
        },
      ],
    });
    press(root, "m");
    expect(app.tool).toBe("marker");
  });

  it("does nothing while a text field, a text area, a select or an editable element has the focus", () => {
    const { canvas, drawing, app, field } = setup();
    dragOn(canvas, LINE);
    const shape = idsOf(drawing)[0] as string;
    drawing.select([shape]);
    const targets = [
      field("input", { type: "text" }),
      field("input"),
      field("input", { type: "search" }),
      field("textarea"),
      field("select"),
      field("div", { contenteditable: "true" }),
    ];
    for (const target of targets) {
      for (const [key, init] of [
        ["z", { ctrlKey: true }],
        ["Delete", {}],
        ["Escape", {}],
        ["l", {}],
      ] as [string, KeyboardEventInit][]) {
        expect(press(target, key, init).defaultPrevented).toBe(false);
      }
    }
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.selection.ids).toEqual([shape]);
    expect(app.tool).toBe("pen");
  });

  it("still works with a radio button, a button or a color input of the parts focused", () => {
    const { canvas, drawing, app, field } = setup();
    dragOn(canvas, LINE);
    const radio = field("input", { type: "radio", name: "tool", value: "pen" });
    radio.focus();

    press(radio, "l");
    expect(app.tool).toBe("line");
    press(radio, "z", { ctrlKey: true });
    expect(drawing.shapes).toHaveLength(0);
    press(field("input", { type: "color" }), "r");
    expect(app.tool).toBe("rect");
    press(field("button"), "e");
    expect(app.tool).toBe("eraser");
  });

  it("does nothing while the app is disabled, and works again after", () => {
    const { canvas, drawing, app, root } = setup();
    dragOn(canvas, LINE);
    app.disabled = true;

    expect(press(root, "z", { ctrlKey: true }).defaultPrevented).toBe(false);
    press(root, "l");
    expect(drawing.shapes).toHaveLength(1);
    expect(app.tool).toBe("pen");

    app.disabled = false;
    press(root, "z", { ctrlKey: true });
    expect(drawing.shapes).toHaveLength(0);
  });

  it("does nothing for a key that another handler already took", () => {
    const { canvas, drawing } = setup();
    dragOn(canvas, LINE);
    canvas.addEventListener("keydown", (event) => event.preventDefault());

    press(canvas, "z", { ctrlKey: true });

    expect(drawing.shapes).toHaveLength(1);
  });

  it("hears the keys while the focus is in the app, and nowhere else, with shortcuts: true", () => {
    const { app, field } = setup({ shortcuts: true });
    expect(press(document.body, "l").defaultPrevented).toBe(false);
    expect(app.tool).toBe("pen");
    press(field("span"), "l");
    expect(app.tool).toBe("line");
  });

  it('hears the keys on the whole page with shortcuts: "window", until the app is destroyed', () => {
    const { app } = setup({ shortcuts: "window" });
    expect(press(document.body, "l").defaultPrevented).toBe(true);
    expect(app.tool).toBe("line");
    app.destroy();
    expect(press(document.body, "v").defaultPrevented).toBe(false);
  });

  it("binds no key with shortcuts: false", () => {
    const { canvas, drawing, app, root } = setup({ shortcuts: false });
    dragOn(canvas, LINE);
    for (const target of [root, document.body]) {
      expect(press(target, "z", { ctrlKey: true }).defaultPrevented).toBe(false);
      press(target, "l");
    }
    expect(drawing.shapes).toHaveLength(1);
    expect(app.tool).toBe("pen");
  });

  it("takes keys from the real keyboard", async () => {
    const { canvas, drawing, app, root } = setup();
    dragOn(canvas, LINE);
    root.focus();

    await userEvent.keyboard("v");
    expect(app.tool).toBe("select");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(drawing.shapes).toHaveLength(0);
  });
});

describe("the focus after a press on the canvas", () => {
  it("moves the selected shape with the arrows after a button of the app had the focus", async () => {
    const { canvas, drawing, app, root } = setup();
    dragOn(canvas, LINE);
    app.tool = "move";
    const [id] = idsOf(drawing) as [string];
    drawing.select([]);
    const tool = root.querySelector<HTMLInputElement>(".p2d-toolbar input") as HTMLInputElement;
    tool.focus();
    dragOn(canvas, [LINE[0]!]);
    expect(drawing.selection.ids).toEqual([id]);
    await userEvent.keyboard("{ArrowRight}");
    expect(drawing.getByIds([id])[0]?.transform?.[4]).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the keys undo, move, resize and remove the shapes of a real drawing
import { draw } from "../index.ts";
// colocation-ignore: the keys switch the tool of a real editor
import { createEditor } from "./editor.ts";
import { bindShortcuts } from "./shortcuts.ts";
// colocation-ignore: the keys of the tools are those of the real tools
import { allTools, pen, type ToolDef } from "./tools.ts";

const LINE: [number, number][] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

function setup(tools: ToolDef[] = allTools(), target?: HTMLElement) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools });
  later(() => editor.destroy());
  const unbind = bindShortcuts(editor, target);
  later(unbind);
  return { canvas, drawing, editor, unbind };
}

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function field(tag: string, attributes: Record<string, string> = {}): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  document.body.append(element);
  later(() => element.remove());
  return element;
}

describe("bindShortcuts", () => {
  it("undoes with Ctrl+Z and Meta+Z", () => {
    const { canvas, drawing } = setup();
    drag(canvas, LINE);
    drag(canvas, LINE);

    expect(press(document.body, "z", { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(drawing.paths).toHaveLength(1);
    press(document.body, "z", { metaKey: true });
    expect(drawing.paths).toHaveLength(0);
  });

  it("redoes with Ctrl+Shift+Z, Meta+Shift+Z, Ctrl+Y and Meta+Y", () => {
    const { canvas, drawing } = setup();
    for (let i = 0; i < 4; i++) drag(canvas, LINE);
    for (let i = 0; i < 4; i++) drawing.undo();

    press(document.body, "Z", { ctrlKey: true, shiftKey: true });
    expect(drawing.paths).toHaveLength(1);
    press(document.body, "Z", { metaKey: true, shiftKey: true });
    expect(drawing.paths).toHaveLength(2);
    press(document.body, "y", { ctrlKey: true });
    expect(drawing.paths).toHaveLength(3);
    press(document.body, "y", { metaKey: true });
    expect(drawing.paths).toHaveLength(4);
  });

  it("does not take Ctrl+Alt+Z, and Z alone is not Undo", () => {
    const { canvas, drawing } = setup();
    drag(canvas, LINE);
    expect(press(document.body, "z", { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(press(document.body, "z").defaultPrevented).toBe(false);
    expect(drawing.paths).toHaveLength(1);
  });

  it("removes the selected shape with Delete and with Backspace, and leaves the key alone if none is selected", () => {
    const { drawing } = setup();
    const a = drawing.add("M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    const b = drawing.add("M20 20L90 90", { strokeStyle: "#000", lineWidth: 2 });
    drawing.add("M30 30L80 20", { strokeStyle: "#000", lineWidth: 2 });

    expect(press(document.body, "Delete").defaultPrevented).toBe(false);
    expect(drawing.paths).toHaveLength(3);

    drawing.select(a);
    expect(press(document.body, "Delete").defaultPrevented).toBe(true);
    expect(drawing.paths).toHaveLength(2);
    expect(drawing.paths).not.toContain(a);

    drawing.select(b);
    press(document.body, "Backspace");
    expect(drawing.paths).toHaveLength(1);
  });

  it("takes the selection off with Escape", () => {
    const { drawing } = setup();
    const shape = drawing.add("M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    drawing.select(shape);

    expect(press(document.body, "Escape").defaultPrevented).toBe(true);
    expect(drawing.selected).toBeNull();
    expect(drawing.paths).toHaveLength(1);
    expect(press(document.body, "Escape").defaultPrevented).toBe(false);
  });

  it("switches to the tool whose key is pressed, Shift+E for the part eraser", () => {
    const { editor } = setup();
    const keys: [string, KeyboardEventInit, string][] = [
      ["l", {}, "line"],
      ["r", {}, "rect"],
      ["R", { shiftKey: true }, "roundRect"],
      ["o", {}, "ellipse"],
      ["e", {}, "eraser"],
      ["E", { shiftKey: true }, "partEraser"],
      ["v", {}, "move"],
      ["a", {}, "edit"],
      ["p", {}, "pen"],
    ];
    for (const [key, init, tool] of keys) {
      expect(press(document.body, key, init).defaultPrevented).toBe(true);
      expect(editor.tool).toBe(tool);
    }
  });

  it("does not take a tool key that has Ctrl, Meta or Alt, or a Shift the key does not ask for", () => {
    const { editor } = setup();
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
    ]) {
      expect(press(document.body, "l", init).defaultPrevented).toBe(false);
    }
    expect(editor.tool).toBe("pen");
    press(document.body, "E", { shiftKey: false });
    expect(editor.tool).toBe("eraser");
    press(document.body, "x");
    expect(editor.tool).toBe("eraser");
  });

  it("uses the key of a tool of your own", () => {
    const { editor } = setup([pen(), pen({ id: "marker", key: "m", label: "Marker" })]);
    press(document.body, "m");
    expect(editor.tool).toBe("marker");
  });

  it("does nothing while a text field, a text area, a select or an editable element has the focus", () => {
    const { canvas, drawing, editor } = setup();
    drag(canvas, LINE);
    const shape = drawing.paths[0]!;
    drawing.select(shape);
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
    expect(drawing.paths).toHaveLength(1);
    expect(drawing.selected).toBe(shape);
    expect(editor.tool).toBe("pen");
  });

  it("still works with a radio button, a button or a color input of the parts focused", () => {
    const { canvas, drawing, editor } = setup();
    drag(canvas, LINE);
    const radio = field("input", { type: "radio", name: "tool", value: "pen" });
    radio.focus();

    press(radio, "l");
    expect(editor.tool).toBe("line");
    press(radio, "z", { ctrlKey: true });
    expect(drawing.paths).toHaveLength(0);
    press(field("input", { type: "color" }), "r");
    expect(editor.tool).toBe("rect");
    press(field("button"), "e");
    expect(editor.tool).toBe("eraser");
  });

  it("does nothing while the editor is disabled, and works again after", () => {
    const { canvas, drawing, editor } = setup();
    drag(canvas, LINE);
    editor.disabled = true;

    expect(press(document.body, "z", { ctrlKey: true }).defaultPrevented).toBe(false);
    press(document.body, "l");
    expect(drawing.paths).toHaveLength(1);
    expect(editor.tool).toBe("pen");

    editor.disabled = false;
    press(document.body, "z", { ctrlKey: true });
    expect(drawing.paths).toHaveLength(0);
  });

  it("does nothing for a key that another handler already took", () => {
    const { canvas, drawing } = setup();
    drag(canvas, LINE);
    const stop = (event: Event) => event.preventDefault();
    document.body.addEventListener("keydown", stop);
    later(() => document.body.removeEventListener("keydown", stop));

    press(document.body, "z", { ctrlKey: true });

    expect(drawing.paths).toHaveLength(1);
  });

  it("listens on the element it is given, and nowhere else", () => {
    const root = field("div", { tabindex: "-1" });
    const inside = field("span");
    root.append(inside);
    const { editor } = setup(allTools(), root);

    press(document.body, "l");
    expect(editor.tool).toBe("pen");
    press(inside, "l");
    expect(editor.tool).toBe("line");
  });

  it("stops with the function it returns", () => {
    const { editor, unbind } = setup();
    unbind();
    press(document.body, "l");
    expect(editor.tool).toBe("pen");
  });

  it("takes keys from the real keyboard", async () => {
    const { canvas, drawing, editor } = setup();
    drag(canvas, LINE);

    await userEvent.keyboard("v");
    expect(editor.tool).toBe("move");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(drawing.paths).toHaveLength(0);
  });
});

/** The keys heard on an element, as the app hears them on its root; `select` draws a line and selects it. */
function onAView(options: { tool?: string; zoom?: boolean } = {}) {
  const { canvas, drawing } = setupDrawing(draw);
  const { tool, zoom } = options;
  const editor = createEditor(drawing, { tools: allTools(), ...(tool ? { tool } : {}) });
  later(() => editor.destroy());
  const target = field("div", { tabindex: "-1" });
  later(bindShortcuts(editor, target, zoom === undefined ? {} : { zoom }));
  const select = () => {
    drag(canvas, LINE);
    const path = drawing.paths[0] as Path2D;
    drawing.select(path);
    return path;
  };
  return { canvas, drawing, target, select };
}

describe("the zoom keys", () => {
  it("+, = and - zoom by 1.25, 0 goes back to 1", () => {
    const { drawing, target } = onAView();
    expect(press(target, "+", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(drawing.zoom).toBe(1.25);
    press(target, "=");
    expect(drawing.zoom).toBe(1.5625);
    press(target, "-");
    expect(drawing.zoom).toBe(1.25);
    press(target, "0");
    expect(drawing.zoom).toBe(1);
  });

  it("leaves Ctrl + 0 and Ctrl + plus to the browser", () => {
    const { drawing, target } = onAView();
    expect(press(target, "+", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(target, "=", { metaKey: true }).defaultPrevented).toBe(false);
    expect(drawing.zoom).toBe(1);
  });

  it("do nothing in a text field, a text area or an editable element", () => {
    const { drawing, target } = onAView();
    const fields = [
      document.createElement("input"),
      document.createElement("textarea"),
      Object.assign(document.createElement("div"), { contentEditable: "true" }),
    ];
    for (const one of fields) {
      target.append(one);
      for (const name of ["+", "-", "0", "[", "]", "ArrowRight"]) {
        expect(press(one, name).defaultPrevented).toBe(false);
      }
    }
    expect(drawing.zoom).toBe(1);
  });
});

describe("the keys that resize and move the selected shape", () => {
  it("] and [ resize around the center as one undo step", () => {
    const { drawing, target, select } = onAView({ tool: "rect" });
    const path = select();
    const before = drawing.get(path)?.d as string;
    const center = (d: string) => {
      const n = d.match(/-?\d+(\.\d+)?/g)?.map(Number) as number[];
      const xs = n.filter((_, i) => i % 2 === 0);
      const ys = n.filter((_, i) => i % 2 === 1);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    };
    press(target, "]");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1.1);
    const [cx = 0, cy = 0] = center(before);
    const [nx = 0, ny = 0] = center(drawing.get(path)?.d as string);
    expect(Math.abs(nx - cx)).toBeLessThan(1);
    expect(Math.abs(ny - cy)).toBeLessThan(1);
    press(target, "[");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1);
    drawing.undo();
    drawing.undo();
    expect(drawing.get(path)?.transform.a).toBe(1);
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.paths).toHaveLength(1);
  });

  it("one ] is one undo step", () => {
    const { drawing, target, select } = onAView();
    const path = select();
    press(target, "]");
    drawing.undo();
    expect(drawing.get(path)?.transform.a).toBe(1);
    expect(drawing.paths).toHaveLength(1);
  });

  it("does not shrink a shape under 4 units", () => {
    const { drawing, target, select } = onAView();
    const path = select();
    for (let i = 0; i < 100; i++) press(target, "[");
    const scale = drawing.get(path)?.transform.a as number;
    press(target, "[");
    expect(drawing.get(path)?.transform.a).toBe(scale);
    expect(scale).toBeGreaterThan(0);
  });

  it("the arrow keys move it 1 unit, and 10 with Shift, each as one undo step", () => {
    const { drawing, target, select } = onAView();
    const path = select();
    expect(press(target, "ArrowRight").defaultPrevented).toBe(true);
    expect(drawing.get(path)?.transform.e).toBe(1);
    press(target, "ArrowDown", { shiftKey: true });
    expect(drawing.get(path)?.transform.f).toBe(10);
    press(target, "ArrowLeft");
    press(target, "ArrowUp");
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.get(path)?.transform.f).toBe(9);
    drawing.undo();
    expect(drawing.get(path)?.transform.f).toBe(10);
    drawing.undo();
    expect(drawing.get(path)?.transform.e).toBe(1);
    drawing.undo();
    drawing.undo();
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.get(path)?.transform.f).toBe(0);
  });

  it("work with zoom: false too", () => {
    const { drawing, target, select } = onAView({ zoom: false });
    const path = select();
    press(target, "]");
    const e = drawing.get(path)?.transform.e as number;
    press(target, "ArrowRight");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1.1);
    expect(drawing.get(path)?.transform.e).toBeCloseTo(e + 1);
  });
});

describe("the arrow keys with nothing selected", () => {
  it("scroll a zoomed view, 50px (200 with Shift)", () => {
    const { canvas, drawing, target } = onAView();
    const x = () => drawing.pointOf(new MouseEvent("x", { clientX: 0, clientY: 0 })).x;
    drawing.zoom = 4;
    const start = x();
    expect(press(target, "ArrowRight").defaultPrevented).toBe(true);
    const one = x() - start;
    expect(one).toBeGreaterThan(0);
    press(target, "ArrowRight", { shiftKey: true });
    expect(x() - start).toBeGreaterThan(one * 3);
    press(target, "ArrowLeft");
    press(target, "ArrowLeft", { shiftKey: true });
    expect(x()).toBeCloseTo(start, 3);
    expect(canvas.isConnected).toBe(true);
  });

  it("leave the page alone when the view is not zoomed", () => {
    const { target } = onAView();
    expect(press(target, "ArrowDown").defaultPrevented).toBe(false);
  });
});

/// <reference types="@vitest/browser-playwright" />
import { describe, expect, it, vi } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { type Encoded, stubEncoder } from "../../testing/encoder.ts";
import { nodesOf } from "../../testing/pixels.ts";
import { axeViolations, later } from "../../testing/ui.ts";
// colocation-ignore: the app takes tools made by the tool makers of path2draw
import { lineTool, penTool } from "../index.ts";
import { type DrawingApp, type DrawingAppOptions, mountDrawingApp, SAVE_DELAY_MS } from "./app.ts";

type AppTool = Exclude<NonNullable<DrawingAppOptions["tools"]>[number], string>;
type ExportedFile = Parameters<NonNullable<DrawingAppOptions["onExport"]>>[0];

const KEY = "path2draw-ui-test";

function frame(width: number, height: number | "auto" = 600, parent: ParentNode = document.body) {
  const element = document.createElement("div");
  element.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height === "auto" ? "auto" : `${height}px`}`;
  parent.append(element);
  later(() => element.remove());
  return element;
}

function setup(options: DrawingAppOptions = {}, width = 1000, height: number | "auto" = 600) {
  const container = frame(width, height);
  const app = mountDrawingApp(container, options);
  later(() => app.destroy());
  const root = container.querySelector<HTMLElement>(".p2d-app")!;
  const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const part = (selector: string) => root.querySelector<HTMLElement>(selector);
  const button = (name: string) =>
    (part(`button[aria-label="${name}"]`) ??
      [...root.querySelectorAll("button")].find((b) => b.textContent === name) ??
      null) as HTMLButtonElement | null;
  const toggle = () => part(".p2d-app-toggle") as HTMLButtonElement;
  const side = () => part(".p2d-app-side")!;
  const tools = () =>
    [...root.querySelectorAll<HTMLInputElement>(".p2d-toolbar input")].map((r) => r.value);
  return { container, app, root, canvas, part, button, toggle, side, tools };
}

function fire(canvas: HTMLCanvasElement, type: string, [x, y]: [number, number]): void {
  const box = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: box.left + box.width * x,
      clientY: box.top + box.height * y,
    }),
  );
}

function drawLine(canvas: HTMLCanvasElement): void {
  fire(canvas, "pointerdown", [0.2, 0.2]);
  fire(canvas, "pointermove", [0.4, 0.3]);
  fire(canvas, "pointermove", [0.6, 0.6]);
  fire(canvas, "pointerup", [0.6, 0.6]);
}

function key(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

const forget = () => {
  localStorage.removeItem(KEY);
  later(() => localStorage.removeItem(KEY));
};

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

const ALL_TOOLS = [
  "pen",
  "line",
  "rect",
  "roundRect",
  "ellipse",
  "eraser",
  "partEraser",
  "move",
  "edit",
];

describe("mountDrawingApp", () => {
  it("is one call: a canvas you draw on at once, with every part around it", () => {
    const { app, root, canvas, part, tools } = setup();
    expect(root.dataset.p2dLayout).toBe("standard");
    for (const selector of [
      ".p2d-toolbar",
      ".p2d-palette",
      ".p2d-widths",
      ".p2d-history",
      ".p2d-export",
      ".p2d-layers",
    ]) {
      expect(part(selector), selector).not.toBeNull();
    }
    expect(tools()).toEqual(ALL_TOOLS);
    expect(canvas.getAttribute("role")).toBe("img");
    expect(canvas.getAttribute("aria-label")).toBe("Drawing");
    drawLine(canvas);
    expect(app.drawing.paths).toHaveLength(1);
    expect(app.drawing.get(app.drawing.paths[0] as Path2D)?.style.strokeStyle).toBe("#1f2328");
  });

  it("returns the drawing, disabled, theme, tool and destroy, and nothing else", () => {
    const { app } = setup();
    expect(Object.keys(app).sort()).toEqual(["destroy", "disabled", "drawing", "theme", "tool"]);
  });

  it("sizes a blank drawing to the room of the canvas, and shows the canvas at the aspect ratio of the drawing", () => {
    const warn = vi.spyOn(console, "warn");
    later(() => warn.mockRestore());
    const { app, canvas, part } = setup();
    const stage = part(".p2d-app-stage")!.getBoundingClientRect();
    expect(app.drawing.width).toBe(Math.round(stage.width));
    expect(app.drawing.height).toBe(Math.round(stage.height));
    const shown = canvas.getBoundingClientRect();
    expect(shown.width / shown.height).toBeCloseTo(app.drawing.width / app.drawing.height, 1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("takes the width, the height and the background it is given, and fits that drawing into the room", () => {
    const { app, canvas, part } = setup({ width: 400, height: 1000, background: "#fe0" });
    expect([app.drawing.width, app.drawing.height]).toEqual([400, 1000]);
    expect(app.drawing.toSVG()).toContain("#fe0");
    const shown = canvas.getBoundingClientRect();
    const room = part(".p2d-app-stage")!.getBoundingClientRect();
    expect(shown.height).toBeCloseTo(room.height, 0);
    expect(shown.width / shown.height).toBeCloseTo(0.4, 2);
  });

  it("is 320px high in a container without a height", () => {
    const { root, canvas } = setup({}, 500, "auto");
    expect(root.getBoundingClientRect().height).toBe(320);
    expect(canvas.getBoundingClientRect().height).toBeGreaterThan(50);
  });

  it("starts with the tool, the color, the line width and the words it is given", () => {
    const { app, root, canvas } = setup({
      tools: ["pen"],
      colors: ["#123456", "#abcdef"],
      color: "#abcdef",
      lineWidth: 12,
      lang: "ja",
    });
    drawLine(canvas);
    const style = app.drawing.get(app.drawing.paths[0] as Path2D)?.style;
    expect([style?.strokeStyle, style?.lineWidth]).toEqual(["#abcdef", 12]);
    expect(canvas.getAttribute("aria-label")).toBe("絵");
    expect(root.querySelector(".p2d-app-hint")?.textContent).toBe("ここに描いてください");
  });

  it("shows the hint while the drawing is empty and no one is pressing on it", () => {
    const { app, canvas, part } = setup();
    const hint = part(".p2d-app-hint")!;
    expect(hint.textContent).toBe("Draw here");
    expect(hint.hidden).toBe(false);
    fire(canvas, "pointerdown", [0.2, 0.2]);
    expect(hint.hidden).toBe(true);
    fire(canvas, "pointercancel", [0.2, 0.2]);
    expect(hint.hidden).toBe(false);
    drawLine(canvas);
    expect(hint.hidden).toBe(true);
    app.drawing.undo();
    expect(hint.hidden).toBe(false);
  });

  it("tells the canvas which tool is on, for its cursor", () => {
    const { root, canvas } = setup();
    expect(canvas.dataset.tool).toBe("pen");
    key(root, { key: "e", shiftKey: true });
    expect(canvas.dataset.tool).toBe("partEraser");
  });

  describe("tools", () => {
    it("takes the names of the tools, in the order of the toolbar", () => {
      const { tools } = setup({ tools: ["eraser", "pen", "move"] });
      expect(tools()).toEqual(["eraser", "pen", "move"]);
    });

    it("takes a tool with some fields changed, and keeps the rest of it", () => {
      const make = vi.fn(() => penTool({ strokeStyle: "#00f", lineWidth: 30 }));
      const { app, root, canvas } = setup({
        tools: [{ id: "pen", label: "Marker", make }, "eraser"],
      });
      const pen = root.querySelector<HTMLElement>('.p2d-tool[data-tool="pen"]')!;
      expect(pen.textContent).toBe("Marker");
      expect(pen.title).toBe("Marker (P)");
      drawLine(canvas);
      expect(make).toHaveBeenCalled();
      expect(app.drawing.get(app.drawing.paths[0] as Path2D)?.style.lineWidth).toBe(30);
    });

    it("takes a new tool with an id of its own", () => {
      const marker: AppTool = {
        id: "marker",
        paints: true,
        selects: false,
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/></svg>',
        label: "Marker",
        key: "m",
        make: () => penTool({ lineWidth: 20 }),
      };
      const { app, root, canvas, tools } = setup({ tools: ["pen", marker] });
      expect(tools()).toEqual(["pen", "marker"]);
      key(root, { key: "m" });
      expect(canvas.dataset.tool).toBe("marker");
      drawLine(canvas);
      expect(app.drawing.get(app.drawing.paths[0] as Path2D)?.style).toMatchObject({
        strokeStyle: app.drawing.color,
        lineWidth: 20,
      });
    });

    it.each([
      ["a name that is not a tool", ["pen", "brush"], /no tool "brush"/],
      ["two tools with the same id", ["pen", { id: "pen", label: "Marker" }], /two tools .* "pen"/],
      ["no tool", [], /has no tool/],
      ["a new tool that misses fields", [{ id: "marker", label: "Marker" }], /"marker".*paints/],
    ])("throws a TypeError that names the tools for %s, and adds nothing", (_, tools, message) => {
      const container = frame(800);
      const call = () => mountDrawingApp(container, { tools: tools as DrawingAppOptions["tools"] });
      expect(call).toThrow(TypeError);
      expect(call).toThrow(message);
      expect(call).toThrow(
        /"pen", "line", "rect", "roundRect", "ellipse", "eraser", "partEraser", "move", "edit"/,
      );
      expect(container.childElementCount).toBe(0);
    });
  });

  describe("turning the parts off", () => {
    it("colors: false and lineWidths: false leave out their row, and draw in color and lineWidth", () => {
      const { app, canvas, part } = setup({
        colors: false,
        lineWidths: false,
        color: "#e03131",
        lineWidth: 9,
      });
      for (const selector of [".p2d-palette", ".p2d-widths", ".p2d-app-paint"]) {
        expect(part(selector), selector).toBeNull();
      }
      drawLine(canvas);
      const style = app.drawing.get(app.drawing.paths[0] as Path2D)?.style;
      expect([style?.strokeStyle, style?.lineWidth]).toEqual(["#e03131", 9]);
    });

    it("colors: false keeps the widths, and lineWidths: false keeps the colors", () => {
      const noColors = setup({ colors: false });
      expect(noColors.part(".p2d-palette")).toBeNull();
      expect(noColors.part(".p2d-app-paint .p2d-widths")).not.toBeNull();
      const noWidths = setup({ lineWidths: false });
      expect(noWidths.part(".p2d-widths")).toBeNull();
      expect(noWidths.part(".p2d-app-paint .p2d-palette")).not.toBeNull();
    });

    it("customColor: false leaves out the color input, which is after the colors by default", () => {
      const byDefault = setup();
      const last = byDefault.part(".p2d-palette")?.lastElementChild;
      expect(last?.querySelector("input[type=color]")?.getAttribute("aria-label")).toBe(
        "Custom color",
      );
      expect(setup({ customColor: false }).part(".p2d-palette input[type=color]")).toBeNull();
      expect(setup({ colors: false }).part(".p2d-app-paint input[type=color]")).toBeNull();
    });

    describe("the details of a color", () => {
      const MORE = ".p2d-color-more";
      const change = (input: HTMLInputElement, value: string) => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const inside = (root: Element, selector: string) =>
        root.querySelector<HTMLInputElement>(selector)!;

      it("is in the palette and in the details of the selected shape, line and fill: four places", () => {
        const { app, root } = setup();
        const shape = app.drawing.add("M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select(shape);
        expect(root.querySelectorAll(`.p2d-palette ${MORE}`)).toHaveLength(1);
        expect(root.querySelectorAll(`.p2d-inspector ${MORE}`)).toHaveLength(2);
      });

      it("customColor: false leaves out the details and the recent colors, in the palette and in the details of the shape", () => {
        const { app, root } = setup({ customColor: false });
        const shape = app.drawing.add("M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select(shape);
        expect(root.querySelector(MORE)).toBeNull();
        expect(root.querySelector(".p2d-color-recent")).toBeNull();
        expect(root.querySelectorAll(".p2d-inspector .p2d-color-field")).toHaveLength(2);
      });

      it("share the recent colors: one picked in the palette is there in the details of the shape, and the other way round", () => {
        const { app, root } = setup();
        const shape = app.drawing.add("M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select(shape);
        const chips = (selector: string) =>
          [...root.querySelectorAll<HTMLElement>(`${selector} .p2d-color-chip`)].map(
            (c) => c.dataset.color,
          );
        expect(chips(".p2d-inspector")).toEqual([]);

        change(inside(root, `.p2d-palette ${MORE} input[type="text"]`), "#0ca678");
        expect(app.drawing.get(shape)?.style.strokeStyle).toBe("#0ca678");
        expect(chips(".p2d-palette")).toEqual(["#0ca678"]);
        expect(chips(".p2d-inspector")).toEqual(["#0ca678", "#0ca678"]);

        const fillMore = root.querySelectorAll<HTMLElement>(`.p2d-inspector ${MORE}`)[1]!;
        change(fillMore.querySelector<HTMLInputElement>('input[type="text"]')!, "#f783ac");
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("#f783ac");
        expect(chips(".p2d-palette")).toEqual(["#f783ac", "#0ca678"]);
        fillMore.querySelectorAll<HTMLButtonElement>(".p2d-color-chip")[1]!.click();
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("#0ca678");
        app.drawing.undo();
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("#f783ac");
      });

      it("make a color see-through in the details of the shape, in the SVG too, and Undo takes it back once", () => {
        const { app, root } = setup();
        const shape = app.drawing.add("M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select(shape);
        const [line, fill] = [...root.querySelectorAll<HTMLElement>(`.p2d-inspector ${MORE}`)];
        const alpha = (more: HTMLElement) =>
          more.querySelector<HTMLInputElement>('input[type="range"]')!;
        for (const value of ["10", "20", "30"]) {
          alpha(fill!).value = value;
          alpha(fill!).dispatchEvent(new Event("input", { bubbles: true }));
        }
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("#ffd43b");
        alpha(fill!).dispatchEvent(new Event("change", { bubbles: true }));
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("rgba(255, 212, 59, 0.3)");
        change(alpha(line!), "50");
        expect(app.drawing.get(shape)?.style.strokeStyle).toBe("rgba(224, 49, 49, 0.5)");
        const svg = app.drawing.toSVG();
        expect(svg).toContain("rgba(255, 212, 59, 0.3)");
        expect(svg).toContain("rgba(224, 49, 49, 0.5)");
        app.drawing.undo();
        expect(app.drawing.get(shape)?.style.strokeStyle).toBe("#e03131");
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("rgba(255, 212, 59, 0.3)");
        app.drawing.undo();
        expect(app.drawing.get(shape)?.style.fillStyle).toBe("#ffd43b");
      });

      it("has no accessibility problems that axe-core finds, unfolded, light or dark, in English or Japanese", async () => {
        for (const [theme, lang] of [
          ["light", "en"],
          ["dark", "ja"],
        ] as const) {
          const { app, root, container } = setup({ lang, theme });
          const shape = app.drawing.add("M20 20L100 20L100 100Z", {
            strokeStyle: "#e03131",
            fillStyle: "#ffd43b",
            lineWidth: 3,
          });
          app.drawing.select(shape);
          for (const more of root.querySelectorAll<HTMLDetailsElement>(MORE)) more.open = true;
          const button = root.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
          button.click();
          change(inside(root, `.p2d-palette ${MORE} input[type="text"]`), "#0ca678");
          expect(await axeViolations(container)).toEqual([]);
        }
      });

      it("fits a screen 390px wide, with the details of the palette and of the shape unfolded", async () => {
        const { app, root, part } = setup({}, 390, 700);
        const shape = app.drawing.add("M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select(shape);
        part(".p2d-paint-button")!.click();
        await frames();
        const panel = part(".p2d-paint-panel")!;
        for (const more of panel.querySelectorAll<HTMLDetailsElement>(MORE)) more.open = true;
        change(inside(root, `.p2d-palette ${MORE} input[type="text"]`), "#0ca678");
        const select = panel.querySelector<HTMLSelectElement>(`${MORE} select`)!;
        select.value = "rgb";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await frames();
        const view = { left: 0, right: 390 };
        const box = panel.getBoundingClientRect();
        expect(box.left).toBeGreaterThanOrEqual(view.left - 0.5);
        expect(box.right).toBeLessThanOrEqual(view.right + 0.5);
        for (const control of panel.querySelectorAll(`${MORE} :is(input, select, button)`)) {
          if (!control.checkVisibility()) continue;
          const c = control.getBoundingClientRect();
          expect(c.left).toBeGreaterThanOrEqual(box.left - 0.5);
          expect(c.right).toBeLessThanOrEqual(box.right + 0.5);
        }
        expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
      });

      it("fits the side panel of the shape at 390px and at 1280px, unfolded, without a sideways scroll", async () => {
        for (const width of [390, 1280]) {
          const { app, part, toggle } = setup({}, width, 700);
          const shape = app.drawing.add("M20 20L100 20L100 100Z", {
            strokeStyle: "#e03131",
            fillStyle: "#ffd43b",
            lineWidth: 3,
          });
          app.drawing.select(shape);
          if (width < 640) toggle().click();
          await frames();
          const side = part(".p2d-app-side")!;
          for (const more of side.querySelectorAll<HTMLDetailsElement>(MORE)) more.open = true;
          await frames();
          const inspector = side.querySelector<HTMLElement>(".p2d-inspector")!;
          expect(inspector.scrollWidth).toBeLessThanOrEqual(inspector.clientWidth);
          const box = inspector.getBoundingClientRect();
          for (const control of inspector.querySelectorAll(`${MORE} :is(input, select, button)`)) {
            if (!control.checkVisibility()) continue;
            const c = control.getBoundingClientRect();
            expect(c.left).toBeGreaterThanOrEqual(box.left - 0.5);
            expect(c.right).toBeLessThanOrEqual(box.right + 0.5);
          }
        }
      });
    });

    it("the color input gives the next line any color", () => {
      const { app, canvas, part } = setup();
      const input = part(".p2d-palette input[type=color]") as HTMLInputElement;
      input.value = "#0ca678";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      drawLine(canvas);
      expect(app.drawing.get(app.drawing.paths[0] as Path2D)?.style.strokeStyle).toBe("#0ca678");
    });

    it("undo: false leaves out Undo and Redo and their keys, and keeps Clear", () => {
      const { app, root, canvas, button } = setup({ undo: false });
      expect(button("Undo")).toBeNull();
      expect(button("Redo")).toBeNull();
      expect(button("Clear")).not.toBeNull();
      drawLine(canvas);
      expect(key(root, { key: "z", ctrlKey: true }).defaultPrevented).toBe(false);
      expect(app.drawing.paths).toHaveLength(1);
    });

    it("clear: false leaves out Clear", () => {
      const { button } = setup({ clear: false });
      expect(button("Clear")).toBeNull();
      expect(button("Undo")).not.toBeNull();
    });

    it("layers: false leaves out the list of shapes and its button", () => {
      const { part } = setup({ layers: false });
      for (const selector of [".p2d-layers", ".p2d-app-side", ".p2d-app-toggle"]) {
        expect(part(selector), selector).toBeNull();
      }
    });

    it("export: false leaves out SVG and PNG; a list shows those formats only", () => {
      expect(setup({ export: false }).part(".p2d-export")).toBeNull();
      const { button } = setup({ export: ["png"] });
      expect(button("Download as PNG")).not.toBeNull();
      expect(button("Download as SVG")).toBeNull();
    });

    it("leaves out the top bar when nothing is in it, and the canvas takes the room", () => {
      const all = setup({}, 390, 700);
      const none = setup({ undo: false, clear: false, export: false, layers: false }, 390, 700);
      expect(none.part(".p2d-app-top")).toBeNull();
      const height = (s: typeof all) => s.part(".p2d-app-stage")!.getBoundingClientRect().height;
      expect(height(none)).toBeGreaterThan(height(all) + 30);
    });

    it("the key of a tool that is not on the toolbar does nothing", () => {
      const { root, canvas } = setup({ tools: ["pen", "eraser"] });
      expect(key(root, { key: "l" }).defaultPrevented).toBe(false);
      expect(canvas.dataset.tool).toBe("pen");
      key(root, { key: "e" });
      expect(canvas.dataset.tool).toBe("eraser");
    });

    it("Delete and Escape work only when a tool selects", () => {
      const without = setup({ tools: ["pen", "eraser"] });
      drawLine(without.canvas);
      without.app.drawing.select(without.app.drawing.paths[0] as Path2D);
      expect(key(without.root, { key: "Delete" }).defaultPrevented).toBe(false);
      expect(without.app.drawing.paths).toHaveLength(1);

      const withMove = setup({ tools: ["pen", "move"] });
      drawLine(withMove.canvas);
      withMove.app.drawing.select(withMove.app.drawing.paths[0] as Path2D);
      key(withMove.root, { key: "Delete" });
      expect(withMove.app.drawing.paths).toHaveLength(0);
    });

    it("shortcuts: false binds no key", () => {
      const { app, root, canvas } = setup({ shortcuts: false });
      drawLine(canvas);
      key(root, { key: "z", ctrlKey: true });
      key(root, { key: "e" });
      expect(app.drawing.paths).toHaveLength(1);
      expect(canvas.dataset.tool).toBe("pen");
    });
  });

  describe("onChange", () => {
    it("is called once for a stroke, not in the middle of one, and not at the start", () => {
      forget();
      const first = setup({ storageKey: KEY });
      drawLine(first.canvas);
      first.app.destroy();

      const onChange = vi.fn();
      const { app, canvas } = setup({ storageKey: KEY, onChange });
      expect(onChange).not.toHaveBeenCalled();
      fire(canvas, "pointerdown", [0.2, 0.2]);
      fire(canvas, "pointermove", [0.4, 0.4]);
      fire(canvas, "pointermove", [0.5, 0.6]);
      expect(onChange).not.toHaveBeenCalled();
      fire(canvas, "pointerup", [0.5, 0.6]);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(app.drawing.toJSON());
      expect(app.drawing.paths).toHaveLength(2);
    });

    it("is called once for Undo, for Clear and for hiding a shape in the list", async () => {
      const onChange = vi.fn();
      const { app, canvas, button, side } = setup({ onChange });
      drawLine(canvas);
      drawLine(canvas);
      onChange.mockClear();
      button("Undo")!.click();
      expect(onChange).toHaveBeenCalledTimes(1);
      button("Clear")!.click();
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
      expect(app.drawing.paths).toHaveLength(0);
      button("Undo")!.click();
      onChange.mockClear();
      side().querySelector<HTMLButtonElement>('button[aria-label="Hide"]')!.click();
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.lastCall?.[0]).toEqual(app.drawing.toJSON());
    });
  });

  describe("onExport", () => {
    it("gets the SVG and the PNG with their names, and nothing is downloaded", async () => {
      const files: ExportedFile[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
      later(() => click.mockRestore());
      const { canvas, button } = setup({ fileName: "sketch", onExport: (f) => void files.push(f) });
      drawLine(canvas);
      const encoded = stubEncoder();
      button("Download as SVG")!.click();
      await vi.waitFor(() => expect(button("Download as PNG")!.disabled).toBe(false));
      button("Download as PNG")!.click();
      await vi.waitFor(() => expect(files).toHaveLength(2));
      expect(files.map((f) => [f.format, f.fileName, f.blob.type])).toEqual([
        ["svg", "sketch.svg", "image/svg+xml"],
        ["png", "sketch.png", "image/png"],
      ]);
      expect(await files[0]?.blob.text()).toContain("<svg");
      expect(encoded.map((e) => e.type)).toEqual(["image/png"]);
      expect(files[1]?.blob).toBe(encoded[0]?.blob);
      expect(click).not.toHaveBeenCalled();
    });

    it("disables the buttons while the promise it returns is pending", async () => {
      let done = () => {};
      const onExport = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            done = resolve;
          }),
      );
      const { canvas, button } = setup({ onExport });
      drawLine(canvas);
      const svg = button("Download as SVG")!;
      const png = button("Download as PNG")!;
      const menu = button("Download")!;
      svg.click();
      await vi.waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
      expect([menu.disabled, svg.disabled, png.disabled]).toEqual([true, true, true]);
      png.click();
      done();
      await vi.waitFor(() => expect(menu.disabled).toBe(false));
      expect([svg.disabled, png.disabled]).toEqual([false, false]);
      expect(onExport).toHaveBeenCalledTimes(1);
    });

    it("downloads when there is no onExport", async () => {
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      later(() => click.mockRestore());
      const { canvas, button } = setup();
      drawLine(canvas);
      button("Download as SVG")!.click();
      await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("drawing.svg");
    });
  });

  it("asks confirmClear before Clear", async () => {
    const confirmClear = vi.fn(() => false);
    const { app, canvas, button } = setup({ confirmClear });
    drawLine(canvas);
    button("Clear")!.click();
    await Promise.resolve();
    expect(confirmClear).toHaveBeenCalledTimes(1);
    expect(app.drawing.paths).toHaveLength(1);
  });

  describe("Clear without a question", () => {
    const drawThree = (canvas: HTMLCanvasElement) => {
      for (let i = 0; i < 3; i++) drawLine(canvas);
    };

    it("clears at once, with no dialog, and offers Undo, which brings the 3 shapes back", () => {
      const dialog = vi.spyOn(window, "confirm");
      later(() => dialog.mockRestore());
      const { app, root, canvas, button, part } = setup();
      drawThree(canvas);
      expect(part(".p2d-notice-box")).toBeNull();

      button("Clear")!.click();
      expect(dialog).not.toHaveBeenCalled();
      expect(root.querySelector("dialog[open]")).toBeNull();
      expect(app.drawing.paths).toHaveLength(0);
      const notice = part(".p2d-notice-box")!;
      expect(notice.textContent).toBe("Everything clearedUndo");
      expect(part(".p2d-notice")!.getAttribute("aria-live")).toBe("polite");

      part(".p2d-notice-undo")!.click();
      expect(app.drawing.paths).toHaveLength(3);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("says it in Japanese, and the button is 元に戻す", () => {
      const { canvas, button, part } = setup({ lang: "ja" });
      drawLine(canvas);
      button("全部消す")!.click();
      expect(part(".p2d-notice-box")!.textContent).toBe("すべて消しました元に戻す");
    });

    it("is also undone by one Ctrl+Z, and the notice goes with it", () => {
      const { app, root, canvas, button, part } = setup();
      drawThree(canvas);
      button("Clear")!.click();
      key(root, { key: "z", ctrlKey: true });
      expect(app.drawing.paths).toHaveLength(3);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("is also undone by the Undo button of the toolbar", () => {
      const { app, canvas, button, part } = setup();
      drawThree(canvas);
      button("Clear")!.click();
      button("Undo")!.click();
      expect(app.drawing.paths).toHaveLength(3);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("goes away when a new stroke is drawn", () => {
      const { app, canvas, button, part } = setup();
      drawThree(canvas);
      button("Clear")!.click();
      expect(part(".p2d-notice-box")).not.toBeNull();
      drawLine(canvas);
      expect(app.drawing.paths).toHaveLength(1);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("goes away after 6 seconds", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      later(() => vi.useRealTimers());
      const { canvas, button, part } = setup();
      drawLine(canvas);
      button("Clear")!.click();
      vi.advanceTimersByTime(5999);
      expect(part(".p2d-notice-box")).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("stays while the focus or the pointer is on it, and goes 6 seconds after they leave", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      later(() => vi.useRealTimers());
      const { root, canvas, button, part } = setup();
      drawLine(canvas);
      button("Clear")!.click();
      const box = part(".p2d-notice-box")!;
      const undo = part(".p2d-notice-undo")!;
      undo.focus();
      box.dispatchEvent(new PointerEvent("pointerenter"));
      vi.advanceTimersByTime(10_000);
      expect(part(".p2d-notice-box")).not.toBeNull();
      root.focus();
      vi.advanceTimersByTime(10_000);
      expect(part(".p2d-notice-box")).not.toBeNull();
      box.dispatchEvent(new PointerEvent("pointerleave"));
      vi.advanceTimersByTime(5999);
      expect(part(".p2d-notice-box")).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("puts the focus on Undo of the toolbar after its own Undo", async () => {
      const { app, canvas, button, part } = setup();
      drawThree(canvas);
      button("Clear")!.click();
      part(".p2d-notice-undo")!.focus();
      await userEvent.keyboard("{Enter}");
      expect(app.drawing.paths).toHaveLength(3);
      expect(part(".p2d-notice-box")).toBeNull();
      expect(document.activeElement).toBe(button("Undo"));
    });

    it("puts the focus on the app when it goes away with the focus in it", async () => {
      const { app, root, canvas, button, part } = setup();
      drawThree(canvas);
      button("Clear")!.click();
      part(".p2d-notice-undo")!.focus();
      await userEvent.keyboard("{Control>}z{/Control}");
      expect(app.drawing.paths).toHaveLength(3);
      expect(part(".p2d-notice-box")).toBeNull();
      expect(document.activeElement).toBe(root);
    });

    it("starts the 6 seconds again at a second Clear", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      later(() => vi.useRealTimers());
      const { app, canvas, button, part } = setup();
      drawLine(canvas);
      button("Clear")!.click();
      vi.advanceTimersByTime(4000);
      app.drawing.undo();
      drawLine(canvas);
      button("Clear")!.click();
      vi.advanceTimersByTime(4000);
      expect(part(".p2d-notice-box")).not.toBeNull();
      vi.advanceTimersByTime(2000);
      expect(part(".p2d-notice-box")).toBeNull();
    });

    it("is not shown when confirmClear says no, and is shown when it says yes", async () => {
      const answers = [false, true];
      const { app, canvas, button, part } = setup({ confirmClear: () => answers.shift()! });
      drawLine(canvas);
      button("Clear")!.click();
      await Promise.resolve();
      expect(part(".p2d-notice-box")).toBeNull();
      button("Clear")!.click();
      await vi.waitFor(() => expect(app.drawing.paths).toHaveLength(0));
      expect(part(".p2d-notice-box")).not.toBeNull();
    });

    it("has no notice with `clear: false`, and none is left after destroy", () => {
      expect(setup({ clear: false }).part(".p2d-notice")).toBeNull();
      const { app, canvas, button, root } = setup();
      drawLine(canvas);
      button("Clear")!.click();
      app.destroy();
      expect(root.isConnected).toBe(false);
    });

    it("passes axe with the notice open", async () => {
      const { root, canvas, button } = setup();
      drawLine(canvas);
      button("Clear")!.click();
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  it("disabled stops drawing and every button but the one of the list of shapes", () => {
    const { app, root, canvas, toggle } = setup();
    drawLine(canvas);
    app.disabled = true;
    expect(app.disabled).toBe(true);
    drawLine(canvas);
    expect(app.drawing.paths).toHaveLength(1);
    const enabled = [...root.querySelectorAll<HTMLButtonElement>("button, input, fieldset")].filter(
      (e) => !e.matches(":disabled"),
    );
    expect(enabled).toEqual([toggle(), root.querySelector(".p2d-layers-close")]);
    key(root, { key: "z", ctrlKey: true });
    expect(app.drawing.paths).toHaveLength(1);
    app.disabled = false;
    drawLine(canvas);
    expect(app.drawing.paths).toHaveLength(2);
  });

  describe("storageKey", () => {
    const fakeTimers = () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      later(() => vi.useRealTimers());
    };

    it("saves a moment after a stroke, and the next app on the same key starts from it", () => {
      forget();
      fakeTimers();
      const first = setup({ storageKey: KEY });
      drawLine(first.canvas);
      expect(localStorage.getItem(KEY)).toBeNull();
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(localStorage.getItem(KEY)).toBe(JSON.stringify(first.app.drawing));
      const { width, height } = first.app.drawing;
      first.app.destroy();

      const second = setup({ storageKey: KEY }, 500, 500);
      expect(second.app.drawing.paths).toHaveLength(1);
      expect([second.app.drawing.width, second.app.drawing.height]).toEqual([width, height]);
      expect(second.app.drawing.canUndo).toBe(false);
    });

    it("saves once after strokes in a row, not in the middle of a stroke", () => {
      forget();
      fakeTimers();
      const { canvas } = setup({ storageKey: KEY });
      const setItem = vi.spyOn(Storage.prototype, "setItem");
      later(() => setItem.mockRestore());
      fire(canvas, "pointerdown", [0.2, 0.2]);
      fire(canvas, "pointermove", [0.4, 0.4]);
      fire(canvas, "pointermove", [0.5, 0.6]);
      fire(canvas, "pointerup", [0.5, 0.6]);
      vi.advanceTimersByTime(SAVE_DELAY_MS - 1);
      drawLine(canvas);
      vi.advanceTimersByTime(SAVE_DELAY_MS - 1);
      expect(setItem).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(setItem).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the page is hidden", () => window.dispatchEvent(new PageTransitionEvent("pagehide"))],
      ["the app is destroyed", (app: DrawingApp) => app.destroy()],
    ])("saves at once when %s", (_, leave) => {
      forget();
      fakeTimers();
      const { app, canvas } = setup({ storageKey: KEY });
      drawLine(canvas);
      const saved = JSON.stringify(app.drawing);
      leave(app);
      expect(localStorage.getItem(KEY)).toBe(saved);
    });

    it("removes the key when the drawing has no shape", () => {
      forget();
      fakeTimers();
      const { app, canvas } = setup({ storageKey: KEY });
      drawLine(canvas);
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(localStorage.getItem(KEY)).not.toBeNull();
      app.drawing.clear();
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it.each([
      ["text that is not JSON", "{not json"],
      ["JSON that is not a drawing", '{"schema":1,"shapes":"no"}'],
      ["null", "null"],
    ])("starts blank from a saved drawing that is %s", (_, text) => {
      forget();
      localStorage.setItem(KEY, text);
      const { app, canvas } = setup({ storageKey: KEY });
      expect(app.drawing.paths).toHaveLength(0);
      drawLine(canvas);
      expect(app.drawing.paths).toHaveLength(1);
    });

    it("starts from data, not from the saved drawing, when both are there", () => {
      forget();
      const first = setup({ storageKey: KEY });
      drawLine(first.canvas);
      drawLine(first.canvas);
      first.app.destroy();
      const other = setup({ width: 300, height: 200 });
      drawLine(other.canvas);
      const data = other.app.drawing.toJSON();
      other.app.destroy();

      const { app } = setup({ storageKey: KEY, data });
      expect(app.drawing.paths).toHaveLength(1);
      expect([app.drawing.width, app.drawing.height]).toEqual([300, 200]);
    });
  });

  it("destroy takes everything away: the container is empty again, and the keys do nothing", () => {
    const { container, app, canvas } = setup({ shortcuts: "window" });
    drawLine(canvas);
    const undo = vi.spyOn(app.drawing, "undo");
    key(window, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);

    app.destroy();
    expect(container.childElementCount).toBe(0);
    key(window, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
    app.destroy();
  });

  it("hears the keys in the app only, by default", () => {
    const { app, root, canvas } = setup();
    drawLine(canvas);
    key(document.body, { key: "z", ctrlKey: true });
    expect(app.drawing.paths).toHaveLength(1);
    key(root, { key: "z", ctrlKey: true });
    expect(app.drawing.paths).toHaveLength(0);
  });

  it("takes the focus when you start drawing, so the keys work after a stroke", () => {
    const { root, canvas } = setup();
    expect(root.contains(document.activeElement)).toBe(false);
    drawLine(canvas);
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it("fixes the theme with the theme option", () => {
    expect(setup().root.hasAttribute("data-p2d-theme")).toBe(false);
    expect(setup({ theme: "dark" }).root.dataset.p2dTheme).toBe("dark");
    expect(setup({ theme: "light" }).root.dataset.p2dTheme).toBe("light");
  });

  describe("the CSS", () => {
    const sheetsIn = (root: Document | ShadowRoot) =>
      [...root.adoptedStyleSheets].filter((s) =>
        [...s.cssRules].some((r) => r.cssText.startsWith("@layer path2draw-ui")),
      ).length + root.querySelectorAll("style[data-path2draw-ui]").length;

    it("is put into the page once, also for two apps", () => {
      const a = setup();
      setup();
      expect(sheetsIn(document)).toBe(1);
      expect(getComputedStyle(a.root).display).toBe("flex");
      a.app.destroy();
      expect(sheetsIn(document)).toBe(1);
    });

    it("is put into the shadow root that holds the app, once", () => {
      const host = frame(800);
      const shadow = host.attachShadow({ mode: "open" });
      const container = frame(800, 600, shadow);
      const app = mountDrawingApp(container, {});
      later(() => app.destroy());
      const second = mountDrawingApp(frame(400, 400, shadow), {});
      later(() => second.destroy());
      expect(sheetsIn(shadow)).toBe(1);
      const root = container.querySelector<HTMLElement>(".p2d-app")!;
      expect(getComputedStyle(root).display).toBe("flex");
      expect(getComputedStyle(root.querySelector(".p2d-toolbar")!).flexDirection).toBe("column");
    });

    it("works on a page whose Content Security Policy is style-src 'self'", async () => {
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px;border:0";
      iframe.srcdoc =
        '<!doctype html><meta http-equiv="Content-Security-Policy" content="style-src \'self\'"><body><div id="app"></div></body>';
      const loaded = new Promise((r) => iframe.addEventListener("load", r, { once: true }));
      document.body.append(iframe);
      later(() => iframe.remove());
      await loaded;
      const doc = iframe.contentDocument!;
      const blocked = doc.createElement("style");
      blocked.textContent = "body { display: flex }";
      doc.head.append(blocked);
      expect(iframe.contentWindow!.getComputedStyle(doc.body).display).toBe("block");
      const container = doc.querySelector<HTMLElement>("#app")!;
      container.style.height = "500px";
      const app = mountDrawingApp(container, {});
      later(() => app.destroy());
      const root = container.querySelector<HTMLElement>(".p2d-app")!;
      expect(iframe.contentWindow!.getComputedStyle(root).display).toBe("flex");
      expect(root.querySelector("canvas")!.getBoundingClientRect().height).toBeGreaterThan(100);

      await new Promise((r) => setTimeout(r, 20));
      const violations: SecurityPolicyViolationEvent[] = [];
      const onViolation = (event: SecurityPolicyViolationEvent) => violations.push(event);
      doc.addEventListener("securitypolicyviolation", onViolation);
      later(() => doc.removeEventListener("securitypolicyviolation", onViolation));
      const shape = app.drawing.add("M20 20L100 100", { strokeStyle: "#000", lineWidth: 2 });
      app.drawing.select(shape);
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "]", bubbles: true, cancelable: true }),
      );
      await new Promise((r) => setTimeout(r, 50));
      expect(violations).toEqual([]);
    });
  });

  describe.runIf(server.browser === "chromium")("in forced colors (Windows high contrast)", () => {
    const emulate = (value: "active" | "none") =>
      cdp().send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value }] });

    it("tells the tool, the color, and the width that are picked from the others", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { root } = setup({}, 1000);
      const style = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
      const tools = [...root.querySelectorAll(".p2d-tool-face")].map(
        (el) => `${style(el).backgroundColor}|${style(el).color}`,
      );
      expect(tools[0]).not.toBe(tools[1]);
      const chips = [...root.querySelectorAll(".p2d-palette .p2d-chip-face")];
      const swatches = chips.map((el) => style(el, "::before").backgroundImage);
      expect(new Set(swatches).size).toBe(swatches.length);
      expect(style(chips[0] as Element).outlineStyle).toBe("solid");
      expect(style(chips[1] as Element).outlineStyle).toBe("none");
      const width = root.querySelector(".p2d-widths .p2d-chip-face") as Element;
      expect(style(width, "::before").backgroundColor).not.toBe(style(width).backgroundColor);
    });

    it("marks the button of the list of shapes while the list is open", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { toggle } = setup({}, 1000);
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
      expect(getComputedStyle(toggle()).outlineStyle).toBe("solid");
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(getComputedStyle(toggle()).outlineStyle).toBe("none");
    });
  });

  describe.runIf(server.browser === "chromium")("under a mouse", () => {
    it("changes the background of a button and of a tool that is not picked under the pointer", async () => {
      const { root, canvas, button } = setup({}, 1000);
      drawLine(canvas);
      const clear = button("Clear")!;
      const line = [...root.querySelectorAll(".p2d-tool")][1] as HTMLElement;
      const face = line.querySelector(".p2d-tool-face")!;
      const before = [
        getComputedStyle(clear).backgroundColor,
        getComputedStyle(face).backgroundColor,
      ];
      await userEvent.hover(clear);
      expect(getComputedStyle(clear).backgroundColor).not.toBe(before[0]);
      await userEvent.hover(line);
      expect(getComputedStyle(face).backgroundColor).not.toBe(before[1]);
      expect(getComputedStyle(clear).backgroundColor).toBe(before[0]);
    });
  });

  describe("layout", () => {
    const layoutOf = (width: number) => {
      const { part, toggle, side } = setup({}, width);
      const toolbar = getComputedStyle(part(".p2d-toolbar")!);
      return {
        tools: toolbar.flexDirection,
        side: getComputedStyle(side()).position,
        open: toggle().getAttribute("aria-expanded"),
        sideShown: side().checkVisibility(),
      };
    };

    it("puts the tools on the left and the layers on the right from 640px", () => {
      expect(layoutOf(640)).toEqual({
        tools: "column",
        side: "static",
        open: "true",
        sideShown: true,
      });
    });

    it("puts the tools under the canvas and closes the layers below 640px", () => {
      expect(layoutOf(639)).toEqual({
        tools: "row",
        side: "absolute",
        open: "false",
        sideShown: false,
      });
    });

    it("follows the width of its container, not the width of the window", async () => {
      const { container, part, toggle } = setup({}, 900);
      const tools = () => getComputedStyle(part(".p2d-toolbar")!).flexDirection;
      expect(tools()).toBe("column");
      container.style.width = "400px";
      await frames();
      expect(tools()).toBe("row");
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
    });

    it("scrolls the tools sideways on a narrow phone, and nothing reaches past the app", () => {
      const { root, part } = setup({}, 320, 640);
      const toolbar = part(".p2d-toolbar")!;
      expect(getComputedStyle(toolbar).overflowX).toBe("auto");
      const right = root.getBoundingClientRect().right;
      for (const element of root.querySelectorAll(
        ".p2d-app-frame > *, fieldset, .p2d-history, .p2d-export",
      )) {
        expect(element.getBoundingClientRect().right, element.className).toBeLessThanOrEqual(
          right + 0.5,
        );
      }
    });

    for (const labels of ["en", "ja"] as const) {
      it(`fits the tools in a 328px app, each name inside its button (${labels})`, () => {
        const { root, part } = setup({ lang: labels }, 328, 640);
        const toolbar = part(".p2d-toolbar")!;
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
        for (const face of root.querySelectorAll<HTMLElement>(".p2d-tool-face")) {
          const name = face.querySelector(".p2d-tool-label")!.getBoundingClientRect();
          const button = face.getBoundingClientRect();
          expect(name.left, face.textContent!).toBeGreaterThanOrEqual(button.left);
          expect(name.right, face.textContent!).toBeLessThanOrEqual(button.right);
        }
      });
    }

    it("on a wide app with paintPopover: false, the colors and the widths are one column each, as wide as the tools", () => {
      const { root } = setup({ paintPopover: false }, 1000);
      const boxes = (selector: string) =>
        [...root.querySelectorAll<HTMLElement>(selector)].map((e) => e.getBoundingClientRect());
      const tools = boxes(".p2d-tool-face");
      const colors = boxes(".p2d-palette .p2d-chip-face");
      const widths = boxes(".p2d-widths .p2d-chip-face");
      const center = (box: DOMRect) => box.left + box.width / 2;
      for (const box of [...colors, ...widths]) {
        expect(center(box)).toBeCloseTo(center(tools[0] as DOMRect), 0);
      }
      for (const box of widths) expect(box.width).toBeCloseTo((tools[0] as DOMRect).width, 0);
    });

    describe("the tools on a phone", () => {
      const rowsOf = (root: HTMLElement) => {
        const faces = [...root.querySelectorAll(".p2d-tool-face")].filter((face) =>
          face.checkVisibility(),
        );
        return new Set(faces.map((face) => Math.round(face.getBoundingClientRect().top))).size;
      };

      it("are in one row at the usual text size", () => {
        const { root, part } = setup({}, 390, 700);
        const toolbar = part(".p2d-app-tools .p2d-toolbar") as HTMLElement;
        expect(rowsOf(root)).toBe(1);
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
      });

      it("wrap onto a second row, none cut off, when the text is 200%", async () => {
        const html = document.documentElement;
        html.style.fontSize = "200%";
        later(() => html.style.removeProperty("font-size"));
        const { root, part } = setup({}, 390, 700);
        await frames();
        const toolbar = part(".p2d-app-tools .p2d-toolbar") as HTMLElement;
        expect(rowsOf(root)).toBeGreaterThan(1);
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
        const app = root.getBoundingClientRect();
        for (const face of root.querySelectorAll(".p2d-tool-face")) {
          const box = face.getBoundingClientRect();
          expect(box.left).toBeGreaterThanOrEqual(app.left - 0.5);
          expect(box.right).toBeLessThanOrEqual(app.right + 0.5);
        }
      });
    });

    it("puts the paper on a desk of its own color, so a drawing of another shape shows its edges", () => {
      const { root, part } = setup({ width: 300, height: 600 }, 1000, 600);
      const stage = getComputedStyle(part(".p2d-app-stage")!).backgroundColor;
      const page = getComputedStyle(root).backgroundColor;
      expect(stage).not.toBe(page);
      expect(getComputedStyle(part(".p2d-app-canvas")!).boxShadow).not.toBe("none");
    });
  });

  describe("the sheet of layers on a phone", () => {
    it("opens and closes with the button, which says so with aria-expanded and aria-controls", () => {
      const { toggle, side } = setup({}, 390, 700);
      expect(toggle().getAttribute("aria-controls")).toBe(side().id);
      expect(toggle().getAttribute("aria-label")).toBe("Layers");
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
      expect(side().checkVisibility()).toBe(true);
      expect(getComputedStyle(side()).position).toBe("absolute");
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(side().checkVisibility()).toBe(false);
    });

    it("closes with Escape and gives the focus back to the button", () => {
      const { app, canvas, toggle, side } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      const row = side().querySelector<HTMLElement>(".p2d-layer-row")!;
      row.focus();
      const event = key(row, { key: "Escape" });
      expect(event.defaultPrevented).toBe(true);
      expect(side().checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(toggle());
      expect(app.drawing.paths).toHaveLength(1);
    });

    it("has a close button in the title, named Close, and a dark scrim behind the sheet", () => {
      const { root, part, toggle, side } = setup({}, 390, 700);
      const close = () => part(".p2d-layers-close") as HTMLButtonElement;
      const scrim = () => part(".p2d-app-scrim") as HTMLElement;
      expect(scrim().checkVisibility()).toBe(false);
      toggle().click();
      expect(close().getAttribute("aria-label")).toBe("Close");
      expect(side().contains(close())).toBe(true);
      expect(close().parentElement).toBe(part(".p2d-layers-head"));
      expect(close().checkVisibility()).toBe(true);
      expect(scrim().checkVisibility()).toBe(true);
      expect(getComputedStyle(scrim()).backgroundColor).toMatch(/^rgba\(0, 0, 0, 0\.\d+\)$/);
      const sheet = side().getBoundingClientRect();
      const dim = scrim().getBoundingClientRect();
      expect(dim.top).toBeLessThanOrEqual(root.getBoundingClientRect().top);
      expect(dim.bottom).toBeGreaterThanOrEqual(sheet.bottom);
    });

    it("closes with the close button and gives the focus back to the button that opened it", () => {
      const { toggle, part, side } = setup({}, 390, 700);
      toggle().click();
      const close = part(".p2d-layers-close") as HTMLButtonElement;
      close.focus();
      close.click();
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(side().checkVisibility()).toBe(false);
      expect((part(".p2d-app-scrim") as HTMLElement).checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(toggle());
    });

    it("closes when the scrim is pressed, and gives the focus back to the button", async () => {
      const { app, canvas, toggle, side, part } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      const scrim = part(".p2d-app-scrim") as HTMLElement;
      const box = scrim.getBoundingClientRect();
      await userEvent.click(scrim, { position: { x: box.width / 2, y: 20 } });
      expect(side().checkVisibility()).toBe(false);
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(toggle());
      expect(app.drawing.paths).toHaveLength(1);
    });

    it("keeps the sheet on a tap of the sheet itself, and says Close in Japanese", async () => {
      const { toggle, side, part } = setup({ lang: "ja" }, 390, 700);
      toggle().click();
      await userEvent.click(side().querySelector(".p2d-layers-title")!);
      expect(side().checkVisibility()).toBe(true);
      expect(part(".p2d-layers-close")?.getAttribute("aria-label")).toBe("閉じる");
    });

    describe("is a dialog while it is open", () => {
      const behind = (root: HTMLElement) =>
        [...root.querySelector(".p2d-app-frame")!.children].filter(
          (part) => !part.matches(".p2d-app-side, .p2d-app-scrim"),
        );

      it("has the role, the name of the list, and the focus on its close button; the rest of the app is inert", () => {
        const { root, toggle, side } = setup({}, 390, 700);
        expect(side().hasAttribute("role")).toBe(false);
        expect(behind(root).some((part) => part.hasAttribute("inert"))).toBe(false);
        toggle().click();
        expect(side().getAttribute("role")).toBe("dialog");
        expect(side().getAttribute("aria-modal")).toBe("true");
        const title = document.getElementById(side().getAttribute("aria-labelledby")!);
        expect(title?.textContent).toBe("Layers");
        expect(side().contains(title)).toBe(true);
        expect(document.activeElement).toBe(side().querySelector(".p2d-layers-close"));
        expect(behind(root).length).toBeGreaterThan(2);
        expect(behind(root).every((part) => part.hasAttribute("inert"))).toBe(true);
        expect(side().hasAttribute("inert")).toBe(false);
        expect(root.querySelector(".p2d-app-scrim")?.hasAttribute("inert")).toBe(false);
      });

      it("is a plain dialog no more once it is closed: no role, nothing inert, the focus on the button", () => {
        const { root, toggle, side, part } = setup({}, 390, 700);
        toggle().click();
        (part(".p2d-layers-close") as HTMLButtonElement).click();
        for (const name of ["role", "aria-modal", "aria-labelledby"]) {
          expect(side().hasAttribute(name)).toBe(false);
        }
        expect(behind(root).some((p) => p.hasAttribute("inert"))).toBe(false);
        expect(document.activeElement).toBe(toggle());
      });

      it("goes round in the sheet with Tab and Shift+Tab, and does not reach the page", async () => {
        const { app, canvas, container, toggle, side } = setup({}, 390, 700);
        drawLine(canvas);
        const after = document.createElement("button");
        container.after(after);
        later(() => after.remove());
        toggle().click();
        const close = side().querySelector<HTMLElement>(".p2d-layers-close")!;
        const names = [close];
        for (let i = 0; i < 4; i++) {
          await userEvent.tab();
          names.push(document.activeElement as HTMLElement);
        }
        expect(names.every((el) => side().contains(el))).toBe(true);
        expect(names[1]).toBe(side().querySelector(".p2d-layer-row"));
        expect(names[4]?.getAttribute("aria-label")).toBe("Delete");
        await userEvent.tab();
        expect(document.activeElement).toBe(close);
        await userEvent.tab({ shift: true });
        expect(document.activeElement).toBe(names[4]);
        await userEvent.tab({ shift: true });
        expect(document.activeElement).toBe(names[3]);
        expect(app.drawing.paths).toHaveLength(1);
        expect(document.activeElement).not.toBe(after);
      });

      it("is the column it was beside the canvas: no role, nothing inert, and the focus stays where it was", () => {
        const { root, toggle, side } = setup({}, 1000);
        expect(side().hasAttribute("role")).toBe(false);
        toggle().focus();
        toggle().click();
        toggle().click();
        expect(side().hasAttribute("role")).toBe(false);
        expect(behind(root).some((part) => part.hasAttribute("inert"))).toBe(false);
        expect(document.activeElement).toBe(toggle());
      });

      it("turns into the column, with nothing inert, when the app grows wide with the sheet open", async () => {
        const { container, root, toggle, side } = setup({}, 390, 700);
        toggle().click();
        container.style.width = "1000px";
        await frames();
        await frames();
        expect(side().checkVisibility()).toBe(true);
        expect(side().hasAttribute("role")).toBe(false);
        expect(behind(root).some((part) => part.hasAttribute("inert"))).toBe(false);
      });
    });

    it("has no scrim and no close button to see when the column of layers is beside the canvas", () => {
      const { part, toggle } = setup({}, 1000);
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
      expect((part(".p2d-layers-close") as HTMLElement).checkVisibility()).toBe(false);
      expect((part(".p2d-app-scrim") as HTMLElement).checkVisibility()).toBe(false);
    });

    it("names the shapes by their kind", () => {
      const { app, canvas, part } = setup({}, 1000);
      drawLine(canvas);
      app.drawing.add("M10 10L100 100", { strokeStyle: "#000" });
      const names = () =>
        [...part(".p2d-layers")!.querySelectorAll(".p2d-layer-name")].map((n) => n.textContent);
      expect(names()).toEqual(["Line", "Pen"]);
    });

    it("leaves Escape to the drawing when the focus is not in the sheet", () => {
      const { app, root, canvas, toggle } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      app.drawing.select(app.drawing.paths[0] as Path2D);
      key(root, { key: "Escape" });
      expect(app.drawing.selected).toBeNull();
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
    });

    it("shows the details of the selected shape in the sheet, and Escape in its path data keeps the sheet open", async () => {
      const { app, canvas, toggle, side } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      app.drawing.select(app.drawing.paths[0] as Path2D);
      const inspector = side().querySelector<HTMLElement>(".p2d-inspector")!;
      expect(inspector.checkVisibility()).toBe(true);
      const details = inspector.querySelector<HTMLDetailsElement>('details[data-section="path"]')!;
      details.open = true;
      const textarea = details.querySelector("textarea")!;
      const shown = textarea.value;
      textarea.focus();
      await userEvent.type(textarea, " L1 x");
      const event = key(textarea, { key: "Escape" });
      expect(event.defaultPrevented).toBe(true);
      expect(textarea.value).toBe(shown);
      expect(side().checkVisibility()).toBe(true);
      expect(app.drawing.selected).toBe(app.drawing.paths[0]);
    });

    it("scrolls the whole sheet, so the details come after the list", () => {
      const { app, toggle, side } = setup({}, 390, 700);
      for (let i = 0; i < 8; i++) app.drawing.add(`M${i} 0L${i} 50`, { strokeStyle: "#000" });
      toggle().click();
      app.drawing.select(app.drawing.paths[0] as Path2D);
      const layers = side().querySelector<HTMLElement>(".p2d-layers")!;
      expect(layers.scrollHeight).toBeGreaterThan(layers.clientHeight);
      const list = side().querySelector<HTMLElement>(".p2d-layer-list")!;
      expect(list.scrollHeight).toBe(list.clientHeight);
      const inspector = side().querySelector<HTMLElement>(".p2d-inspector")!;
      expect(inspector.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        list.getBoundingClientRect().bottom - 0.5,
      );
    });

    it("inspector: false leaves out the details, and layers: false the whole list", () => {
      const { app, canvas, part } = setup({ inspector: false }, 1000);
      drawLine(canvas);
      app.drawing.select(app.drawing.paths[0] as Path2D);
      expect(part(".p2d-layers")).not.toBeNull();
      expect(part(".p2d-inspector")).toBeNull();
      const without = setup({ layers: false, inspector: true }, 1000);
      expect(without.part(".p2d-inspector")).toBeNull();
    });

    it("on a wide app, the button closes and opens the column of layers, and Escape leaves it open", () => {
      const { toggle, side } = setup({}, 1000);
      toggle().click();
      expect(side().checkVisibility()).toBe(false);
      toggle().click();
      expect(side().checkVisibility()).toBe(true);
      side().focus();
      key(side(), { key: "Escape" });
      expect(side().checkVisibility()).toBe(true);
    });
  });

  describe("axe-core finds no violation", () => {
    for (const theme of ["light", "dark"] as const) {
      it(`wide, ${theme}`, async () => {
        const { app, root, canvas } = setup({ theme }, 1000);
        drawLine(canvas);
        app.drawing.select(app.drawing.paths[0] as Path2D);
        expect(await axeViolations(root)).toEqual([]);
      });

      for (const labels of ["en", "ja"] as const) {
        for (const width of [1000, 390]) {
          it(`with the details of a shape, its style details and its path data open,${width}px, ${theme}, ${labels}`, async () => {
            const { app, root, canvas, toggle } = setup({ theme, lang: labels }, width, 700);
            drawLine(canvas);
            if (width < 640) toggle().click();
            app.drawing.select(app.drawing.paths[0] as Path2D);
            for (const details of root.querySelectorAll(".p2d-inspector details")) {
              (details as HTMLDetailsElement).open = true;
            }
            expect(await axeViolations(root)).toEqual([]);
          });
        }
      }

      it(`narrow with the sheet open, ${theme}`, async () => {
        const { root, canvas, toggle } = setup({ theme }, 390, 700);
        drawLine(canvas);
        toggle().click();
        expect(await axeViolations(root)).toEqual([]);
      });

      it(`with parts turned off and disabled, ${theme}`, async () => {
        const { app, root, canvas } = setup(
          { theme, tools: ["pen", "eraser"], colors: false, undo: false, export: ["png"] },
          390,
          700,
        );
        drawLine(canvas);
        app.disabled = true;
        expect(await axeViolations(root)).toEqual([]);
      });
    }

    it("empty, with the hint", async () => {
      const { root } = setup({}, 390, 700);
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  describe("dynamic theme, tool control, eager validation, and SVG DOM icons", () => {
    it("switches theme and tool dynamically and keeps DOM and toolbar in sync", () => {
      const { app, root } = setup({ theme: "light" });
      expect(app.theme).toBe("light");
      expect(root.dataset.p2dTheme).toBe("light");

      app.theme = "dark";
      expect(app.theme).toBe("dark");
      expect(root.dataset.p2dTheme).toBe("dark");

      app.theme = "auto";
      expect(app.theme).toBe("auto");
      expect(root.dataset.p2dTheme).toBeUndefined();

      expect(() => {
        app.theme = "sepia" as never;
      }).toThrow(TypeError);

      expect(app.tool).toBe("pen");
      app.tool = "eraser";
      expect(app.tool).toBe("eraser");
      const checked = root.querySelector<HTMLInputElement>(".p2d-toolbar input:checked");
      expect(checked?.value).toBe("eraser");

      expect(() => {
        app.tool = "missing";
      }).toThrow(TypeError);
      try {
        app.tool = "missing";
      } catch (error) {
        expect((error as Error).message).not.toContain("createEditor");
      }
    });

    it("validates options eagerly without leaving DOM in the container", () => {
      const container = frame(800, 600);
      for (const bad of [
        { theme: "sepia" as never },
        { lang: "fr" as never },
        { fit: "fill" as never },
        { shortcuts: "document" as never },
        { export: ["gif"] as never },
        { tool: "nonexistent" },
        { width: "400" as never },
        { lineWidths: "bad" as never },
        { fill: 123 as never },
      ]) {
        expect(() => mountDrawingApp(container, bad), JSON.stringify(bad)).toThrow(TypeError);
      }
      for (const bad of [
        { width: -10 },
        { height: 0 },
        { lineWidth: 0 },
        { lineWidths: [2, 0] },
        { color: "a".repeat(201) },
        { fill: "a".repeat(201) },
      ]) {
        expect(() => mountDrawingApp(container, bad), JSON.stringify(bad)).toThrow(RangeError);
      }
      expect(container.childElementCount).toBe(0);
    });

    it("renders built-in icons and custom () => SVGElement icons as SVG DOM elements", () => {
      const marker: AppTool = {
        id: "marker",
        paints: true,
        selects: false,
        icon: () => {
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("data-custom-icon", "true");
          return svg;
        },
        label: "Marker",
        make: () => penTool({ lineWidth: 16 }),
      };
      const { root } = setup({ tools: ["pen", marker] });
      const svgs = root.querySelectorAll(".p2d-icon svg");
      expect(svgs.length).toBeGreaterThan(0);
      expect(root.querySelector('svg[data-custom-icon="true"]')).not.toBeNull();
    });

    it("cleans up DOM, listeners, and ResizeObservers if initialization throws mid-mount", () => {
      const container = frame(800, 600);
      let activeObservers = 0;
      const RealResizeObserver = globalThis.ResizeObserver;
      globalThis.ResizeObserver = class extends RealResizeObserver {
        override observe(target: Element, options?: ResizeObserverOptions): void {
          activeObservers += 1;
          super.observe(target, options);
        }
        override disconnect(): void {
          activeObservers -= 1;
          super.disconnect();
        }
      };
      try {
        const broken: AppTool = {
          id: "broken",
          paints: true,
          selects: false,
          icon: () => {
            throw new Error("icon failed");
          },
          label: "Broken",
          make: () => penTool(),
        };
        expect(() => mountDrawingApp(container, { tools: ["pen", broken] })).toThrow("icon failed");
        expect(container.childElementCount).toBe(0);
        expect(activeObservers).toBe(0);

        expect(() => mountDrawingApp(container, { data: { schema: 99 } as never })).toThrow();
        expect(container.childElementCount).toBe(0);
        expect(activeObservers).toBe(0);
      } finally {
        globalThis.ResizeObserver = RealResizeObserver;
      }
    });

    it("mounts once without calling AppTool.make or ResizeObserver twice when width/height are omitted", () => {
      const container = frame(800, 600);
      let observeCalls = 0;
      const RealResizeObserver = globalThis.ResizeObserver;
      globalThis.ResizeObserver = class extends RealResizeObserver {
        override observe(target: Element, options?: ResizeObserverOptions): void {
          observeCalls += 1;
          super.observe(target, options);
        }
      };
      try {
        const make = vi.fn(() => penTool());
        const app = mountDrawingApp(container, {
          tools: [{ id: "pen", make }, "eraser"],
        });
        later(() => app.destroy());
        expect(make).toHaveBeenCalledTimes(1);
        expect(observeCalls).toBe(3);
      } finally {
        globalThis.ResizeObserver = RealResizeObserver;
      }
    });

    it("applies initial fill option on both immediate and deferred drawings for shapes and closed polylines", () => {
      const immediate = setup({ width: 400, height: 400, fill: "#1c7ed6", tool: "rect" });
      expect(immediate.app.drawing.fill).toBe("#1c7ed6");
      drawLine(immediate.canvas);
      expect(
        immediate.app.drawing.get(immediate.app.drawing.paths[0] as Path2D)?.style.fillStyle,
      ).toBe("#1c7ed6");

      const deferred = setup({ fill: "#2f9e44", tool: "roundRect" });
      expect(deferred.app.drawing.fill).toBe("#2f9e44");
      drawLine(deferred.canvas);
      expect(
        deferred.app.drawing.get(deferred.app.drawing.paths[0] as Path2D)?.style.fillStyle,
      ).toBe("#2f9e44");

      deferred.app.tool = "ellipse";
      drawLine(deferred.canvas);
      expect(
        deferred.app.drawing.get(deferred.app.drawing.paths[1] as Path2D)?.style.fillStyle,
      ).toBe("#2f9e44");

      deferred.app.tool = "line";
      fire(deferred.canvas, "pointerdown", [0.2, 0.2]);
      fire(deferred.canvas, "pointerup", [0.5, 0.2]);
      fire(deferred.canvas, "pointerdown", [0.5, 0.5]);
      fire(deferred.canvas, "pointerup", [0.5, 0.5]);
      fire(deferred.canvas, "pointerdown", [0.2, 0.2]);
      fire(deferred.canvas, "pointerup", [0.2, 0.2]);
      expect(
        deferred.app.drawing.get(deferred.app.drawing.paths[2] as Path2D)?.style.fillStyle,
      ).toBe("#2f9e44");
    });
  });
});

describe("the slots in the app", () => {
  it("gives a tool of the app a button of its own again with group: undefined", () => {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:640px";
    document.body.append(container);
    const app = mountDrawingApp(container, {
      tools: ["pen", "eraser", "partEraser", "move", { id: "edit", group: undefined }],
    });
    later(() => {
      app.destroy();
      container.remove();
    });
    const shown = [...container.querySelectorAll<HTMLElement>(".p2d-tool")]
      .filter((tool) => tool.checkVisibility())
      .map((tool) => tool.dataset.tool);
    expect(shown).toEqual(["pen", "eraser", "move", "edit"]);
    expect(
      [...container.querySelectorAll(".p2d-tool-more")].map((more) =>
        more.getAttribute("aria-label"),
      ),
    ).toEqual(["More erasers"]);
  });
});

describe("the slot of the shapes in the app", () => {
  function mount(width = 1000) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:640px`;
    document.body.append(container);
    const app = mountDrawingApp(container);
    later(() => {
      app.destroy();
      container.remove();
    });
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {};
    return { app, container, canvas };
  }

  const press = (canvas: HTMLElement, key: string, shiftKey = false) =>
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }));

  it("shows five radio buttons, the face follows the keys o, Shift+R and r, and the ellipse draws", async () => {
    const { app, container, canvas } = mount();
    const shown = () =>
      [...container.querySelectorAll<HTMLElement>(".p2d-tool")]
        .filter((tool) => tool.checkVisibility())
        .map((tool) => tool.dataset.tool);
    expect(shown()).toHaveLength(5);

    press(canvas, "o");
    expect(shown()).toContain("ellipse");
    press(canvas, "R", true);
    expect(shown()).toContain("roundRect");
    press(canvas, "r");
    expect(shown()).toContain("rect");

    await userEvent.click(container.querySelector<HTMLElement>(".p2d-tool-more")!);
    await userEvent.click(
      container.querySelector<HTMLElement>('.p2d-tool-menu [value="ellipse"]')!,
    );
    expect(shown()).toContain("ellipse");
    const rect = canvas.getBoundingClientRect();
    const fire = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: rect.left + rect.width * x,
          clientY: rect.top + rect.height * y,
        }),
      );
    fire("pointerdown", 0.2, 0.2);
    fire("pointermove", 0.5, 0.4);
    fire("pointerup", 0.6, 0.5);
    expect(app.drawing.paths).toHaveLength(1);
    const [shape] = Object.values(
      (app.drawing.toJSON() as unknown as { shapes: Record<string, { d: string }> }).shapes,
    );
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MAAZ");
  });

  it("opens the menu on a phone, with the items as tall as a finger and inside the screen", async () => {
    const { container } = mount(390);
    const more = container.querySelector<HTMLElement>(".p2d-tool-more")!;
    await userEvent.click(more);
    const menu = container.querySelector<HTMLElement>(".p2d-tool-menu")!;
    expect(menu.matches(":popover-open")).toBe(true);
    const at = menu.getBoundingClientRect();
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.right).toBeLessThanOrEqual(innerWidth);
    expect(at.top).toBeGreaterThanOrEqual(0);
    expect(at.bottom).toBeLessThanOrEqual(innerHeight);
    for (const item of menu.querySelectorAll("button")) {
      expect(item.getBoundingClientRect().height).toBeGreaterThanOrEqual(32);
    }
    expect(more.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
  });
});

const shapesOf = (data: unknown) =>
  Object.values((data as { shapes: Record<string, { d: string }> }).shapes);

type XY = readonly [number, number];
const A: XY = [0.15, 0.2];
const B: XY = [0.45, 0.25];
const C: XY = [0.7, 0.6];
const D: XY = [0.3, 0.8];

describe("the line tool of the app", () => {
  function mount(tools?: DrawingAppOptions["tools"]) {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(container);
    const app = mountDrawingApp(container, { tools: tools as never });
    later(() => {
      app.destroy();
      container.remove();
    });
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const box = canvas.getBoundingClientRect();
    const fire = (type: string, [x, y]: XY) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: box.left + box.width * x,
          clientY: box.top + box.height * y,
        }),
      );
    const click = (at: XY) => {
      fire("pointerdown", at);
      fire("pointerup", at);
    };
    const drag = (from: XY, to: XY) => {
      fire("pointerdown", from);
      fire("pointermove", to);
      fire("pointerup", to);
    };
    const key = (target: EventTarget, name: string) => {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    const names = () =>
      [...container.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);
    const commands = () =>
      shapesOf(app.drawing.toJSON()).map((shape) => shape.d.replace(/[^a-z]/gi, ""));
    key(canvas, "l");
    return { app, canvas, container, click, drag, key, names, commands };
  }

  it("extends one path with each press and release, and names it Line", () => {
    const { app, click, commands, names } = mount();
    click(A);
    click(B);
    click(C);
    expect(app.drawing.paths).toHaveLength(1);
    expect(commands()).toEqual(["MLL"]);
    expect(names()).toEqual(["Line"]);
  });

  it("goes back one point for each undo", () => {
    const { app, click, commands } = mount();
    click(A);
    click(B);
    click(C);
    app.drawing.undo();
    expect(commands()).toEqual(["ML"]);
    app.drawing.undo();
    app.drawing.undo();
    expect(app.drawing.paths).toHaveLength(0);
  });

  it("ends the line with a double press, Enter or Escape, and the next press starts another", () => {
    const { app, canvas, click, key, names } = mount();
    click(A);
    click(B);
    click(B); // a double press at the last point
    click(C);
    expect(app.drawing.paths).toHaveLength(2);

    expect(key(canvas, "Enter").defaultPrevented).toBe(true);
    click(D);
    expect(app.drawing.paths).toHaveLength(3);

    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    click(A);
    expect(app.drawing.paths).toHaveLength(4);
    expect(names()).toEqual(["Line 4", "Line 3", "Line 2", "Line 1"]);
  });

  it("closes the line when it is let go at the first point", () => {
    const { app, click, commands } = mount();
    click(A);
    click(B);
    click(C);
    click(A);
    expect(commands()).toEqual(["MLLZ"]);
    click(D);
    expect(app.drawing.paths).toHaveLength(2);
  });

  it("starts a new line when you switch to another tool and back", () => {
    const { app, canvas, click, key } = mount();
    click(A);
    click(B);
    key(canvas, "p");
    key(canvas, "l");
    click(C);
    expect(app.drawing.paths).toHaveLength(2);
  });

  it("leaves Enter to a button that has the focus", () => {
    const { app, click, container, key } = mount();
    click(A);
    click(B);
    const button = container.querySelector<HTMLElement>("button")!;
    expect(key(button, "Enter").defaultPrevented).toBe(false);
    click(C);
    expect(app.drawing.paths).toHaveLength(1);
  });

  it("ends the line with Escape while a shape is selected, as the other tools clear the selection", () => {
    const { app, canvas, click, key } = mount();
    click(A);
    click(B);
    app.drawing.select(app.drawing.paths[0] as Path2D);
    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    click(C);
    expect(app.drawing.paths).toHaveLength(2);

    key(canvas, "v");
    app.drawing.select(app.drawing.paths[0] as Path2D);
    expect(app.drawing.selected).not.toBeNull();
    key(canvas, "Escape");
    expect(app.drawing.selected).toBeNull();
  });

  it("does not take Escape when there is no line to end, so a dialog can close", () => {
    const { canvas, click, key } = mount();
    expect(key(canvas, "Escape").defaultPrevented).toBe(false);
    click(A);
    click(B);
    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    expect(key(canvas, "Escape").defaultPrevented).toBe(false);
  });

  it("still draws one line at a time with an AppTool of lineTool", () => {
    const { app, drag } = mount([{ id: "line", make: () => lineTool() }]);
    drag(A, B);
    drag(C, D);
    expect(app.drawing.paths).toHaveLength(2);
  });
});

describe("customLineWidth of mountDrawingApp", () => {
  function app(options: DrawingAppOptions = {}) {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:640px";
    document.body.append(container);
    const mounted = mountDrawingApp(container, options);
    later(() => {
      mounted.destroy();
      container.remove();
    });
    const part = <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector);
    return { app: mounted, part };
  }

  it("is on by default, in the panel of the colors and the widths, and the button shows the width picked", () => {
    const { app: mounted, part } = app();
    const slider = part<HTMLInputElement>(".p2d-paint-panel .p2d-widths input[type=range]")!;
    expect(slider.getAttribute("aria-label")).toBe("Custom width");

    slider.value = "23";
    slider.dispatchEvent(new Event("input", { bubbles: true }));

    expect(mounted.drawing.lineWidth).toBe(23);
    expect(part(".p2d-paint-bar")?.style.getPropertyValue("--p2d-line")).toBe("23");
  });

  it("false leaves the slider out, and so does lineWidths: false", () => {
    expect(app({ customLineWidth: false }).part(".p2d-widths input[type=range]")).toBeNull();
    expect(app({ customLineWidth: false }).part(".p2d-widths")).not.toBeNull();
    expect(app({ lineWidths: false }).part(".p2d-widths input[type=range]")).toBeNull();
  });

  it("fits the column of the tools when paintPopover: false lays the widths out by them", () => {
    const { part } = app({ paintPopover: false });
    const tool = part(".p2d-tool-face")!.getBoundingClientRect();
    const slider = part(".p2d-widths input[type=range]")!.getBoundingClientRect();
    expect(slider.width).toBeGreaterThan(40);
    expect(slider.left).toBeGreaterThanOrEqual(tool.left - 3);
    expect(slider.right).toBeLessThanOrEqual(tool.right + 3);
  });

  it("has the name of the language, and the one of labels", () => {
    expect(
      app({ lang: "ja" }).part(".p2d-widths input[type=range]")?.getAttribute("aria-label"),
    ).toBe("太さを選ぶ");
    expect(
      app({ labels: { customLineWidth: "Any width" } })
        .part(".p2d-widths input[type=range]")
        ?.getAttribute("aria-label"),
    ).toBe("Any width");
  });
});

describe("mountDrawingApp with backgroundImage", () => {
  const WIDTH = 1440;
  const HEIGHT = 900;
  const CELL = 90;
  const WHITE = [255, 255, 255, 255];
  const BEND = [576, 270] as const;

  const cellColor = (x: number, y: number) => [
    Math.floor(x / CELL) * 15,
    Math.floor(y / CELL) * 25,
    200,
    255,
  ];

  function picture(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    for (let y = 0; y < HEIGHT; y += CELL) {
      for (let x = 0; x < WIDTH; x += CELL) {
        const [r, g, b] = cellColor(x, y);
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(x, y, CELL, CELL);
      }
    }
    ctx.clearRect(0, 0, CELL, CELL);
    return canvas;
  }

  async function loadedImage(): Promise<HTMLImageElement> {
    const image = new Image();
    image.src = picture().toDataURL();
    await image.decode();
    return image;
  }

  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  function frame(): HTMLElement {
    const element = document.createElement("div");
    element.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(element);
    later(() => element.remove());
    return element;
  }

  async function setup(options: DrawingAppOptions) {
    const container = frame();
    const app = mountDrawingApp(container, options);
    later(() => app.destroy());
    const { drawing } = app;
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const box = () => canvas.getBoundingClientRect();
    const clientOf = (x: number, y: number) => {
      const b = box();
      return {
        clientX: b.left + (x * b.width) / drawing.width,
        clientY: b.top + (y * b.height) / drawing.height,
      };
    };
    const pixelAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const b = box();
      const k = canvas.width / b.width;
      const x = Math.floor((clientX - b.left) * k);
      const y = Math.floor((clientY - b.top) * k);
      return [...ctx.getImageData(x, y, 1, 1).data];
    };
    const fire = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...clientOf(x, y),
        }),
      );
    const drawLine = () => {
      fire("pointerdown", 300, 180);
      fire("pointermove", ...BEND);
      fire("pointermove", 860, 540);
      fire("pointerup", 860, 540);
    };
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>(".p2d-export button")].find(
        (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
      )!;
    await frames();
    return { container, app, drawing, canvas, clientOf, pixelAt, drawLine, button };
  }

  const isLine = ([r, g, b]: number[]) =>
    (r as number) < 80 && (g as number) < 80 && (b as number) < 80;

  function thePng(encoded: Encoded[], blob: Blob | undefined) {
    // encoded once: the lines are not made into a PNG of their own first
    expect(encoded).toHaveLength(1);
    const [given] = encoded as [Encoded];
    // no type is a PNG
    expect(given.type ?? "image/png").toBe("image/png");
    expect(blob).toBe(given.blob);
    return {
      width: given.raster.width,
      height: given.raster.height,
      at: (x: number, y: number) => given.pixel(x, y),
    };
  }

  it("is the size of the picture, with no background in the SVG and no hint", async () => {
    const { drawing, container, drawLine } = await setup({ backgroundImage: await loadedImage() });
    expect([drawing.width, drawing.height]).toEqual([WIDTH, HEIGHT]);
    expect(container.querySelector<HTMLElement>(".p2d-app-hint")?.hidden).toBe(true);
    drawLine();
    expect(drawing.paths).toHaveLength(1);
    expect(drawing.toSVG()).not.toContain("<rect");
    expect(JSON.stringify(drawing)).not.toContain("#fff");
  });

  it("shows the picture on white, as large as the drawing", async () => {
    const { clientOf, pixelAt } = await setup({ backgroundImage: await loadedImage() });
    expect(pixelAt(clientOf(45, 45))).toEqual(WHITE);
    for (const [x, y] of [
      [135, 45],
      [1395, 855],
      [675, 405],
    ] as const) {
      expect(pixelAt(clientOf(x, y)), `${x}, ${y}`).toEqual(cellColor(x, y));
    }
  });

  it("keeps the picture under the lines when zoomed 2 times", async () => {
    const { drawing, clientOf, pixelAt, drawLine } = await setup({
      backgroundImage: await loadedImage(),
      lineWidth: 12,
    });
    drawLine();
    drawing.redraw();
    const middle = clientOf(...BEND);
    expect(isLine(pixelAt(middle))).toBe(true);
    const cellsOffTheLineInTheZoomedView = [
      [405, 315],
      [585, 225],
      [765, 225],
      [765, 315],
      [495, 405],
      [675, 495],
    ] as const;
    const seen = cellsOffTheLineInTheZoomedView.map(([x, y]) => pixelAt(clientOf(x, y)));
    expect(seen).toEqual(cellsOffTheLineInTheZoomedView.map(([x, y]) => cellColor(x, y)));

    drawing.zoomAt(2, ...BEND);
    drawing.redraw();
    expect(drawing.zoom).toBe(2);
    expect(isLine(pixelAt(middle))).toBe(true);
    const zoomed = cellsOffTheLineInTheZoomedView.map(([x, y]) => {
      const at = clientOf(x, y);
      return pixelAt({
        clientX: middle.clientX + 2 * (at.clientX - middle.clientX),
        clientY: middle.clientY + 2 * (at.clientY - middle.clientY),
      });
    });
    expect(zoomed).toEqual(seen);
  });

  it("exports a PNG of white, the picture and the lines, one pixel per unit, and an SVG of the lines", async () => {
    const files: ExportedFile[] = [];
    const { drawing, drawLine, button } = await setup({
      backgroundImage: await loadedImage(),
      lineWidth: 12,
      onExport: (file) => {
        files.push(file);
      },
    });
    drawLine();

    const encoded = stubEncoder();
    button("Download as PNG").click();
    await vi.waitFor(() => expect(files).toHaveLength(1));
    const png = thePng(encoded, files[0]?.blob);
    expect([png.width, png.height]).toEqual([WIDTH, HEIGHT]);
    expect(png.at(45, 45)).toEqual(WHITE);
    expect(png.at(1395, 855)).toEqual(cellColor(1395, 855));
    expect(png.at(135, 765)).toEqual(cellColor(135, 765));
    expect(isLine(png.at(...BEND))).toBe(true);

    button("Download as SVG").click();
    await vi.waitFor(() => expect(files).toHaveLength(2));
    const svg = await files[1]!.blob.text();
    expect(svg).toBe(drawing.toSVG({ precision: 2 }));
    expect(svg).not.toMatch(/<rect|<image/);
  });

  it("stacks the PNG as the canvas does when background is given too: the background, white, the picture and the lines", async () => {
    const files: ExportedFile[] = [];
    const { clientOf, pixelAt, drawLine, button } = await setup({
      backgroundImage: await loadedImage(),
      background: "#fe0",
      lineWidth: 12,
      onExport: (file) => {
        files.push(file);
      },
    });
    drawLine();

    const encoded = stubEncoder();
    button("Download as PNG").click();
    await vi.waitFor(() => expect(files).toHaveLength(1));
    const png = thePng(encoded, files[0]?.blob);
    expect([png.width, png.height]).toEqual([WIDTH, HEIGHT]);
    expect(png.at(45, 45)).toEqual(WHITE);
    expect(png.at(1395, 855)).toEqual(cellColor(1395, 855));
    expect(png.at(135, 765)).toEqual(cellColor(135, 765));
    expect(isLine(png.at(...BEND))).toBe(true);
    for (const [x, y] of [
      [45, 45],
      [1395, 855],
      [135, 765],
    ] as const) {
      expect(png.at(x, y), `${x}, ${y}`).toEqual(pixelAt(clientOf(x, y)));
    }
  });

  it("stretches the picture to the width and the height it is given; one of them keeps its aspect ratio", async () => {
    const image = await loadedImage();
    const both = await setup({ backgroundImage: image, width: 400, height: 400 });
    expect([both.drawing.width, both.drawing.height]).toEqual([400, 400]);
    expect(both.pixelAt(both.clientOf(395, 395))).toEqual(cellColor(WIDTH - 1, HEIGHT - 1));
    const one = await setup({ backgroundImage: image, width: 720 });
    expect([one.drawing.width, one.drawing.height]).toEqual([720, 450]);
  });

  it("draws the picture as large as a drawing from data, and uses the background it is given", async () => {
    const image = await loadedImage();
    const plain = await setup({ width: 800, height: 600 });
    plain.drawLine();
    const data = plain.drawing.toJSON();
    const { drawing, clientOf, pixelAt } = await setup({ backgroundImage: image, data });
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    expect(pixelAt(clientOf(795, 595))).toEqual(cellColor(WIDTH - 1, HEIGHT - 1));

    const colored = await setup({ backgroundImage: image, background: "#fe0" });
    colored.drawLine();
    expect(colored.drawing.toSVG()).toContain("#fe0");
    expect(colored.pixelAt(colored.clientOf(45, 45))).toEqual(WHITE);
  });

  it("throws a TypeError for a picture that has not loaded, and adds nothing", async () => {
    const container = frame();
    expect(() => mountDrawingApp(container, { backgroundImage: new Image() })).toThrow(
      /backgroundImage has not loaded.*await img\.decode\(\)/,
    );
    const broken = new Image();
    const failed = new Promise((resolve) => {
      broken.onerror = resolve;
    });
    broken.src = "data:image/png;base64,AAAA";
    await failed;
    expect(() => mountDrawingApp(container, { backgroundImage: broken })).toThrow(TypeError);
    expect(container.childElementCount).toBe(0);
  });

  it("takes an ImageBitmap and a canvas", async () => {
    const bitmap = await createImageBitmap(picture());
    const a = await setup({ backgroundImage: bitmap });
    expect([a.drawing.width, a.drawing.height]).toEqual([WIDTH, HEIGHT]);
    expect(a.pixelAt(a.clientOf(1395, 855))).toEqual(cellColor(1395, 855));
    const b = await setup({ backgroundImage: picture() });
    expect([b.drawing.width, b.drawing.height]).toEqual([WIDTH, HEIGHT]);
  });
});

describe("Shadow DOM focus and keyboard handling", () => {
  function setupShadowApp() {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    const shadow = host.attachShadow({ mode: "open" });
    const container = document.createElement("div");
    container.style.cssText = "width:100%;height:100%";
    shadow.append(container);
    document.body.append(host);
    const app = mountDrawingApp(container);
    later(() => {
      app.destroy();
      host.remove();
    });
    const root = shadow.querySelector<HTMLElement>(".p2d-app")!;
    const canvas = shadow.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {};
    return { host, shadow, container, app, root, canvas };
  }

  it("popup.ts: navigates menu items with ArrowDown/ArrowUp/Home/End inside Shadow DOM", async () => {
    const { shadow } = setupShadowApp();
    const trigger = shadow.querySelector<HTMLButtonElement>(".p2d-tool-more")!;
    const menu = shadow.querySelector<HTMLElement>(".p2d-tool-menu")!;
    const items = [...menu.querySelectorAll<HTMLButtonElement>("button")];
    trigger.focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(shadow.activeElement).toBe(items[0]);
    await userEvent.keyboard("{ArrowDown}");
    expect(shadow.activeElement).toBe(items[1]);
    await userEvent.keyboard("{End}");
    expect(shadow.activeElement).toBe(items.at(-1));
    await userEvent.keyboard("{Home}");
    expect(shadow.activeElement).toBe(items[0]);
    await userEvent.keyboard("{Escape}");
    expect(shadow.activeElement).toBe(trigger);
  });

  it("layers.ts: keeps focus on the moved layer row after Alt+ArrowDown inside Shadow DOM", async () => {
    const { shadow, app } = setupShadowApp();
    app.drawing.add("M10 10L40 40", { strokeStyle: "#000", lineWidth: 2 });
    const top = app.drawing.add("M50 50L90 90", { strokeStyle: "#000", lineWidth: 2 });

    const rows = () => [...shadow.querySelectorAll<HTMLElement>(".p2d-layer-row")];
    rows()[0]!.focus();
    expect(shadow.activeElement).toBe(rows()[0]);

    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(app.drawing.paths[0]).toBe(top);
    expect(shadow.activeElement).toBe(rows()[1]);
  });

  it("app.ts: does not steal focus from controls inside Shadow DOM on canvas pointerdown", () => {
    const { shadow, root, canvas } = setupShadowApp();
    const penRadio = shadow.querySelector<HTMLInputElement>('input[value="pen"]')!;
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(outside);
    later(() => outside.remove());

    penRadio.focus();
    expect(shadow.activeElement).toBe(penRadio);
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1 }),
    );
    expect(shadow.activeElement).toBe(penRadio);

    outside.focus();
    expect(document.activeElement).toBe(outside);
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1 }),
    );
    expect(shadow.activeElement).toBe(root);
  });

  it("palette.ts: does not overwrite custom color input while focused inside Shadow DOM", () => {
    const { shadow, app } = setupShadowApp();
    const paintBtn = shadow.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
    paintBtn.click();
    const custom = shadow.querySelector<HTMLInputElement>(".p2d-custom-color")!;
    custom.value = "#123456";
    custom.focus();
    expect(shadow.activeElement).toBe(custom);

    const shape = app.drawing.add("M10 10L50 50", { strokeStyle: "#abcdef", lineWidth: 2 });
    app.drawing.select(shape);
    expect(custom.value).toBe("#123456");

    const fillBtn = shadow.querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!;
    fillBtn.click();
    const filled = app.drawing.add("M20 20L60 60Z", {
      strokeStyle: "#000000",
      fillStyle: "#fedcba",
    });
    app.drawing.select(filled);
    expect(custom.value).toBe("#123456");
  });

  it("color-control.ts: keeps the focused number while the editor follows it, and applies the alpha, inside Shadow DOM", async () => {
    const { shadow, app } = setupShadowApp();
    shadow.querySelector<HTMLButtonElement>(".p2d-paint-button")!.click();
    const more = shadow.querySelector<HTMLDetailsElement>(".p2d-palette .p2d-color-more")!;
    more.open = true;
    const format = more.querySelector<HTMLSelectElement>("select")!;
    format.value = "rgb";
    format.dispatchEvent(new Event("change", { bubbles: true }));
    const [red] = [...more.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    red!.focus();
    expect(shadow.activeElement).toBe(red);
    red!.value = "200";
    red!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(app.drawing.color).toBe("#c82328");
    expect(red!.value).toBe("200");
    expect(shadow.activeElement).toBe(red);

    const alpha = more.querySelector<HTMLInputElement>('input[type="range"]')!;
    alpha.value = "60";
    alpha.dispatchEvent(new Event("input", { bubbles: true }));
    alpha.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.drawing.color).toBe("rgba(200, 35, 40, 0.6)");
    const chips = [...more.querySelectorAll<HTMLButtonElement>(".p2d-color-chip")];
    expect(chips.map((c) => c.dataset.color)).toEqual(["rgba(200, 35, 40, 0.6)"]);
    expect(document.querySelector(".p2d-color-more")).toBeNull();
  });

  it("zoom.ts: pans with Space+drag when canvas is focused inside Shadow DOM", () => {
    const { shadow, app, canvas } = setupShadowApp();
    canvas.tabIndex = 0;
    app.drawing.zoom = 2;
    canvas.focus();
    expect(shadow.activeElement).toBe(canvas);

    let zoomEvents = 0;
    app.drawing.addEventListener("zoom", () => {
      zoomEvents += 1;
    });

    const box = canvas.getBoundingClientRect();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true }));
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: box.left + 100,
        clientY: box.top + 100,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        clientX: box.left + 60,
        clientY: box.top + 60,
      }),
    );
    canvas.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: box.left + 60,
        clientY: box.top + 60,
      }),
    );
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true }));
    expect(zoomEvents).toBeGreaterThan(0);
  });

  it("shortcuts.ts: resizes selected shape without mutating document.body inside Shadow DOM", async () => {
    const { shadow, app } = setupShadowApp();
    const shape = app.drawing.add("M20 20L100 100", { strokeStyle: "#000", lineWidth: 2 });
    app.drawing.select(shape);

    let bodyMutations = 0;
    const observer = new MutationObserver(() => {
      bodyMutations += 1;
    });
    observer.observe(document.body, { childList: true });
    try {
      const canvas = shadow.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", { key: "]", bubbles: true, cancelable: true }),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(bodyMutations).toBe(0);
      expect(app.drawing.get(shape)?.transform.a).toBeCloseTo(1.1, 4);
    } finally {
      observer.disconnect();
    }
  });
});

describe("mountDrawingApp with fit", () => {
  const TALL = { width: 1280, height: 5000 };
  const CELL = 160;

  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  async function setup(options: DrawingAppOptions, width = 1200, height = 800) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
    document.body.append(container);
    later(() => container.remove());
    const app = mountDrawingApp(container, options);
    later(() => app.destroy());
    const { drawing } = app;
    const root = container.querySelector<HTMLElement>(".p2d-app")!;
    const stage = container.querySelector<HTMLElement>(".p2d-app-stage")!;
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    const bar = () => container.querySelector<HTMLElement>(".p2d-scroll");
    const box = () => canvas.getBoundingClientRect();
    const pointAt = (clientX: number, clientY: number) => {
      const { x, y } = drawing.pointOf({ clientX, clientY } as MouseEvent);
      return { x, y };
    };
    const shown = () => {
      const b = box();
      const topLeft = pointAt(b.left, b.top);
      const units = (pointAt(b.left, b.top + 100).y - topLeft.y) / 100;
      return { ...topLeft, units, bottom: pointAt(b.left, b.bottom).y };
    };
    const clientOf = (x: number, y: number) => {
      const b = box();
      const view = shown();
      return {
        clientX: b.left + (x - view.x) / view.units,
        clientY: b.top + (y - view.y) / view.units,
      };
    };
    const fire = (
      type: string,
      at: { clientX: number; clientY: number },
      target: Element = canvas,
    ) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...at,
        }),
      );
    const drawThrough = (...points: [number, number][]) => {
      const [first, ...rest] = points.map(([x, y]) => clientOf(x, y));
      fire("pointerdown", first!);
      for (const at of rest) fire("pointermove", at);
      fire("pointerup", rest.at(-1) ?? first!);
      const { shapes } = drawing.toJSON() as unknown as {
        shapes: Record<string, { d?: string; z: string }>;
      };
      const last = Object.values(shapes)
        .sort((a, b) => (a.z < b.z ? -1 : 1))
        .at(-1);
      return nodesOf(last?.d);
    };
    await frames();
    return {
      container,
      app,
      drawing,
      root,
      stage,
      canvas,
      bar,
      box,
      shown,
      clientOf,
      fire,
      drawThrough,
      pointAt,
    };
  }

  function tallPicture(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = TALL.width;
    canvas.height = TALL.height;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    for (let y = 0; y < TALL.height; y += CELL) {
      for (let x = 0; x < TALL.width; x += CELL) {
        const [r, g, b] = cellColor(x, y);
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(x, y, CELL, CELL);
      }
    }
    return canvas;
  }

  const cellColor = (x: number, y: number) => [
    Math.floor(x / CELL) * 30,
    Math.floor(y / CELL) * 8,
    200,
    255,
  ];

  describe('mountDrawingApp with fit: "auto"', () => {
    it("fits the width of a tall drawing, as wide as the room up to 1 CSS pixel per unit, with a scroll bar", async () => {
      const warn = vi.spyOn(console, "warn");
      later(() => warn.mockRestore());
      const { drawing, stage, box, bar } = await setup({ ...TALL, fit: "auto" });
      expect(drawing.fit).toBe("width");
      const room = stage.getBoundingClientRect();
      expect(box().width).toBeGreaterThanOrEqual(room.width * 0.9);
      expect(box().width).toBeLessThanOrEqual(TALL.width);
      expect(box().height).toBeCloseTo(room.height, 0);
      expect(bar()?.hidden).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    });

    it("is not wider than the drawing in CSS pixels, and sits in the middle", async () => {
      const { box, stage } = await setup({ width: 400, height: 3000, fit: "auto" });
      const room = stage.getBoundingClientRect();
      expect(box().width).toBeCloseTo(400, 0);
      expect(box().left - room.left).toBeCloseTo(room.right - box().right, 0);
    });

    it("scrolls with the wheel, and a line drawn at the bottom of the view is near the bottom of the drawing", async () => {
      const { canvas, box, shown, drawThrough } = await setup({ ...TALL, fit: "auto" });
      const wheel = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        clientX: box().left + 100,
        clientY: box().top + 100,
        deltaY: 100_000,
      });
      canvas.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      const { bottom } = shown();
      expect(bottom).toBeCloseTo(TALL.height, 0);
      const points = drawThrough([200, bottom - 100], [400, bottom - 150], [600, bottom - 120]);
      expect(points[1]).toBeGreaterThan(4000);
    });

    it("scrolls with PageDown, End, PageUp and Home, and leaves them to the page when there is nothing to scroll", async () => {
      const { root, shown, box } = await setup({ ...TALL, fit: "auto" });
      const key = (name: string) => {
        const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
        root.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const page = 0.9 * box().height * shown().units;
      expect(key("PageDown")).toBe(true);
      expect(shown().y).toBeCloseTo(page, 0);
      expect(key("End")).toBe(true);
      expect(shown().bottom).toBeCloseTo(TALL.height, 0);
      expect(key("End")).toBe(false);
      expect(key("PageUp")).toBe(true);
      expect(shown().bottom).toBeCloseTo(TALL.height - page, 0);
      expect(key("Home")).toBe(true);
      expect(shown().y).toBe(0);
      expect(key("PageUp")).toBe(false);
    });

    it("scrolls when the thumb of the scroll bar is dragged, and when the bar is pressed", async () => {
      const { bar, shown, fire } = await setup({ ...TALL, fit: "auto" });
      const element = bar()!;
      const thumb = element.querySelector<HTMLElement>(".p2d-scroll-thumb")!;
      const t = thumb.getBoundingClientRect();
      const track = element.getBoundingClientRect();
      expect(t.top).toBeCloseTo(track.top, 0);
      expect(t.height / track.height).toBeCloseTo((shown().bottom - shown().y) / TALL.height, 1);
      const grab = { clientX: t.left + t.width / 2, clientY: t.top + 5 };
      fire("pointerdown", grab, element);
      fire("pointermove", { ...grab, clientY: grab.clientY + 100 }, element);
      fire("pointerup", { ...grab, clientY: grab.clientY + 100 }, element);
      const free = track.height - t.height;
      expect(shown().y).toBeCloseTo((100 / free) * (TALL.height - (shown().bottom - shown().y)), 0);
      expect(thumb.getBoundingClientRect().top - track.top).toBeCloseTo(100, 0);
      const end = { clientX: grab.clientX, clientY: track.bottom - 2 };
      fire("pointerdown", end, element);
      fire("pointerup", end, element);
      expect(shown().bottom).toBeCloseTo(TALL.height, 0);
    });

    it("shows a drawing that fits as before: the whole of it, with no scroll bar", async () => {
      const { drawing, box, bar, shown } = await setup({ width: 1280, height: 960, fit: "auto" });
      expect(drawing.fit).toBe("contain");
      expect(box().width / box().height).toBeCloseTo(1280 / 960, 2);
      expect(bar()?.hidden).toBe(true);
      expect(shown().bottom).toBeCloseTo(960, 0);
    });

    it("leaves PageDown and End to the page while it shows the whole drawing, also zoomed in", async () => {
      const { drawing, root } = await setup({ width: 1280, height: 960, fit: "auto" });
      drawing.zoom = 2;
      for (const key of ["PageDown", "End"]) {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        root.dispatchEvent(event);
        expect(event.defaultPrevented, key).toBe(false);
      }
    });

    it("chooses again when the room changes size, and keeps the drawing and Undo", async () => {
      const { container, drawing, drawThrough } = await setup({ ...TALL, fit: "auto" });
      expect(drawing.fit).toBe("width");
      drawThrough([200, 200], [400, 300]);
      container.style.width = "260px";
      container.style.height = "900px";
      await frames();
      expect(drawing.fit).toBe("contain");
      expect(drawing.paths).toHaveLength(1);
      drawThrough([600, 3000], [800, 3500]);
      container.style.width = "1200px";
      container.style.height = "800px";
      await frames();
      expect(drawing.fit).toBe("width");
      expect(drawing.paths).toHaveLength(2);
      drawing.undo();
      drawing.undo();
      expect(drawing.paths).toHaveLength(0);
      drawing.redo();
      expect(drawing.paths).toHaveLength(1);
    });

    it("passes axe", async () => {
      const { root } = await setup({ ...TALL, fit: "auto" });
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  describe("mountDrawingApp with scrollBeyond", () => {
    const scrollBeyond = { width: 800, height: 600 };

    async function withRoom(width: number, height: number) {
      const room = await setup({ width, height, scrollBeyond });
      room.stage.style.width = "600px";
      room.stage.style.height = "400px";
      await frames();
      const vertical = room.stage.querySelector<HTMLElement>('.p2d-scroll[data-axis="y"]')!;
      const horizontal = room.stage.querySelector<HTMLElement>('.p2d-scroll[data-axis="x"]')!;
      return { ...room, vertical, horizontal };
    }

    it("contains a drawing the size of the reference without showing either scroll bar", async () => {
      const { drawing, stage, box, vertical, horizontal } = await withRoom(800, 600);
      expect(stage.dataset.p2dFit).toBe("contain");
      expect(drawing.fit).toBe("contain");
      expect(box().width).toBeCloseTo(800 * (400 / 600), 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(vertical.hidden).toBe(true);
      expect(horizontal.hidden).toBe(true);
    });

    it("fills the room at 100% and pans when either thumb is dragged", async () => {
      const { drawing, stage, canvas, box, shown, vertical, horizontal, fire } = await withRoom(
        1600,
        1200,
      );
      expect(stage.dataset.p2dFit).toBe("scroll");
      expect(drawing.fit).toEqual({ width: 900 });
      expect(box().width).toBeCloseTo(600, 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(stage.querySelector(".p2d-zoom-button[data-zoom]")?.getAttribute("data-zoom")).toBe(
        "100%",
      );

      for (const [bar, dx, dy] of [
        [vertical, 0, 40],
        [horizontal, 40, 0],
      ] as const) {
        expect(bar.hidden).toBe(false);
        const thumb = bar.firstElementChild!.getBoundingClientRect();
        const grab = { clientX: thumb.left + 5, clientY: thumb.top + 5 };
        const move = { clientX: grab.clientX + dx, clientY: grab.clientY + dy };
        fire("pointerdown", grab, bar);
        fire("pointermove", move, bar);
        fire("pointerup", move, bar);
      }
      expect(shown().x).toBeGreaterThan(0);
      expect(shown().y).toBeGreaterThan(0);
      canvas.focus();
      expect(document.activeElement).toBe(canvas);
      expect(key(canvas, { key: "ArrowLeft" }).defaultPrevented).toBe(true);
      expect(key(canvas, { key: "End" }).defaultPrevented).toBe(true);
      expect(shown().bottom).toBeCloseTo(drawing.height, 0);
    });

    it("shows only the vertical scroll bar when the drawing's width fits", async () => {
      const { box, stage, vertical, horizontal } = await withRoom(800, 2400);
      expect(stage.dataset.p2dFit).toBe("scroll");
      expect(box().width).toBeCloseTo(800 * (400 / 600), 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(vertical.hidden).toBe(false);
      expect(horizontal.hidden).toBe(true);
    });

    it("fits the resized room and keeps the drawing, Undo and zoom", async () => {
      const { box, stage, drawing, drawThrough } = await withRoom(1600, 1200);
      drawThrough([100, 100], [200, 200]);
      drawing.zoom = 2;
      stage.style.width = "300px";
      await frames();
      expect(box().width).toBeCloseTo(300, 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(drawing.fit).toEqual({ width: 800 });
      expect(drawing.zoom).toBe(2);
      expect(drawing.paths).toHaveLength(1);
      drawing.undo();
      expect(drawing.paths).toHaveLength(0);
    });

    it("rejects other fit modes and invalid reference dimensions", () => {
      const container = document.createElement("div");
      for (const fit of ["width", "auto"] as const) {
        expect(() => mountDrawingApp(container, { fit, scrollBeyond })).toThrow(TypeError);
      }
      expect(() =>
        mountDrawingApp(container, {
          scrollBeyond: { height: 600 } as typeof scrollBeyond,
        }),
      ).toThrow(TypeError);
      expect(() =>
        mountDrawingApp(container, {
          scrollBeyond: { width: 800, height: Infinity },
        }),
      ).toThrow(RangeError);
    });

    it("passes axe with both scroll bars visible", async () => {
      const { root, vertical, horizontal } = await withRoom(1600, 1200);
      expect(vertical.hidden).toBe(false);
      expect(horizontal.hidden).toBe(false);
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  describe('mountDrawingApp with fit: "width"', () => {
    it("draws a line at the same drawing points zoomed in 2 times as at 100%", async () => {
      const { drawing, drawThrough } = await setup({ ...TALL, fit: "width" });
      drawing.panBy(0, 600);
      const through: [number, number][] = [
        [300, 1500],
        [500, 1600],
        [700, 1550],
      ];
      const ends = (nodes: number[]) => [...nodes.slice(0, 2), ...nodes.slice(-2)];
      const atOne = ends(drawThrough(...through));
      drawing.zoomAt(2, 500, 1550);
      expect(drawing.zoom).toBe(2);
      const atTwo = ends(drawThrough(...through));
      expect(atTwo).toHaveLength(4);
      for (const [i, v] of atOne.entries())
        expect(Math.abs((atTwo[i] as number) - v)).toBeLessThanOrEqual(2);
    });

    it("keeps the picture of backgroundImage under the lines while it scrolls and zooms", async () => {
      const { drawing, canvas, box, clientOf, drawThrough, pointAt } = await setup({
        backgroundImage: tallPicture(),
        fit: "width",
      });
      expect([drawing.width, drawing.height]).toEqual([TALL.width, TALL.height]);
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const pixelAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
        const b = box();
        const k = canvas.width / b.width;
        return [
          ...ctx.getImageData(
            Math.floor((clientX - b.left) * k),
            Math.floor((clientY - b.top) * k),
            1,
            1,
          ).data,
        ];
      };
      const cellsMatch = async () => {
        await frames();
        const b = box();
        for (const [x, y] of [
          [0.25, 0.25],
          [0.5, 0.5],
          [0.75, 0.8],
        ] as const) {
          const { x: dx, y: dy } = pointAt(b.left + b.width * x, b.top + b.height * y);
          const center = [
            Math.floor(dx / CELL) * CELL + CELL / 2,
            Math.floor(dy / CELL) * CELL + CELL / 2,
          ];
          expect(pixelAt(clientOf(center[0]!, center[1]!))).toEqual(
            cellColor(center[0]!, center[1]!),
          );
        }
      };
      await cellsMatch();
      drawing.panBy(0, 1234);
      await cellsMatch();
      drawing.zoomAt(2.5, 700, 2100);
      drawing.panBy(-37, 211);
      await cellsMatch();
      const view = pointAt(box().left, box().top);
      const at: [number, number] = [view.x + 80, view.y + 80];
      drawThrough(at, [at[0] + 40, at[1] + 30]);
      await frames();
      const [r, g, b] = pixelAt(clientOf(...at));
      expect(Math.max(r!, g!, b!)).toBeLessThan(80);
    });

    it("puts the zoom bar left of the scroll bar", async () => {
      const { container, bar } = await setup({ ...TALL, fit: "width" });
      const zoom = container.querySelector(".p2d-zoom")!.getBoundingClientRect();
      expect(zoom.right).toBeLessThanOrEqual(bar()!.getBoundingClientRect().left);
    });

    it("has no scroll bar with the default fit", async () => {
      const { bar } = await setup({ ...TALL });
      expect(bar()).toBeNull();
    });

    it("throws a TypeError for a fit it does not know", () => {
      const container = document.createElement("div");
      document.body.append(container);
      later(() => container.remove());
      expect(() => mountDrawingApp(container, { fit: "cover" as "auto" })).toThrow(TypeError);
    });
  });
});

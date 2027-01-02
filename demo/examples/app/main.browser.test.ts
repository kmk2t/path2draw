import { describe, expect, it, vi } from "vitest";
import { drawLine, fire, key, setup } from "../../testing/app-main-mount.ts";
import { $, appCanvas, openPage, shapesIn } from "../../testing/page.ts";
import { paperBox } from "../../testing/paper.ts";
import { later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

const STORAGE_KEY = "path2draw-example-app";

const ALL_TOOLS = [
  "select",
  "pen",
  "eraser",
  "partEraser",
  "line",
  "rect",
  "roundRect",
  "ellipse",
  "text",
];

describe("the page app", () => {
  it("puts the whole app in #app, tells the status after a stroke, keeps the drawing under its storageKey for the next visit", async () => {
    openPage(html);
    await import("./main.ts");
    expect($("#app .p2d-app")).not.toBeNull();
    const canvas = appCanvas();
    expect(canvas.getBoundingClientRect().height).toBeGreaterThan(100);
    expect(canvas.getAttribute("aria-label")).toBe("Drawing");
    expect($("#status").textContent).toBe("Nothing changed yet.");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    drawLine(canvas);
    expect($("#status").textContent).toMatch(/^Changed: \d+ characters of JSON\.$/);
    await eventually(() => expect(shapesIn(localStorage.getItem(STORAGE_KEY))).toBe(1));

    openPage(html);
    await import("./main.ts?second-visit");
    expect(document.querySelectorAll("#app .p2d-layer-row")).toHaveLength(1);
  });
});

describe("mountDrawingApp", () => {
  it("is one call: a canvas you draw on at once, with every part around it", () => {
    const { app, root, canvas, part, tools } = setup();
    expect(root.dataset.p2dLayout).toBe("standard");
    for (const selector of [
      ".p2d-toolbar",
      ".p2d-palette",
      ".p2d-widths",
      ".p2d-history",
      ".p2d-new-page",
      ".p2d-export",
      ".p2d-layers",
    ]) {
      expect(part(selector), selector).not.toBeNull();
    }
    expect(tools()).toEqual(ALL_TOOLS);
    expect(app.tool).toBe("pen");
    expect(canvas.getAttribute("role")).toBe("img");
    expect(canvas.getAttribute("aria-label")).toBe("Drawing");
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(app.drawing.shapes[0]?.style.strokeStyle).toBe("#1f2328");
  });

  it("returns the drawing, disabled, theme, tool and destroy, and nothing else", () => {
    const { app } = setup();
    expect(Object.keys(app).sort()).toEqual(["destroy", "disabled", "drawing", "theme", "tool"]);
  });

  it("is an infinite canvas when it is given no size, and the canvas fills the room", () => {
    const warn = vi.spyOn(console, "warn");
    later(() => warn.mockRestore());
    const { app, canvas, part } = setup();
    const stage = part(".p2d-app-stage")!.getBoundingClientRect();
    expect([app.drawing.width, app.drawing.height]).toEqual([
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    ]);
    const shown = canvas.getBoundingClientRect();
    expect(shown.width).toBeCloseTo(stage.width, 0);
    expect(shown.height).toBeCloseTo(stage.height, 0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("takes the width, the height and the background it is given, and fits that drawing into the room", () => {
    const { app, canvas, part } = setup({ width: 400, height: 1000, background: "#fe0" });
    expect([app.drawing.width, app.drawing.height]).toEqual([400, 1000]);
    expect(app.drawing.toSVG()).toContain("#fe0");
    const shown = paperBox(canvas);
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
    const { app, canvas } = setup({
      tools: ["pen"],
      colors: ["#123456", "#abcdef"],
      color: "#abcdef",
      lineWidth: 12,
      lang: "ja",
    });
    drawLine(canvas);
    const style = app.drawing.shapes[0]?.style;
    expect([style?.strokeStyle, style?.lineWidth]).toEqual(["#abcdef", 12]);
    expect(canvas.getAttribute("aria-label")).toBe("絵");
  });

  it("shows no hint on an empty drawing unless the page gives its words", () => {
    for (const lang of ["en", "ja"] as const) {
      const { part } = setup({ lang });
      expect(part(".p2d-app-hint")?.checkVisibility()).toBe(false);
    }
  });

  it("shows the hint of the page while the drawing is empty and no one is pressing on it", () => {
    const { app, canvas, part } = setup({ labels: { drawHere: "Draw here" } });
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

  it("disabled stops drawing and every button but the one of the list of shapes", () => {
    const { app, root, canvas, toggle } = setup();
    drawLine(canvas);
    app.disabled = true;
    expect(app.disabled).toBe(true);
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
    const enabled = [...root.querySelectorAll<HTMLButtonElement>("button, input, fieldset")].filter(
      (e) => !e.matches(":disabled"),
    );
    expect(enabled).toEqual([toggle(), root.querySelector(".p2d-layers-close")]);
    key(root, { key: "z", ctrlKey: true });
    expect(app.drawing.shapes).toHaveLength(1);
    app.disabled = false;
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(2);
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
    expect(app.drawing.shapes).toHaveLength(1);
    key(root, { key: "z", ctrlKey: true });
    expect(app.drawing.shapes).toHaveLength(0);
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
});

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { axeViolations, box, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the button shows the color and the width of the shapes of a real drawing
import { draw } from "../index.ts";
// colocation-ignore: the app puts its colors and widths behind the button, and places both
import { type DrawingAppOptions, mountDrawingApp } from "./app.ts";
// colocation-ignore: the button follows the colors, the words and the disabled state of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
import { mountPaintButton } from "./paint.ts";
// colocation-ignore: the editor needs the real tools, and the move tool to select a shape
import { allTools } from "./tools.ts";

function setup(options: Partial<EditorOptions> = {}) {
  const { drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const container = box();
  const paint = mountPaintButton(container, editor);
  later(() => {
    paint.destroy();
    editor.destroy();
  });
  const button = paint.element as HTMLButtonElement;
  const dot = () => button.querySelector<HTMLElement>(".p2d-paint-dot")!;
  const bar = () => button.querySelector<HTMLElement>(".p2d-paint-bar")!;
  return { drawing, editor, container, paint, button, dot, bar };
}

describe("mountPaintButton", () => {
  it("shows the color and the width of the selected shape, and the ones of the next line again after it", () => {
    const { drawing, dot, bar } = setup({ tool: "move" });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: "#0ca678", lineWidth: 9 });
    drawing.select(shape);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#0ca678");
    expect(bar().style.getPropertyValue("--p2d-line")).toBe("9");
    drawing.select(null);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#1f2328");
    expect(bar().style.getPropertyValue("--p2d-line")).toBe("5");
  });

  it("is disabled while the editor is", () => {
    const { editor, button } = setup();
    editor.disabled = true;
    expect(button.disabled).toBe(true);
    editor.disabled = false;
    expect(button.disabled).toBe(false);
  });

  it("says it in Japanese", () => {
    const { button, paint } = setup({ lang: "ja" });
    expect(button.getAttribute("aria-label")).toBe("色と太さ");
    expect(paint.panel.getAttribute("aria-label")).toBe("色と太さ");
  });

  it("takes the button and the panel away on destroy", () => {
    const { container, paint } = setup();
    paint.destroy();
    expect(container.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
  });
});

describe("the colors and the widths of the app, behind one button", () => {
  const RED = "#e03131";

  function inApp(options: DrawingAppOptions = {}, width = 1000, height = 640) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
    document.body.append(container);
    const app = mountDrawingApp(container, options);
    later(() => {
      app.destroy();
      container.remove();
    });
    const root = container.querySelector<HTMLElement>(".p2d-app")!;
    const button = () => root.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
    const panel = () => root.querySelector<HTMLElement>(".p2d-paint-panel")!;
    const dot = () => button().querySelector<HTMLElement>(".p2d-paint-dot")!;
    const bar = () => button().querySelector<HTMLElement>(".p2d-paint-bar")!;
    const radio = (name: string) =>
      panel().querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
    const face = (name: string) =>
      radio(name).parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
    return { container, app, root, button, panel, dot, bar, radio, face };
  }

  it("is one button named Color and width that shows the color and the width in use, with the panel closed", () => {
    const { root, button, panel, dot, bar } = inApp();
    expect(root.dataset.p2dPaint).toBe("popover");
    expect(root.querySelectorAll(".p2d-app-paint > *")).toHaveLength(2);
    expect(button().getAttribute("aria-label")).toBe("Color and width");
    expect(button().title).toBe("Color and width");
    expect(button().getAttribute("aria-haspopup")).toBe("dialog");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(button().nextElementSibling).toBe(panel());
    expect(panel().getAttribute("role")).toBe("dialog");
    expect(panel().getAttribute("aria-label")).toBe("Color and width");
    expect(panel().checkVisibility()).toBe(false);
    expect([...panel().children].map((child) => child.className)).toEqual([
      "p2d-root p2d-palette",
      "p2d-root p2d-widths",
    ]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#1f2328");
    expect(getComputedStyle(dot()).backgroundImage).toContain("rgb(31, 35, 40)");
    expect(bar().style.getPropertyValue("--p2d-line")).toBe("5");
    expect(bar().getBoundingClientRect().height).toBeCloseTo(5, 0);
  });

  it("opens on a press with the focus on the color that is picked, stays open while a color and a width are picked, and Escape closes it", async () => {
    const { app, button, panel, dot, bar, radio, face } = inApp();

    await userEvent.click(button());
    expect(panel().matches(":popover-open")).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(radio("Black"));

    await userEvent.click(face("Red"));
    await userEvent.click(face("Thick"));
    expect(panel().matches(":popover-open")).toBe(true);
    expect([app.drawing.color, app.drawing.lineWidth]).toEqual([RED, 12]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe(RED);
    expect(bar().style.getPropertyValue("--p2d-line")).toBe("12");

    radio("Thick").focus();
    await userEvent.keyboard("{Escape}");
    expect(panel().matches(":popover-open")).toBe(false);
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside, which also starts the line", async () => {
    const { app, root, button, panel } = inApp({}, 390, 640);
    await userEvent.click(button());
    const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;

    await userEvent.click(canvas, { position: { x: 60, y: 60 } });

    expect(panel().matches(":popover-open")).toBe(false);
    expect(app.drawing.paths).toHaveLength(1);
  });

  it("shows only the width without colors, only the color without widths, and is left out without both", () => {
    const noColors = inApp({ colors: false });
    expect(noColors.dot().checkVisibility()).toBe(false);
    expect(noColors.bar().checkVisibility()).toBe(true);
    const noWidths = inApp({ lineWidths: false });
    expect(noWidths.dot().checkVisibility()).toBe(true);
    expect(noWidths.bar().checkVisibility()).toBe(false);
    const neither = inApp({ colors: false, lineWidths: false });
    expect(neither.root.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
    expect(neither.root.dataset.p2dPaint).toBeUndefined();
  });

  it("paintPopover: false lays the colors and the widths out next to the tools, with no button", () => {
    const { root } = inApp({ paintPopover: false });
    expect(root.dataset.p2dPaint).toBeUndefined();
    expect(root.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
    expect(
      [...root.querySelectorAll(".p2d-app-paint > *")].map((child) => child.className),
    ).toEqual(["p2d-root p2d-palette", "p2d-root p2d-widths"]);
    expect(root.querySelector(".p2d-palette .p2d-chip-face")?.checkVisibility()).toBe(true);
  });

  describe("where it is", () => {
    const box = (element: Element) => element.getBoundingClientRect();

    it("on a wide app, is under the tools in their column, and the panel opens beside it over the canvas", async () => {
      const { root, button, panel } = inApp({}, 1000);
      const tools = box(root.querySelector(".p2d-toolbar")!);
      const at = box(button());
      expect(at.top).toBeGreaterThanOrEqual(tools.bottom);
      expect(at.left).toBeGreaterThanOrEqual(tools.left - 1);
      expect(at.right).toBeLessThanOrEqual(tools.right + 1);

      await userEvent.click(button());
      const open = box(panel());
      expect(open.left).toBeGreaterThanOrEqual(at.right);
      expect(open.top).toBeGreaterThanOrEqual(at.top - 1);
      expect(open.bottom).toBeLessThanOrEqual(innerHeight);
    });

    it("on a phone, is at the end of the row of the tools, and the panel opens above it inside the screen", async () => {
      const { root, button, panel } = inApp({}, 390, 640);
      const tools = box(root.querySelector(".p2d-toolbar")!);
      const at = box(button());
      expect(at.left).toBeGreaterThanOrEqual(tools.right - 1);
      expect(at.top).toBeLessThan(tools.bottom);
      expect(at.bottom).toBeGreaterThan(tools.top);
      expect(at.right).toBeLessThanOrEqual(390);
      const faces = [...root.querySelectorAll<HTMLElement>(".p2d-tool-face")].filter((face) =>
        face.checkVisibility(),
      );
      expect(new Set(faces.map((face) => Math.round(box(face).top))).size).toBe(1);

      await userEvent.click(button());
      const open = box(panel());
      expect(open.bottom).toBeLessThanOrEqual(at.top + 1);
      expect(open.left).toBeGreaterThanOrEqual(0);
      expect(open.right).toBeLessThanOrEqual(390);
      expect(open.top).toBeGreaterThanOrEqual(0);
      for (const face of panel().querySelectorAll(".p2d-chip-face")) {
        expect(box(face).width).toBeGreaterThanOrEqual(32);
      }
    });
  });

  it("has no accessibility problems that axe-core finds, closed or open, light or dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      const { container, button, panel } = inApp({ theme });
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(button());
      expect(await axeViolations(container)).toEqual([]);
      const fillBtn = panel().querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!;
      await userEvent.click(fillBtn);
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.keyboard("{Escape}");
    }
  });

  it("shows fill indicator and empty states on the paint button and supports fill selection in popover and inline modes", async () => {
    const { app, button, panel, dot, face } = inApp({ tool: "move" });
    const fillDot = button().querySelector<HTMLElement>(".p2d-paint-fill")!;
    expect(fillDot.dataset.empty).toBe("true");
    expect(dot().dataset.empty).toBeUndefined();

    const fillOnly = app.drawing.add("M10 10L60 10L60 60Z", { fillStyle: RED });
    app.drawing.select(fillOnly);
    expect(dot().dataset.empty).toBe("true");
    expect(fillDot.dataset.empty).toBeUndefined();
    expect(fillDot.style.getPropertyValue("--p2d-fill")).toBe(RED);

    app.drawing.select(null);
    await userEvent.click(button());
    await userEvent.click(
      panel().querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!,
    );
    await userEvent.click(face("Blue"));
    expect(app.drawing.fill).toBe("#1c7ed6");
    expect(fillDot.style.getPropertyValue("--p2d-fill")).toBe("#1c7ed6");
    expect(fillDot.dataset.empty).toBeUndefined();

    const noColors = inApp({ colors: false });
    expect(noColors.button().querySelector<HTMLElement>(".p2d-paint-fill")!.checkVisibility()).toBe(
      false,
    );

    const inline = inApp({ paintPopover: false, tool: "rect" });
    const inlineFill = inline.root.querySelector<HTMLButtonElement>(
      '.p2d-target[data-target="fill"]',
    )!;
    await userEvent.click(inlineFill);
    const inlineRed = inline.root
      .querySelector<HTMLInputElement>('.p2d-palette input[aria-label="Red"]')!
      .parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
    await userEvent.click(inlineRed);
    expect(inline.app.drawing.fill).toBe(RED);
  });

  it("keeps fill mode inside the viewport at desktop and mobile widths", async () => {
    for (const [w, h] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      const { button, panel } = inApp({}, w, h);
      await userEvent.click(button());
      await userEvent.click(
        panel().querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!,
      );
      const box = panel().getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(w);
      expect(box.bottom).toBeLessThanOrEqual(h);
    }
  });
});

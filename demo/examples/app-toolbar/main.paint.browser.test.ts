import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { inApp, THEMES } from "../../testing/app-toolbar-app.ts";
import { addShape } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

const RED = "#e03131";
const BLUE = "#1c7ed6";

function setup(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const made = inApp(options, width, height);
  const { root } = made;
  const button = () => root.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
  const panel = () => root.querySelector<HTMLElement>(".p2d-paint-panel")!;
  const dot = () => button().querySelector<HTMLElement>(".p2d-paint-dot")!;
  const fill = () => button().querySelector<HTMLElement>(".p2d-paint-fill")!;
  const bar = () => button().querySelector<HTMLElement>(".p2d-paint-bar");
  const caption = () => button().querySelector(".p2d-caption")?.textContent;
  const radio = (name: string) =>
    panel().querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  const face = (name: string) =>
    radio(name).parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
  const fillTarget = () =>
    panel().querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!;
  return { ...made, button, panel, dot, fill, bar, caption, radio, face, fillTarget };
}

describe("the button of the color and the width", () => {
  it("shows the color of the selected shape, and the one of the next line again after it", () => {
    const { app, dot } = setup({ tool: "move" });
    const shape = addShape(app.drawing, "M100 100L300 300", {
      strokeStyle: "#0ca678",
      lineWidth: 9,
    });
    app.drawing.select([shape]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#0ca678");
    app.drawing.select([]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#1f2328");
  });

  it("is disabled while the app is", () => {
    const { app, button } = setup();
    app.disabled = true;
    expect(button().disabled).toBe(true);
    app.disabled = false;
    expect(button().disabled).toBe(false);
  });

  it("says it in Japanese", () => {
    const { button, panel, caption } = setup({ lang: "ja" });
    expect(caption()).toBe("色");
    expect(button().getAttribute("aria-label")).toBe("色と太さ");
    expect(panel().getAttribute("aria-label")).toBe("色と太さ");
  });

  it("is taken away with the app", () => {
    const { app, container } = setup();
    app.destroy();
    expect(container.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
  });
});

describe("the colors and the widths of the app, behind one button", () => {
  it("is one button named Color and width that shows the line and the fill in use, with the panel closed", () => {
    const { root, button, panel, dot, fill, bar, caption } = setup();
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
    // each with its name over it, which the legend of each already says to a screen reader
    expect(
      [...panel().children].map((child) => [
        child.className,
        child.matches("[aria-hidden]") ? child.textContent : "",
      ]),
    ).toEqual([
      ["p2d-paint-name", "Color"],
      ["p2d-root p2d-palette", ""],
      ["p2d-paint-name", "Width"],
      ["p2d-root p2d-widths", ""],
    ]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe("#1f2328");
    expect(getComputedStyle(dot()).backgroundImage).toContain("rgb(31, 35, 40)");
    expect(fill().dataset.empty).toBe("true");
    expect(caption()).toBe("Color");
    expect(bar()).toBeNull();
  });

  it("opens on a press with the focus on the color that is picked, stays open while a color and a width are picked, and Escape closes it", async () => {
    const { app, button, panel, dot, radio, face } = setup();

    await userEvent.click(button());
    expect(panel().matches(":popover-open")).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(radio("Black"));

    await userEvent.click(face("Red"));
    await userEvent.click(face("Thick"));
    expect(panel().matches(":popover-open")).toBe(true);
    expect([app.drawing.color, app.drawing.lineWidth]).toEqual([RED, 12]);
    expect(dot().style.getPropertyValue("--p2d-swatch")).toBe(RED);

    radio("Thick").focus();
    await userEvent.keyboard("{Escape}");
    expect(panel().matches(":popover-open")).toBe(false);
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside, which also starts the line", async () => {
    const { app, root, button, panel } = setup({}, 390, 640);
    await userEvent.click(button());
    const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;

    await userEvent.click(canvas, { position: { x: 60, y: 60 } });

    expect(panel().matches(":popover-open")).toBe(false);
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("shows the width without colors, the color without widths, and is left out without both", () => {
    const noColors = setup({ colors: false });
    expect(noColors.dot()).toBeNull();
    expect(noColors.fill()).toBeNull();
    expect(noColors.bar()?.checkVisibility()).toBe(true);
    expect(noColors.bar()?.style.getPropertyValue("--p2d-line")).toBe("5");
    expect(noColors.caption()).toBe("Width");
    const noWidths = setup({ lineWidths: false });
    expect(noWidths.dot().checkVisibility()).toBe(true);
    expect(noWidths.bar()).toBeNull();
    expect(noWidths.caption()).toBe("Color");
    const neither = setup({ colors: false, lineWidths: false });
    expect(neither.root.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
    expect(neither.root.dataset.p2dPaint).toBeUndefined();
  });

  it("paintPopover: false lays the colors and the widths out next to the tools, with no button", () => {
    const { root } = setup({ paintPopover: false });
    expect(root.dataset.p2dPaint).toBeUndefined();
    expect(root.querySelector(".p2d-paint-button, .p2d-paint-panel")).toBeNull();
    expect(
      [...root.querySelectorAll(".p2d-app-paint > *")].map((child) => child.className),
    ).toEqual(["p2d-root p2d-palette", "p2d-root p2d-widths"]);
    expect(root.querySelector(".p2d-palette .p2d-chip-face")?.checkVisibility()).toBe(true);
  });

  describe("where it is", () => {
    const box = (element: Element) => element.getBoundingClientRect();

    it("on a wide app, is after the tools in their row, and the panel opens above it over the canvas", async () => {
      const { root, button, panel } = setup({}, 1000);
      const tools = box(root.querySelector(".p2d-toolbar")!);
      const at = box(button());
      expect(at.left).toBeGreaterThanOrEqual(tools.right - 1);
      expect(at.top).toBeGreaterThanOrEqual(tools.top - 1);
      expect(at.bottom).toBeLessThanOrEqual(tools.bottom + 1);

      await userEvent.click(button());
      const open = box(panel());
      expect(open.bottom).toBeLessThanOrEqual(at.top + 1);
      expect(open.top).toBeGreaterThanOrEqual(0);
      expect(open.right).toBeLessThanOrEqual(innerWidth);
    });

    it("on a phone, is at the end of the row of the tools, and the panel opens above it inside the screen", async () => {
      const { root, button, panel } = setup({}, 390, 640);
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
    for (const theme of THEMES) {
      const { container, button, fillTarget } = setup({ theme });
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(button());
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(fillTarget());
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.keyboard("{Escape}");
    }
  });

  it("shows the fill on the button, empty or not, and picks the fill in the panel and beside the tools", async () => {
    const { app, button, dot, face, fillTarget } = setup({ tool: "move" });
    const fillDot = button().querySelector<HTMLElement>(".p2d-paint-fill")!;
    expect(fillDot.dataset.empty).toBe("true");
    expect(dot().dataset.empty).toBeUndefined();

    const fillOnly = addShape(app.drawing, "M10 10L60 10L60 60Z", { fillStyle: RED });
    app.drawing.select([fillOnly]);
    expect(dot().dataset.empty).toBe("true");
    expect(fillDot.dataset.empty).toBeUndefined();
    expect(fillDot.style.getPropertyValue("--p2d-fill")).toBe(RED);

    app.drawing.select([]);
    await userEvent.click(button());
    await userEvent.click(fillTarget());
    await userEvent.click(face("Blue"));
    expect(app.drawing.fill).toBe(BLUE);
    expect(fillDot.style.getPropertyValue("--p2d-fill")).toBe(BLUE);
    expect(fillDot.dataset.empty).toBeUndefined();

    const inline = setup({ paintPopover: false, tool: "rect" });
    await userEvent.click(
      inline.root.querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!,
    );
    await userEvent.click(
      inline.root
        .querySelector<HTMLInputElement>('.p2d-palette input[aria-label="Red"]')!
        .parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!,
    );
    expect(inline.app.drawing.fill).toBe(RED);
  });

  it("keeps the panel in fill mode inside the viewport at desktop and mobile widths", async () => {
    for (const [w, h] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      const { button, panel, fillTarget } = setup({}, w, h);
      await userEvent.click(button());
      await userEvent.click(fillTarget());
      const box = panel().getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(w);
      expect(box.bottom).toBeLessThanOrEqual(h);
    }
  });
});
// 時間を測るための一時的な行

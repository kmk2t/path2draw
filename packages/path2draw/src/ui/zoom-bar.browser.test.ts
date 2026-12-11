import { describe, expect, it } from "vitest";
import { axeViolations, box, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the bar zooms a real drawing and follows its zoom
import { draw } from "../index.ts";
// colocation-ignore: the app places the bar over the canvas and binds the zoom keys and gestures
import { type DrawingAppOptions, mountDrawingApp } from "./app.ts";
// colocation-ignore: the bar follows the words and the disabled state of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
// colocation-ignore: the editor needs the real tools
import { allTools } from "./tools.ts";
import { mountZoomBar } from "./zoom-bar.ts";

function setup(options: Partial<EditorOptions> = {}) {
  const { drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const bar = mountZoomBar(box(), editor);
  later(() => {
    bar.destroy();
    editor.destroy();
  });
  const button = (name: string) =>
    bar.element.querySelector<HTMLButtonElement>(`button[aria-label^="${name}"]`);
  const status = () => bar.element.querySelector("[aria-live]")?.textContent;
  return { drawing, editor, button, status };
}

const click = (b: HTMLButtonElement | null) => (b as HTMLButtonElement).click();

describe("mountZoomBar", () => {
  it("zooms by 1.25 and goes back to 100%, and the percentage is read aloud", () => {
    const { drawing, button, status } = setup();
    expect(button("Reset zoom")?.dataset.zoom).toBe("100%");
    click(button("Zoom in"));
    expect(drawing.zoom).toBe(1.25);
    expect(button("Reset zoom")?.dataset.zoom).toBe("125%");
    expect(button("Reset zoom")?.getAttribute("aria-label")).toBe("Reset zoom 125%");
    expect(status()).toBe("125%");
    click(button("Zoom in"));
    click(button("Zoom in"));
    expect(button("Reset zoom")?.dataset.zoom).toBe("195%");
    click(button("Zoom out"));
    expect(drawing.zoom).toBe(1.5625);
    click(button("Reset zoom"));
    expect(drawing.zoom).toBe(1);
    expect(status()).toBe("100%");
  });

  it("follows a zoom that the page sets, and stops at 1 and 8", () => {
    const { drawing, button } = setup();
    drawing.zoom = 2;
    expect(button("Reset zoom")?.dataset.zoom).toBe("200%");
    for (let i = 0; i < 20; i++) click(button("Zoom in"));
    expect(drawing.zoom).toBe(8);
    expect(button("Reset zoom")?.dataset.zoom).toBe("800%");
    for (let i = 0; i < 30; i++) click(button("Zoom out"));
    expect(drawing.zoom).toBe(1);
  });

  it("uses the words of labels", () => {
    const { button } = setup({ lang: "ja" });
    expect(button("拡大")).not.toBeNull();
    expect(button("縮小")).not.toBeNull();
    expect(button("拡大率を戻す")).not.toBeNull();
  });

  it("is disabled while the editor is", () => {
    const { editor, button } = setup();
    editor.disabled = true;
    expect(button("Zoom in")?.disabled).toBe(true);
    editor.disabled = false;
    expect(button("Zoom in")?.disabled).toBe(false);
  });
});

describe("the zoom bar and the keys in the app", () => {
  function inApp(options: DrawingAppOptions = {}, width = 1000, height = 600) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
    document.body.append(container);
    later(() => container.remove());
    const app = mountDrawingApp(container, options);
    later(() => app.destroy());
    const root = container.querySelector<HTMLElement>(".p2d-app") as HTMLElement;
    const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement;
    canvas.setPointerCapture = () => {};
    const button = (name: string) =>
      root.querySelector<HTMLButtonElement>(`.p2d-zoom button[aria-label^="${name}"]`);
    const status = () => root.querySelector(".p2d-zoom [aria-live]")?.textContent;
    return { app, root, canvas, button, status };
  }

  function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
      composed: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  }

  function drawLine(canvas: HTMLCanvasElement): void {
    const box = canvas.getBoundingClientRect();
    const at = (type: string, x: number, y: number) =>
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
    at("pointerdown", 0.2, 0.2);
    at("pointermove", 0.4, 0.3);
    at("pointermove", 0.6, 0.6);
    at("pointerup", 0.6, 0.6);
  }

  function select(app: ReturnType<typeof inApp>["app"], canvas: HTMLCanvasElement) {
    drawLine(canvas);
    const path = app.drawing.paths[0] as Path2D;
    app.drawing.select(path);
    return path;
  }
  describe("the zoom bar", () => {
    it("sits over the canvas with a 36px button at least, in the corner that fits the width", () => {
      for (const [width, corner] of [
        [1000, "bottom"],
        [390, "top"],
      ] as const) {
        const { root, canvas } = inApp({}, width, 600);
        const bar = root.querySelector(".p2d-zoom") as HTMLElement;
        const paper = canvas.getBoundingClientRect();
        const at = bar.getBoundingClientRect();
        expect(Math.abs(at.right - paper.right)).toBeLessThan(12);
        expect(
          Math.abs(corner === "top" ? at.top - paper.top : paper.bottom - at.bottom),
        ).toBeLessThan(12);
        for (const b of bar.querySelectorAll("button")) {
          expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(36);
          expect(b.getBoundingClientRect().width).toBeGreaterThanOrEqual(36);
        }
      }
    });

    it("has no bar, no zoom keys and no gestures with zoom: false", () => {
      const { app, root, canvas } = inApp({ zoom: false });
      expect(root.querySelector(".p2d-zoom")).toBeNull();
      expect(key(root, "+").defaultPrevented).toBe(false);
      canvas.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -200, bubbles: true, cancelable: true }),
      );
      expect(app.drawing.zoom).toBe(1);
    });

    it("zooms with a Ctrl + wheel by default", () => {
      const { app, canvas } = inApp();
      canvas.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -200, bubbles: true, cancelable: true }),
      );
      expect(app.drawing.zoom).toBeGreaterThan(1);
    });
  });

  describe("the zoom keys", () => {
    it("do nothing in the fields of the inspector", () => {
      const { app, root, canvas } = inApp();
      const path = select(app, canvas);
      const fields = [
        ...root.querySelectorAll<HTMLInputElement>(".p2d-inspector input, .p2d-inspector textarea"),
      ].filter((f) => !["color", "checkbox", "radio", "range"].includes(f.type));
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        for (const name of ["+", "-", "0", "[", "]", "ArrowRight", "ArrowUp"]) {
          expect(key(field, name).defaultPrevented).toBe(false);
        }
      }
      expect(app.drawing.zoom).toBe(1);
      expect(app.drawing.get(path)?.transform.a).toBe(1);
      expect(app.drawing.get(path)?.transform.e).toBe(0);
    });

    it('are heard on the page with shortcuts: "window"', () => {
      const { app } = inApp({ shortcuts: "window" });
      key(document.body, "+");
      expect(app.drawing.zoom).toBe(1.25);
    });
  });

  describe("the keys that resize and move the selected shape", () => {
    it("leave the arrow keys of the list of shapes alone", () => {
      const { app, root, canvas } = inApp();
      const path = select(app, canvas);
      const row = root.querySelector<HTMLElement>(".p2d-layers li") as HTMLElement;
      key(row, "ArrowDown");
      expect(app.drawing.get(path)?.transform.f).toBe(0);
    });

    it("leave the arrow keys of a button alone", () => {
      const { app, root, canvas } = inApp();
      const path = select(app, canvas);
      const radio = root.querySelector<HTMLInputElement>(".p2d-toolbar input") as HTMLInputElement;
      key(radio, "ArrowRight");
      expect(app.drawing.get(path)?.transform.e).toBe(0);
    });
  });

  describe("axe-core finds no violation in the zoom bar", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const labels of ["en", "ja"] as const) {
        for (const width of [1000, 390]) {
          it(`${theme}, ${labels}, ${width}px wide, zoomed in`, async () => {
            const { app, root } = inApp({ theme, lang: labels }, width, 700);
            expect(await axeViolations(root)).toEqual([]);
            app.drawing.zoom = 2;
            expect(await axeViolations(root)).toEqual([]);
          });
        }
      }
    }
  });
});

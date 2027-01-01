import { penTool } from "path2draw";
import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { drawLine, fire, frame, frames, key, setup } from "../../testing/app-main-mount.ts";
import { addShape } from "../../testing/shapes.ts";
import { axeViolations, later, openSettings } from "../../testing/ui.ts";

describe("the options of mountDrawingApp", () => {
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
      expect(app.drawing.shapes[0]?.style.lineWidth).toBe(30);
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
        /"pen", "line", "text", "rect", "roundRect", "ellipse", "eraser", "partEraser", "select", "move", "edit"/,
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
      for (const selector of [
        ".p2d-palette:not(.p2d-inspector *)",
        ".p2d-widths:not(.p2d-inspector *)",
        ".p2d-app-paint",
      ]) {
        expect(part(selector), selector).toBeNull();
      }
      drawLine(canvas);
      const style = app.drawing.shapes[0]?.style;
      expect([style?.strokeStyle, style?.lineWidth]).toEqual(["#e03131", 9]);
    });

    it("colors: false keeps the widths, and lineWidths: false keeps the colors", () => {
      const noColors = setup({ colors: false });
      expect(noColors.part(".p2d-palette:not(.p2d-inspector *)")).toBeNull();
      expect(noColors.part(".p2d-app-paint .p2d-widths")).not.toBeNull();
      const noWidths = setup({ lineWidths: false });
      expect(noWidths.part(".p2d-widths:not(.p2d-inspector *)")).toBeNull();
      expect(noWidths.part(".p2d-app-paint .p2d-palette")).not.toBeNull();
    });

    it("customColor: false leaves out the color input, which is after the colors by default", () => {
      const byDefault = setup();
      const last = byDefault.part(".p2d-palette:not(.p2d-inspector *)")?.lastElementChild;
      expect(last?.querySelector("input[type=color]")?.getAttribute("aria-label")).toBe(
        "Another color",
      );
      expect(
        setup({ customColor: false }).part(".p2d-palette:not(.p2d-inspector *) input[type=color]"),
      ).toBeNull();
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

      it("is in the palette and in the details of the selected shape: line, fill and shadow", () => {
        const { app, root } = setup();
        const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select([shape]);
        expect(root.querySelectorAll(`.p2d-app-paint ${MORE}`)).toHaveLength(1);
        expect(root.querySelectorAll(`.p2d-inspector ${MORE}`)).toHaveLength(2);
      });

      it("customColor: false leaves out the details and the recent colors, in the palette and in the details of the shape", () => {
        const { app, root } = setup({ customColor: false });
        const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select([shape]);
        expect(root.querySelector(MORE)).toBeNull();
        expect(root.querySelector(".p2d-color-recent")).toBeNull();
        expect(root.querySelectorAll(".p2d-inspector .p2d-color-field")).toHaveLength(1);
      });

      it("share the recent colors: one picked in the palette is there in the details of the shape, and the other way round", () => {
        const { app, root } = setup();
        const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select([shape]);
        const chips = (selector: string) =>
          [...root.querySelectorAll<HTMLElement>(`${selector} .p2d-color-chip`)].map(
            (c) => c.dataset.color,
          );
        expect(chips(".p2d-inspector")).toEqual([]);

        change(inside(root, `.p2d-app-paint ${MORE} input[type="text"]`), "#0ca678");
        expect(app.drawing.getByIds([shape])[0]?.style.strokeStyle).toBe("#0ca678");
        expect(chips(".p2d-app-paint")).toEqual(["#0ca678"]);
        expect(chips(".p2d-inspector")).toEqual(["#0ca678", "#0ca678"]);

        const fillMore = root.querySelectorAll<HTMLElement>(`.p2d-inspector ${MORE}`)[0]!;
        change(fillMore.querySelector<HTMLInputElement>('input[type="text"]')!, "#f783ac");
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("#f783ac");
        expect(chips(".p2d-app-paint")).toEqual(["#f783ac", "#0ca678"]);
        fillMore.querySelectorAll<HTMLButtonElement>(".p2d-color-chip")[1]!.click();
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("#0ca678");
        app.drawing.undo();
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("#f783ac");
      });

      it("make a color see-through in the details of the shape, in the SVG too, and Undo takes it back once", () => {
        const { app, root } = setup();
        const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select([shape]);
        const more = inside(root, `.p2d-inspector ${MORE}`);
        const alpha = inside(more, 'input[type="range"]');
        for (const value of ["10", "20", "30"]) {
          alpha.value = value;
          alpha.dispatchEvent(new Event("input", { bubbles: true }));
        }
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("#ffd43b");
        alpha.dispatchEvent(new Event("change", { bubbles: true }));
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("rgba(255, 212, 59, 0.3)");
        inside(root, '.p2d-inspector .p2d-target[data-target="stroke"]').click();
        change(alpha, "50");
        expect(app.drawing.getByIds([shape])[0]?.style.strokeStyle).toBe("rgba(224, 49, 49, 0.5)");
        const svg = app.drawing.toSVG();
        expect(svg).toContain("rgba(255, 212, 59, 0.3)");
        expect(svg).toContain("rgba(224, 49, 49, 0.5)");
        app.drawing.undo();
        expect(app.drawing.getByIds([shape])[0]?.style.strokeStyle).toBe("#e03131");
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("rgba(255, 212, 59, 0.3)");
        app.drawing.undo();
        expect(app.drawing.getByIds([shape])[0]?.style.fillStyle).toBe("#ffd43b");
      });

      it("has no accessibility problems that axe-core finds, unfolded, light or dark, in English or Japanese", async () => {
        for (const [theme, lang] of [
          ["light", "en"],
          ["dark", "ja"],
        ] as const) {
          const { app, root, container } = setup({ lang, theme });
          const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
            strokeStyle: "#e03131",
            fillStyle: "#ffd43b",
            lineWidth: 3,
          });
          app.drawing.select([shape]);
          for (const more of root.querySelectorAll<HTMLDetailsElement>(MORE)) more.open = true;
          const button = root.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
          button.click();
          change(inside(root, `.p2d-app-paint ${MORE} input[type="text"]`), "#0ca678");
          expect(await axeViolations(container)).toEqual([]);
        }
      });

      it("fits a screen 390px wide, with the details of the palette and of the shape unfolded", async () => {
        const { app, root, part } = setup({}, 390, 700);
        const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
          strokeStyle: "#e03131",
          fillStyle: "#ffd43b",
          lineWidth: 3,
        });
        app.drawing.select([shape]);
        part(".p2d-paint-button")!.click();
        await frames();
        const panel = part(".p2d-paint-panel")!;
        for (const more of panel.querySelectorAll<HTMLDetailsElement>(MORE)) more.open = true;
        change(inside(root, `.p2d-app-paint ${MORE} input[type="text"]`), "#0ca678");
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
          const { app, side, toggle } = setup({}, width, 700);
          const shape = addShape(app.drawing, "M20 20L100 20L100 100Z", {
            strokeStyle: "#e03131",
            fillStyle: "#ffd43b",
            lineWidth: 3,
          });
          app.drawing.select([shape]);
          toggle().click();
          if (width < 640) openSettings(side());
          await frames();
          for (const more of side().querySelectorAll<HTMLDetailsElement>(MORE)) {
            more.open = true;
          }
          await frames();
          const inspector = side().querySelector<HTMLElement>(".p2d-inspector")!;
          expect(inspector.checkVisibility()).toBe(true);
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
      const input = part(
        ".p2d-palette:not(.p2d-inspector *) input[type=color]",
      ) as HTMLInputElement;
      input.value = "#0ca678";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      drawLine(canvas);
      expect(app.drawing.shapes[0]?.style.strokeStyle).toBe("#0ca678");
    });

    it("undo: false leaves out Undo and Redo and their keys, and keeps Clear", () => {
      const { app, root, canvas, button } = setup({ undo: false });
      expect(button("Undo")).toBeNull();
      expect(button("Redo")).toBeNull();
      expect(button("New page")).not.toBeNull();
      drawLine(canvas);
      expect(key(root, { key: "z", ctrlKey: true }).defaultPrevented).toBe(false);
      expect(app.drawing.shapes).toHaveLength(1);
    });

    it("clear: false leaves out Clear", () => {
      const { button } = setup({ clear: false });
      expect(button("New page")).toBeNull();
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
      expect(button("Save as PNG image")).not.toBeNull();
      expect(button("Save as SVG (sharp at any size)")).toBeNull();
    });

    it("leaves out the top bar when nothing is in it, and the canvas takes the room", () => {
      const paper = { width: 800, height: 600 };
      const all = setup(paper, 390, 700);
      const none = setup(
        {
          ...paper,
          undo: false,
          clear: false,
          zoom: false,
          export: false,
          layers: false,
          insertImage: false,
        },
        390,
        700,
      );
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
      without.app.drawing.select([without.app.drawing.shapes[0]!.id]);
      expect(key(without.root, { key: "Delete" }).defaultPrevented).toBe(false);
      expect(without.app.drawing.shapes).toHaveLength(1);

      const withMove = setup({ tools: ["pen", "move"] });
      drawLine(withMove.canvas);
      withMove.app.drawing.select([withMove.app.drawing.shapes[0]!.id]);
      key(withMove.root, { key: "Delete" });
      expect(withMove.app.drawing.shapes).toHaveLength(0);
    });

    it("shortcuts: false binds no key", () => {
      const { app, root, canvas } = setup({ shortcuts: false });
      drawLine(canvas);
      key(root, { key: "z", ctrlKey: true });
      key(root, { key: "e" });
      expect(app.drawing.shapes).toHaveLength(1);
      expect(canvas.dataset.tool).toBe("pen");
    });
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

  it("applies initial fill option on both immediate and deferred drawings for shapes and closed polylines", () => {
    const immediate = setup({ width: 400, height: 400, fill: "#1c7ed6", tool: "rect" });
    expect(immediate.app.drawing.fill).toBe("#1c7ed6");
    drawLine(immediate.canvas);
    expect(immediate.app.drawing.shapes[0]?.style.fillStyle).toBe("#1c7ed6");

    const deferred = setup({ fill: "#2f9e44", tool: "roundRect" });
    expect(deferred.app.drawing.fill).toBe("#2f9e44");
    drawLine(deferred.canvas);
    expect(deferred.app.drawing.shapes[0]?.style.fillStyle).toBe("#2f9e44");

    deferred.app.tool = "ellipse";
    drawLine(deferred.canvas);
    expect(deferred.app.drawing.shapes[1]?.style.fillStyle).toBe("#2f9e44");

    deferred.app.tool = "line";
    fire(deferred.canvas, "pointerdown", [0.2, 0.2]);
    fire(deferred.canvas, "pointerup", [0.5, 0.2]);
    fire(deferred.canvas, "pointerdown", [0.5, 0.5]);
    fire(deferred.canvas, "pointerup", [0.5, 0.5]);
    fire(deferred.canvas, "pointerdown", [0.2, 0.2]);
    fire(deferred.canvas, "pointerup", [0.2, 0.2]);
    expect(deferred.app.drawing.shapes[2]?.style.fillStyle).toBe("#2f9e44");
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

  it("is on by default, in the panel of the colors and the widths, and the button of the widths alone shows the one picked", () => {
    const { app: mounted, part } = app({ colors: false });
    const slider = part<HTMLInputElement>(".p2d-paint-panel .p2d-widths input[type=range]")!;
    expect(slider.getAttribute("aria-label")).toBe("Width");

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

  it("is in the row over the tools when paintPopover: false lays the widths out by them", () => {
    const { part } = app({ paintPopover: false });
    const row = part(".p2d-app-controls")!.getBoundingClientRect();
    const tools = part(".p2d-app-tools")!.getBoundingClientRect();
    const slider = part(".p2d-widths input[type=range]")!.getBoundingClientRect();
    expect(slider.width).toBeGreaterThan(40);
    expect(slider.left).toBeGreaterThanOrEqual(row.left);
    expect(slider.right).toBeLessThanOrEqual(row.right);
    expect(slider.bottom).toBeLessThanOrEqual(tools.top);
  });

  it("has the name of the language, and the one of labels", () => {
    expect(
      app({ lang: "ja" }).part(".p2d-widths input[type=range]")?.getAttribute("aria-label"),
    ).toBe("太さ");
    expect(
      app({ labels: { customLineWidth: "Any width" } })
        .part(".p2d-widths input[type=range]")
        ?.getAttribute("aria-label"),
    ).toBe("Any width");
  });
});
// 時間を測るための一時的な行

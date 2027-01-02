import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, frames, key, setup } from "../../testing/app-main-mount.ts";
import { addShape } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

describe("the app", () => {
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
      expect(app.drawing.shapes).toHaveLength(1);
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
      expect(app.drawing.shapes).toHaveLength(1);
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
        expect(app.drawing.shapes).toHaveLength(1);
        expect(document.activeElement).not.toBe(after);
      });

      it("is the column it was beside the canvas: no role, nothing inert, and the focus stays where it was", () => {
        const { root, toggle, side } = setup({}, 1000);
        toggle().focus();
        toggle().click();
        expect(side().checkVisibility()).toBe(true);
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
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
      expect((part(".p2d-layers-close") as HTMLElement).checkVisibility()).toBe(false);
      expect((part(".p2d-app-scrim") as HTMLElement).checkVisibility()).toBe(false);
    });

    it("names the shapes by their kind", () => {
      const { app, canvas, part } = setup({}, 1000);
      drawLine(canvas);
      addShape(app.drawing, "M10 10L100 100", { strokeStyle: "#000" });
      const names = () =>
        [...part(".p2d-layers")!.querySelectorAll(".p2d-layer-name")].map((n) => n.textContent);
      expect(names()).toEqual(["Line", "Pen"]);
    });

    it("leaves Escape to the drawing when the focus is not in the sheet", () => {
      const { app, root, canvas, toggle } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      app.drawing.select([app.drawing.shapes[0]!.id]);
      key(root, { key: "Escape" });
      expect(app.drawing.selection.ids).toEqual([]);
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
    });

    it("shows the path data of the selected shape in the settings sheet, and Escape in its path data keeps the sheet open", async () => {
      const { app, canvas, toggle, side } = setup({}, 390, 700);
      drawLine(canvas);
      toggle().click();
      app.drawing.select([app.drawing.shapes[0]!.id]);
      const inspector = side().querySelector<HTMLElement>(".p2d-inspector")!;
      expect(inspector.checkVisibility()).toBe(false);
      side().querySelector<HTMLButtonElement>(".p2d-open-settings")!.click();
      const tabs = [...side().querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      tabs.find((tab) => tab.textContent === "Position")!.click();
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
      expect(app.drawing.selection.ids).toEqual([app.drawing.shapes[0]!.id]);
    });

    it("scrolls the whole sheet, and keeps the button of the settings in sight under the list", () => {
      const { app, toggle, side } = setup({}, 390, 700);
      for (let i = 0; i < 8; i++) addShape(app.drawing, `M${i} 0L${i} 50`, { strokeStyle: "#000" });
      toggle().click();
      app.drawing.select([app.drawing.shapes[0]!.id]);
      const layers = side().querySelector<HTMLElement>(".p2d-layers")!;
      expect(layers.scrollHeight).toBeGreaterThan(layers.clientHeight);
      const list = side().querySelector<HTMLElement>(".p2d-layer-list")!;
      expect(list.scrollHeight).toBe(list.clientHeight);
      const settings = side().querySelector<HTMLElement>(".p2d-open-settings")!;
      const bottom = () => settings.getBoundingClientRect().bottom;
      expect(bottom()).toBeCloseTo(layers.getBoundingClientRect().bottom, 0);
      layers.scrollTop = layers.scrollHeight;
      expect(bottom()).toBeCloseTo(layers.getBoundingClientRect().bottom, 0);
      expect(list.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        settings.getBoundingClientRect().top + 0.5,
      );
    });

    it("inspector: false leaves out the details, and layers: false the whole list", () => {
      const { app, canvas, part } = setup({ inspector: false }, 1000);
      drawLine(canvas);
      app.drawing.select([app.drawing.shapes[0]!.id]);
      expect(part(".p2d-layers")).not.toBeNull();
      expect(part(".p2d-inspector")).toBeNull();
      const without = setup({ layers: false, inspector: true }, 1000);
      expect(without.part(".p2d-inspector")).toBeNull();
    });

    it("on a wide app, the button opens and closes the column of layers, and Escape leaves it open", () => {
      const { toggle, side } = setup({}, 1000);
      toggle().click();
      expect(side().checkVisibility()).toBe(true);
      toggle().click();
      expect(side().checkVisibility()).toBe(false);
      toggle().click();
      expect(side().checkVisibility()).toBe(true);
      side().focus();
      key(side(), { key: "Escape" });
      expect(side().checkVisibility()).toBe(true);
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
    ).toEqual(["Eraser"]);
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

  it("shows six radio buttons, the face follows the keys o, Shift+R and r, and the ellipse draws", async () => {
    const { app, container, canvas } = mount();
    const shown = () =>
      [...container.querySelectorAll<HTMLElement>(".p2d-tool")]
        .filter((tool) => tool.checkVisibility())
        .map((tool) => tool.dataset.tool);
    expect(shown()).toHaveLength(6);

    press(canvas, "o");
    expect(shown()).toContain("ellipse");
    press(canvas, "R", true);
    expect(shown()).toContain("roundRect");
    press(canvas, "r");
    expect(shown()).toContain("rect");

    await userEvent.click(
      container.querySelector<HTMLElement>('[data-tool="rect"] .p2d-tool-face')!,
    );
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
    expect(app.drawing.shapes).toHaveLength(1);
    const [shape] = Object.values(
      (app.drawing.toJSON() as unknown as { shapes: Record<string, { d: string }> }).shapes,
    );
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MAAZ");
  });

  it("opens the menu on a phone, with the items as tall as a finger and inside the screen", async () => {
    const { container } = mount(390);
    const more = container.querySelector<HTMLElement>('.p2d-tool-more[aria-label="Shapes"]')!;
    await userEvent.click(
      container.querySelector<HTMLElement>('[data-tool="rect"] .p2d-tool-face')!,
    );
    const menu = container.querySelector<HTMLElement>('.p2d-tool-menu[aria-label="Shapes"]')!;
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

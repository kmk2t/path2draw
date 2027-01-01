import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { addShape } from "../../testing/shapes.ts";
import { later, openLayers } from "../../testing/ui.ts";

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
    openLayers(root);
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
    addShape(app.drawing, "M10 10L40 40", { strokeStyle: "#000", lineWidth: 2 });
    const top = addShape(app.drawing, "M50 50L90 90", { strokeStyle: "#000", lineWidth: 2 });

    const rows = () => [...shadow.querySelectorAll<HTMLElement>(".p2d-layer-row")];
    rows()[0]!.focus();
    expect(shadow.activeElement).toBe(rows()[0]);

    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(app.drawing.shapes[0]!.id).toBe(top);
    expect(shadow.activeElement).toBe(rows()[1]);
  });

  it("app.ts: a canvas press takes the focus from a button inside Shadow DOM, not from a text field", () => {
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
    expect(shadow.activeElement).toBe(root);

    const field = document.createElement("input");
    root.append(field);
    field.focus();
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1 }),
    );
    expect(shadow.activeElement).toBe(field);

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

    const shape = addShape(app.drawing, "M10 10L50 50", { strokeStyle: "#abcdef", lineWidth: 2 });
    app.drawing.select([shape]);
    expect(custom.value).toBe("#123456");

    const fillBtn = shadow.querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!;
    fillBtn.click();
    const filled = addShape(app.drawing, "M20 20L60 60Z", {
      strokeStyle: "#000000",
      fillStyle: "#fedcba",
    });
    app.drawing.select([filled]);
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
    app.drawing.changeCanvas({ zoom: 2 });
    canvas.focus();
    expect(shadow.activeElement).toBe(canvas);

    let zoomEvents = 0;
    app.drawing.onChange((c) => {
      if (!c.view) return;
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
    const shape = addShape(app.drawing, "M20 20L100 100", { strokeStyle: "#000", lineWidth: 2 });
    app.drawing.select([shape]);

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
      expect(app.drawing.getByIds([shape])[0]?.transform?.[0]).toBeCloseTo(1.1, 4);
    } finally {
      observer.disconnect();
    }
  });
});
// 時間を測るための一時的な行

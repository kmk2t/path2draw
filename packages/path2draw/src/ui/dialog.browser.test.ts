import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, server, userEvent } from "vitest/browser";
import { type Encoded, stubEncoder } from "../../testing/encoder.ts";
import { axeViolations, later } from "../../testing/ui.ts";
// colocation-ignore: the dialog opens the app, and has the parts that the app has without options
import { mountDrawingApp } from "./app.ts";
import { type DrawingAppDialogOptions, openDrawingAppDialog } from "./dialog.ts";

const dialogs = () => [...document.querySelectorAll<HTMLDialogElement>("dialog.p2d-dialog")];

function theDialog(): HTMLDialogElement {
  const [dialog, ...more] = dialogs();
  expect(more).toHaveLength(0);
  if (!dialog) throw new Error("no dialog is open");
  return dialog;
}

async function open(options: DrawingAppDialogOptions = {}) {
  const result = openDrawingAppDialog(options);
  const dialog = theDialog();
  // the box is measured where the opening animation ends ("opens with an animation" checks that it runs)
  for (const animation of dialog.getAnimations()) animation.finish();
  const canvas = dialog.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const bar = (name: "cancel" | "done") =>
    dialog.querySelector<HTMLButtonElement>(`.p2d-dialog-${name}`)!;
  later(() => {
    if (dialog.isConnected) bar("cancel").click();
  });
  return { result, dialog, canvas, cancel: bar("cancel"), done: bar("done") };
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

function pointAt(target: Element, type: string, x: number, y: number): void {
  const init = { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y };
  target.dispatchEvent(
    type === "click"
      ? new MouseEvent(type, init)
      : new PointerEvent(type, { ...init, isPrimary: true }),
  );
}

const shapes = (dialog: HTMLDialogElement) => dialog.querySelectorAll(".p2d-layer-row").length;

function button(text: string, style: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.textContent = text;
  b.style.cssText = `position:fixed;${style}`;
  document.body.append(b);
  later(() => b.remove());
  return b;
}

const isClosed = () => dialogs().length === 0;

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(async () => {
  await page.viewport(414, 896);
});

describe("openDrawingAppDialog", () => {
  it("opens the app in a modal dialog, and Done resolves with the drawing, its PNG and its SVG", async () => {
    const { result, dialog, canvas, done } = await open();
    expect(dialog.open).toBe(true);
    expect(dialog.matches(":modal")).toBe(true);
    expect(dialog.querySelector(".p2d-export")).not.toBeNull();
    drawLine(canvas);
    const encoded = stubEncoder();
    done.click();
    const r = await result;
    expect(r).not.toBeNull();
    expect(r?.empty).toBe(false);
    expect(encoded.map((e) => e.type)).toEqual(["image/png"]);
    expect(r?.png).toBe(encoded[0]?.blob);
    expect(r?.svg.startsWith("<svg")).toBe(true);
    expect(isClosed()).toBe(true);

    const again = await open({ data: r!.data });
    expect(shapes(again.dialog)).toBe(1);
  });

  it("disables the app and the buttons of the bar while it makes the files, and keeps the focus on Done", async () => {
    const { result, dialog, canvas, cancel, done } = await open();
    drawLine(canvas);
    done.focus();
    done.click();
    expect(done.getAttribute("aria-disabled")).toBe("true");
    expect(cancel.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(done);
    expect(dialog.querySelector<HTMLButtonElement>(".p2d-history button")?.disabled).toBe(true);
    cancel.click();
    expect(dialog.isConnected).toBe(true);
    await result;
  });

  it("is empty after Done without a shape", async () => {
    const { result, done } = await open();
    done.click();
    expect((await result)?.empty).toBe(true);
  });

  it("continues a drawing of the small dialog in the full one", async () => {
    const small = await open({ size: "small" });
    drawLine(small.canvas);
    small.done.click();
    const { data } = (await small.result)!;
    const full = await open({ data });
    expect(shapes(full.dialog)).toBe(1);
  });

  it("has the parts that mountDrawingApp has without options: the options have the same defaults", async () => {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:414px;height:700px";
    document.body.append(container);
    const app = mountDrawingApp(container);
    later(() => {
      app.destroy();
      container.remove();
    });
    const { dialog } = await open();
    const parts = (root: Element) =>
      [
        ".p2d-history",
        ".p2d-export",
        ".p2d-app-toggle",
        ".p2d-toolbar",
        ".p2d-paint-button",
        ".p2d-palette",
        ".p2d-widths",
        ".p2d-zoom",
        ".p2d-layers",
        ".p2d-inspector",
      ].map((selector) => `${selector}: ${root.querySelectorAll(selector).length}`);
    expect(parts(dialog)).toEqual(parts(container));
    expect(parts(dialog)).not.toContain(".p2d-export: 0");
  });

  it("takes the title and the language, and export: false leaves the Download button out as in the app", async () => {
    const { dialog, cancel, done } = await open({ title: "Sign here", lang: "ja", export: false });
    const heading = document.getElementById(dialog.getAttribute("aria-labelledby")!)!;
    expect(heading.textContent).toBe("Sign here");
    expect(cancel.textContent).toBe("やめる");
    expect(done.textContent).toBe("完了");
    expect(dialog.querySelector(".p2d-export")).toBeNull();
  });

  it("names the dialog Drawing by default", async () => {
    const { dialog } = await open();
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe(
      "Drawing",
    );
  });

  describe("resolves with null", () => {
    it("on Cancel", async () => {
      const { result, canvas, cancel } = await open();
      drawLine(canvas);
      cancel.click();
      expect(await result).toBeNull();
      expect(isClosed()).toBe(true);
    });

    it("on Escape", async () => {
      const { result } = await open();
      await userEvent.keyboard("{Escape}");
      expect(await result).toBeNull();
      expect(isClosed()).toBe(true);
    });

    it("when the signal aborts, without asking", async () => {
      const controller = new AbortController();
      const confirmCancel = vi.fn(() => false);
      const { result, canvas } = await open({ signal: controller.signal, confirmCancel });
      drawLine(canvas);
      controller.abort();
      expect(await result).toBeNull();
      expect(confirmCancel).not.toHaveBeenCalled();
      expect(isClosed()).toBe(true);
    });

    it("at once with a signal that has aborted, and opens nothing", async () => {
      expect(await openDrawingAppDialog({ signal: AbortSignal.abort() })).toBeNull();
      expect(isClosed()).toBe(true);
    });

    it("when the browser closes the dialog without a cancel event", async () => {
      const { result, dialog } = await open();
      dialog.close();
      expect(await result).toBeNull();
      expect(isClosed()).toBe(true);
    });
  });

  it("clears the selection on Escape first, and closes on the next Escape", async () => {
    const { result, dialog, canvas } = await open();
    drawLine(canvas);
    await userEvent.click(dialog.querySelector(".p2d-layer-name")!);
    expect(dialog.querySelector('.p2d-layer-row[aria-current="true"]')).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(dialog.isConnected).toBe(true);
    expect(dialog.querySelector('.p2d-layer-row[aria-current="true"]')).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(await result).toBeNull();
  });

  it("closes the panel of the colors and a menu of the tools on Escape first, and itself on the next Escape", async () => {
    const { result, dialog } = await open();
    for (const [button, popup] of [
      [".p2d-paint-button", ".p2d-paint-panel"],
      [".p2d-tool-more", ".p2d-tool-menu"],
    ] as const) {
      const trigger = dialog.querySelector<HTMLButtonElement>(button)!;
      trigger.focus();
      await userEvent.keyboard("{Enter}");
      expect(dialog.querySelector(popup)?.matches(":popover-open")).toBe(true);
      expect(dialog.querySelector(popup)?.contains(document.activeElement)).toBe(true);
      await userEvent.keyboard("{Escape}");
      expect(dialog.querySelector(popup)?.matches(":popover-open")).toBe(false);
      expect(document.activeElement).toBe(trigger);
      expect(dialog.isConnected).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    expect(await result).toBeNull();
  });

  describe("confirmCancel", () => {
    it("keeps the dialog open when it returns false", async () => {
      const confirmCancel = vi.fn(async () => false);
      const { result, dialog, canvas, cancel } = await open({ confirmCancel });
      drawLine(canvas);
      cancel.focus();
      cancel.click();
      await vi.waitFor(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r));
      expect(dialog.isConnected).toBe(true);
      expect(cancel.hasAttribute("aria-disabled")).toBe(false);
      expect(document.activeElement).toBe(cancel);
      confirmCancel.mockResolvedValue(true);
      cancel.click();
      expect(await result).toBeNull();
    });

    it("puts the focus back where it was when it returns false after Escape", async () => {
      const confirmCancel = vi.fn(async () => false);
      const { result, dialog, canvas, cancel } = await open({ confirmCancel });
      drawLine(canvas);
      const tool = dialog.querySelector<HTMLInputElement>(".p2d-radio:checked")!;
      tool.focus();
      await userEvent.keyboard("{Escape}");
      await vi.waitFor(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r));
      expect(dialog.isConnected).toBe(true);
      expect(document.activeElement).toBe(tool);
      confirmCancel.mockResolvedValue(true);
      cancel.click();
      expect(await result).toBeNull();
    });

    it("is not asked when the drawing has not changed", async () => {
      const confirmCancel = vi.fn(() => false);
      const { result, cancel } = await open({ confirmCancel });
      cancel.click();
      expect(await result).toBeNull();
      expect(confirmCancel).not.toHaveBeenCalled();
    });
  });

  it("returns the same promise while it is open, with one dialog", async () => {
    const first = await open();
    const second = openDrawingAppDialog({ size: "small" });
    expect(second).toBe(first.result);
    expect(dialogs()).toHaveLength(1);
    first.cancel.click();
    expect(await second).toBeNull();
    const third = await open();
    expect(third.result).not.toBe(first.result);
  });

  it("gives the focus to the tool in use, where the keys of the app work, and back to the button that had it", async () => {
    const b = button("Draw", "left:20px;top:20px");
    b.focus();
    const { result, dialog, canvas, cancel } = await open();
    const tool = dialog.querySelector<HTMLInputElement>(".p2d-toolbar .p2d-radio:checked");
    expect(tool?.value).toBe("pen");
    expect(document.activeElement).toBe(tool);
    drawLine(canvas);
    tool?.focus();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(shapes(dialog)).toBe(0);
    cancel.click();
    await result;
    expect(document.activeElement).toBe(b);
  });

  it.runIf(server.browser === "chromium")(
    "keeps Done in its own color under the pointer, and darker",
    async () => {
      const { dialog, done } = await open();
      const accent = getComputedStyle(done).backgroundColor;
      await userEvent.hover(done);
      const hovered = getComputedStyle(done).backgroundColor;
      expect(hovered).not.toBe(accent);
      expect(hovered).not.toBe(
        getComputedStyle(dialog.querySelector(".p2d-dialog-bar")!).backgroundColor,
      );
    },
  );

  it("is named by a level-1 heading", async () => {
    const { dialog } = await open({ title: "Sign here" });
    const heading = dialog.querySelector("h1");
    expect(heading?.textContent).toBe("Sign here");
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading?.id);
  });

  it("keeps the scroll in the dialog with CSS, not by changing the page, and leaves nothing but its CSS after", async () => {
    const children = [...document.body.children];
    const style = document.documentElement.getAttribute("style");
    const { result, dialog, cancel } = await open();
    expect(getComputedStyle(dialog).overscrollBehaviorY).toBe("contain");
    expect(getComputedStyle(dialog, "::backdrop").overscrollBehaviorY).toBe("contain");
    expect(document.documentElement.getAttribute("style")).toBe(style);
    cancel.click();
    await result;
    expect([...document.body.children]).toEqual(children);
  });

  it("rejects, and leaves nothing open, when the options of the app are wrong", async () => {
    await expect(openDrawingAppDialog({ tools: [] })).rejects.toThrow(TypeError);
    expect(isClosed()).toBe(true);
    expect(document.documentElement.style.overflow).toBe("");
  });

  describe('size: "full"', () => {
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      it(`fills the viewport of ${width}×${height}`, async () => {
        await page.viewport(width, height);
        const { dialog, done } = await open();
        const box = dialog.getBoundingClientRect();
        expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, width, height]);
        const bar = done.getBoundingClientRect();
        expect(bar.right).toBeLessThanOrEqual(width);
        expect(bar.height).toBeGreaterThanOrEqual(44);
      });
    }
  });

  describe('size: "small"', () => {
    it("opens with an animation: a fade, and a sheet from the bottom on a screen 390px wide", async () => {
      for (const [width, height, name] of [
        [1280, 800, "p2d-dialog-in"],
        [390, 844, "p2d-sheet-in"],
      ] as const) {
        await page.viewport(width, height);
        const result = openDrawingAppDialog({ size: "small" });
        const animations = theDialog().getAnimations();
        expect(animations.map((a) => (a as CSSAnimation).animationName)).toEqual([name]);
        await Promise.all(animations.map((a) => a.finished));
        theDialog().querySelector<HTMLButtonElement>(".p2d-dialog-cancel")!.click();
        expect(await result).toBeNull();
      }
    });

    it("is a box of 400 × 480 in the middle without an anchor", async () => {
      const { dialog } = await open({ size: "small" });
      const box = dialog.getBoundingClientRect();
      expect([box.width, box.height]).toEqual([400, 480]);
      expect(box.left).toBeCloseTo((1280 - 400) / 2, 0);
      expect(box.top).toBeCloseTo((800 - 480) / 2, 0);
    });

    it("opens under the anchor", async () => {
      const anchor = button("Sign", "left:100px;top:40px;width:80px;height:40px");
      const { dialog } = await open({ size: "small", anchor });
      const box = dialog.getBoundingClientRect();
      expect(box.top).toBe(88);
      expect(box.left).toBe(100);
    });

    it("opens over an anchor at the bottom of the screen", async () => {
      const anchor = button("Sign", "left:100px;bottom:20px;width:80px;height:40px");
      const { dialog } = await open({ size: "small", anchor });
      const box = dialog.getBoundingClientRect();
      expect(box.bottom).toBe(anchor.getBoundingClientRect().top - 8);
    });

    it("stays inside the screen with an anchor at the right edge, and follows a resize", async () => {
      const anchor = button("Sign", "right:4px;top:40px;width:80px;height:40px");
      const { dialog } = await open({ size: "small", anchor });
      expect(dialog.getBoundingClientRect().right).toBe(1280 - 16);
      await page.viewport(1000, 800);
      await vi.waitFor(() => expect(dialog.getBoundingClientRect().right).toBe(1000 - 16));
    });

    it("is a sheet from the bottom on a screen 390px wide", async () => {
      await page.viewport(390, 844);
      const anchor = button("Sign", "left:100px;top:40px;width:80px;height:40px");
      const { dialog } = await open({ size: "small", anchor });
      const box = dialog.getBoundingClientRect();
      expect([box.left, box.width, box.bottom, box.height]).toEqual([0, 390, 844, 480]);
    });

    it("closes on a click outside", async () => {
      const { result, dialog } = await open({ size: "small" });
      pointAt(dialog, "pointerdown", 10, 10);
      pointAt(dialog, "click", 10, 10);
      expect(await result).toBeNull();
    });

    it("stays open when a press inside ends outside", async () => {
      const { dialog } = await open({ size: "small" });
      const box = dialog.getBoundingClientRect();
      pointAt(dialog, "pointerdown", box.left + 20, box.top + 100);
      pointAt(dialog, "click", 10, 10);
      await new Promise((r) => setTimeout(r));
      expect(dialog.isConnected).toBe(true);
    });

    it("asks confirmCancel before a click outside closes a changed drawing", async () => {
      const confirmCancel = vi.fn(() => false);
      const { result, dialog, canvas, cancel } = await open({ size: "small", confirmCancel });
      drawLine(canvas);
      pointAt(dialog, "pointerdown", 10, 10);
      pointAt(dialog, "click", 10, 10);
      await vi.waitFor(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
      expect(dialog.isConnected).toBe(true);
      confirmCancel.mockReturnValue(true);
      cancel.click();
      expect(await result).toBeNull();
    });
  });

  describe("axe-core finds no violation", () => {
    type Case = readonly ["full" | "small", "light" | "dark", "en" | "ja"];
    const everyCase: Case[] = (["full", "small"] as const).flatMap((size) =>
      (["light", "dark"] as const).flatMap((theme) =>
        (["en", "ja"] as const).map((labels): Case => [size, theme, labels]),
      ),
    );
    const eachSizeThemeAndLanguageOnce: Case[] = [
      ["full", "light", "en"],
      ["small", "dark", "ja"],
    ];
    const cases = server.browser === "chromium" ? everyCase : eachSizeThemeAndLanguageOnce;
    for (const [size, theme, labels] of cases) {
      it(`${size}, ${theme}, ${labels}`, async () => {
        const { dialog, canvas } = await open({ size, theme, lang: labels });
        drawLine(canvas);
        expect(await axeViolations(dialog)).toEqual([]);
      });
    }
  });

  describe("error handling and Shadow DOM", () => {
    it("rejects asynchronously without throwing synchronously when backgroundImage is not loaded", async () => {
      const unloaded = new Image();
      let syncThrew = false;
      let promise: ReturnType<typeof openDrawingAppDialog> | undefined;
      try {
        promise = openDrawingAppDialog({ backgroundImage: unloaded });
      } catch {
        syncThrew = true;
      }
      expect(syncThrew).toBe(false);
      await expect(promise!).rejects.toThrow(TypeError);
      expect(isClosed()).toBe(true);
    });

    it("closes and rejects without unhandledrejection when PNG encoding fails in complete()", async () => {
      const unhandled: unknown[] = [];
      const onUnhandled = (e: PromiseRejectionEvent) => unhandled.push(e.reason);
      window.addEventListener("unhandledrejection", onUnhandled);
      const offscreen = vi
        .spyOn(OffscreenCanvas.prototype, "convertToBlob")
        .mockRejectedValue(new DOMException("Tainted canvas", "SecurityError"));
      const dom = vi
        .spyOn(HTMLCanvasElement.prototype, "toBlob")
        .mockImplementation((cb) => queueMicrotask(() => cb(null)));
      try {
        const { result, done } = await open();
        done.click();
        await expect(result).rejects.toThrow();
        await new Promise((r) => setTimeout(r));
        expect(unhandled).toEqual([]);
        expect(isClosed()).toBe(true);
        expect(document.documentElement.style.overflow).toBe("");
      } finally {
        offscreen.mockRestore();
        dom.mockRestore();
        window.removeEventListener("unhandledrejection", onUnhandled);
      }
    });

    it("closes and rejects without unhandledrejection when confirmCancel() rejects", async () => {
      const unhandled: unknown[] = [];
      const onUnhandled = (e: PromiseRejectionEvent) => unhandled.push(e.reason);
      window.addEventListener("unhandledrejection", onUnhandled);
      try {
        const confirmCancel = vi.fn(async () => {
          throw new Error("confirm failed");
        });
        const { result, canvas, cancel } = await open({ confirmCancel });
        drawLine(canvas);
        cancel.click();
        await expect(result).rejects.toThrow("confirm failed");
        await new Promise((r) => setTimeout(r));
        expect(unhandled).toEqual([]);
        expect(isClosed()).toBe(true);
        expect(document.documentElement.style.overflow).toBe("");
      } finally {
        window.removeEventListener("unhandledrejection", onUnhandled);
      }
    });

    it("inherits Shadow DOM theme tokens and restores focus when anchor is inside a ShadowRoot", async () => {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:20px;top:20px;--p2d-bg:rgb(12, 34, 56)";
      const shadow = host.attachShadow({ mode: "open" });
      const anchor = document.createElement("button");
      anchor.textContent = "Open";
      shadow.append(anchor);
      document.body.append(host);
      later(() => host.remove());

      anchor.focus();
      const promise = openDrawingAppDialog({ size: "small", anchor });
      const dialog = shadow.querySelector<HTMLDialogElement>("dialog.p2d-dialog")!;
      expect(dialog).not.toBeNull();
      expect(getComputedStyle(dialog).backgroundColor).toBe("rgb(12, 34, 56)");

      dialog.querySelector<HTMLButtonElement>(".p2d-dialog-cancel")!.click();
      expect(await promise).toBeNull();
      expect(shadow.activeElement).toBe(anchor);
    });
  });

  describe("with backgroundImage", () => {
    const WIDTH = 1440;
    const HEIGHT = 900;
    const CELL = 90;
    const WHITE = [255, 255, 255, 255];

    const cellColor = (x: number, y: number) => [
      Math.floor(x / CELL) * 15,
      Math.floor(y / CELL) * 25,
      200,
      255,
    ];

    async function loadedImage(): Promise<HTMLImageElement> {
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
      const image = new Image();
      image.src = canvas.toDataURL();
      await image.decode();
      return image;
    }

    it("gives the PNG of the picture and the lines after Done", async () => {
      const result = openDrawingAppDialog({ backgroundImage: await loadedImage() });
      const dialog = theDialog();
      const encoded = stubEncoder();
      dialog.querySelector<HTMLButtonElement>(".p2d-dialog-done")!.click();
      const done = await result;
      expect(done?.svg).not.toMatch(/<rect|<image/);
      // encoded once: the lines are not made into a PNG of their own first
      expect(encoded).toHaveLength(1);
      const [given] = encoded as [Encoded];
      // no type is a PNG
      expect(given.type ?? "image/png").toBe("image/png");
      expect(done?.png).toBe(given.blob);
      expect([given.raster.width, given.raster.height]).toEqual([WIDTH, HEIGHT]);
      expect(given.pixel(45, 45)).toEqual(WHITE);
      expect(given.pixel(1395, 855)).toEqual(cellColor(1395, 855));
    });
  });
});

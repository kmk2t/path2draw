import type { DrawingData } from "path2draw";
import { type DrawingAppDialogOptions, mountDrawingApp, openDrawingAppDialog } from "path2draw/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server, userEvent } from "vitest/browser";
import { drawingWith, lineShape, saveInAnotherTab } from "../../testing/another-tab.ts";
import { drawLine } from "../../testing/app-pages.ts";
import { type Encoded, stubEncoder } from "../../testing/encoder.ts";
import {
  discardWhenAsked,
  isClosed,
  open,
  pageButton,
  resetViewport,
  shapes,
  theDialog,
} from "../../testing/open-in-dialog-helpers.ts";
import { shapesIn } from "../../testing/page.ts";
import { later, openLayers } from "../../testing/ui.ts";
import { UNREADABLE_SAVES } from "../../testing/unreadable-saves.ts";
import { eventually } from "../../testing/wait.ts";

beforeEach(resetViewport);
afterEach(resetViewport);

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

    const again = await open({ data: r?.data });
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

  it("is empty after Done without a shape, and not empty after a line", async () => {
    stubEncoder();
    const blank = await open();
    blank.done.click();
    expect((await blank.result)?.empty).toBe(true);
    const drawn = await open();
    drawLine(drawn.canvas);
    drawn.done.click();
    expect((await drawn.result)?.empty).toBe(false);
  });

  it("continues a drawing of the small dialog in the full one", async () => {
    stubEncoder();
    const small = await open({ size: "small" });
    drawLine(small.canvas);
    small.done.click();
    const data = (await small.result)?.data;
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
        ".p2d-new-page",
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
    const heading = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    expect(heading?.textContent).toBe("Sign here");
    expect(cancel.textContent).toBe("キャンセル");
    expect(done.textContent).toBe("完了");
    expect(dialog.querySelector(".p2d-export")).toBeNull();
  });

  it("is named Drawing by default, by a level-1 heading", async () => {
    const { dialog } = await open();
    const heading = dialog.querySelector("h1");
    expect(heading?.textContent).toBe("Drawing");
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading?.id);
  });

  describe("resolves with null", () => {
    it("on Cancel", async () => {
      const { result, dialog, canvas, cancel } = await open();
      discardWhenAsked(dialog);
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
    discardWhenAsked(dialog);
    drawLine(canvas);
    openLayers(dialog);
    await userEvent.click(dialog.querySelector(".p2d-layer-name") as HTMLElement);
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
      const trigger = dialog.querySelector<HTMLButtonElement>(button) as HTMLButtonElement;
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
      await eventually(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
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
      const tool = dialog.querySelector<HTMLInputElement>(".p2d-radio:checked") as HTMLInputElement;
      tool.focus();
      await userEvent.keyboard("{Escape}");
      await eventually(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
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

  describe("the question of the dialog itself, without confirmCancel", () => {
    const question = (dialog: HTMLDialogElement) =>
      dialog.querySelector<HTMLElement>('.p2d-dialog-ask [role="alertdialog"]');
    const answer = (dialog: HTMLDialogElement, name: "keep" | "discard") =>
      dialog.querySelector<HTMLButtonElement>(`.p2d-dialog-${name}`) as HTMLButtonElement;

    it("asks before Cancel closes a changed drawing, and Keep drawing goes back to it", async () => {
      const { result, dialog, canvas, cancel } = await open();
      drawLine(canvas);
      cancel.focus();
      cancel.click();
      const asked = question(dialog);
      expect(asked?.textContent).toContain("Discard this drawing?");
      expect(
        document.getElementById(asked?.getAttribute("aria-labelledby") ?? "")?.textContent,
      ).toBe("Discard this drawing?");
      expect(document.activeElement).toBe(answer(dialog, "keep"));
      expect(cancel.getAttribute("aria-disabled")).toBe("true");
      for (const button of [answer(dialog, "keep"), answer(dialog, "discard")]) {
        expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      }
      answer(dialog, "keep").click();
      await eventually(() => expect(cancel.hasAttribute("aria-disabled")).toBe(false));
      expect(question(dialog)).toBeNull();
      expect(dialog.open).toBe(true);
      expect(shapes(dialog)).toBe(1);
      expect(document.activeElement).toBe(cancel);
      cancel.click();
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
    });

    it("Discard closes the dialog without the drawing", async () => {
      const { result, dialog, canvas, cancel } = await open();
      drawLine(canvas);
      cancel.click();
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
      expect(isClosed()).toBe(true);
    });

    it("asks on Escape, and a second Escape keeps the drawing", async () => {
      const { result, dialog, canvas, cancel } = await open();
      drawLine(canvas);
      const tool = dialog.querySelector<HTMLInputElement>(".p2d-radio:checked") as HTMLInputElement;
      tool.focus();
      await userEvent.keyboard("{Escape}");
      await eventually(() => expect(question(dialog)).not.toBeNull());
      await userEvent.keyboard("{Escape}");
      await eventually(() => expect(cancel.hasAttribute("aria-disabled")).toBe(false));
      expect(question(dialog)).toBeNull();
      expect(dialog.open).toBe(true);
      expect(document.activeElement).toBe(tool);
      cancel.click();
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
    });

    it("a click beside the question keeps the drawing", async () => {
      const { result, dialog, canvas, cancel } = await open();
      drawLine(canvas);
      cancel.click();
      (dialog.querySelector(".p2d-dialog-ask") as HTMLElement).click();
      await eventually(() => expect(cancel.hasAttribute("aria-disabled")).toBe(false));
      expect(dialog.open).toBe(true);
      cancel.click();
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
    });

    it("the app and the bar are out of reach while it asks", async () => {
      const { result, dialog, canvas, cancel } = await open();
      drawLine(canvas);
      cancel.click();
      expect((dialog.querySelector(".p2d-dialog-bar") as HTMLElement).inert).toBe(true);
      expect((dialog.querySelector(".p2d-dialog-body") as HTMLElement).inert).toBe(true);
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
    });

    it("does not ask when the drawing has not changed", async () => {
      const { result, dialog, cancel } = await open();
      cancel.click();
      expect(question(dialog)).toBeNull();
      expect(await result).toBeNull();
    });

    it("does not ask with confirmCancel: false", async () => {
      const { result, dialog, canvas, cancel } = await open({ confirmCancel: false });
      drawLine(canvas);
      cancel.click();
      expect(question(dialog)).toBeNull();
      expect(await result).toBeNull();
    });

    it("asks in the language of the app", async () => {
      const { result, dialog, canvas, cancel } = await open({ lang: "ja" });
      drawLine(canvas);
      cancel.click();
      expect(question(dialog)?.textContent).toContain("この絵を破棄しますか？");
      expect(answer(dialog, "keep").textContent).toBe("描き続ける");
      answer(dialog, "discard").click();
      expect(await result).toBeNull();
    });
  });

  it("returns the same promise while it is open, with one dialog", async () => {
    const first = await open();
    const second = openDrawingAppDialog({ size: "small" });
    expect(second).toBe(first.result);
    expect(document.querySelectorAll("dialog.p2d-dialog")).toHaveLength(1);
    first.cancel.click();
    expect(await second).toBeNull();
    const third = await open();
    expect(third.result).not.toBe(first.result);
  });

  it("gives the focus to the tool in use, where the keys of the app work, and back to the button that had it", async () => {
    const b = pageButton("Draw", "left:20px;top:20px");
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
        getComputedStyle(dialog.querySelector(".p2d-dialog-bar") as Element).backgroundColor,
      );
    },
  );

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

  describe("with storageKey", () => {
    const KEY = "p2d-test-dialog-cancel";
    let before: string;

    beforeEach(async () => {
      stubEncoder();
      localStorage.removeItem(KEY);
      const first = await open({ storageKey: KEY });
      drawLine(first.canvas);
      first.done.click();
      await first.result;
      before = localStorage.getItem(KEY) as string;
      expect(before).not.toBeNull();
    });
    afterEach(() => localStorage.removeItem(KEY));

    function saveWithoutTheDelay() {
      const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      hidden.mockRestore();
    }

    async function drawAndSave(options: DrawingAppDialogOptions = {}, save = saveWithoutTheDelay) {
      const opened = await open({ storageKey: KEY, ...options });
      discardWhenAsked(opened.dialog);
      const saved = localStorage.getItem(KEY);
      drawLine(opened.canvas);
      save();
      await eventually(() => expect(localStorage.getItem(KEY)).not.toBe(saved));
      return opened;
    }

    it("puts the saved drawing back on Cancel", async () => {
      const saveAfterTheDelay = () => {};
      const { result, cancel } = await drawAndSave({}, saveAfterTheDelay);
      cancel.click();
      expect(await result).toBeNull();
      expect(localStorage.getItem(KEY)).toBe(before);
    });

    it("removes the key on Cancel when there was nothing saved", async () => {
      localStorage.removeItem(KEY);
      const { result, cancel } = await drawAndSave();
      cancel.click();
      await result;
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("puts the saved drawing back, not data, when both are given", async () => {
      const data: DrawingData = { ...JSON.parse(before), shapes: {} };
      const { result, cancel } = await drawAndSave({ data });
      cancel.click();
      await result;
      expect(localStorage.getItem(KEY)).toBe(before);
    });

    it("puts the saved drawing back on Escape", async () => {
      const { result } = await drawAndSave();
      await userEvent.keyboard("{Escape}");
      expect(await result).toBeNull();
      expect(localStorage.getItem(KEY)).toBe(before);
    });

    it("puts the saved drawing back when the signal aborts", async () => {
      const controller = new AbortController();
      const { result } = await drawAndSave({ signal: controller.signal });
      controller.abort();
      expect(await result).toBeNull();
      expect(localStorage.getItem(KEY)).toBe(before);
    });

    it("keeps the drawing of Done", async () => {
      const { result, done } = await drawAndSave();
      done.click();
      const data = (await result)?.data;
      expect(localStorage.getItem(KEY)).toBe(JSON.stringify(data));
    });

    it("saves the unfinished drawing when the page is hidden", async () => {
      const { canvas } = await open({ storageKey: KEY });
      drawLine(canvas);
      window.dispatchEvent(new Event("pagehide"));
      expect(Object.keys(JSON.parse(localStorage.getItem(KEY) as string).shapes)).toHaveLength(2);
    });

    describe.each(UNREADABLE_SAVES)("that cannot be read: %s", (_, text) => {
      it.each(["cancel", "done"] as const)("keeps it after a line and %s", async (way) => {
        localStorage.setItem(KEY, text);
        const opened = await open({ storageKey: KEY });
        discardWhenAsked(opened.dialog);
        expect(shapes(opened.dialog)).toBe(0);
        drawLine(opened.canvas);
        window.dispatchEvent(new Event("pagehide"));
        const whileOpen = localStorage.getItem(KEY);
        opened[way].click();
        const result = await opened.result;
        expect(result?.empty).toBe(way === "done" ? false : undefined);
        expect([whileOpen, localStorage.getItem(KEY)]).toEqual([text, text]);
      });
    });

    describe("while another tab saves", () => {
      const THEIRS = drawingWith(lineShape("theirs"));

      it.each([
        ["a drawing", THEIRS],
        ["a drawing that cannot be read", UNREADABLE_SAVES[0][1]],
        ["nothing: it removes the key", null],
      ])("keeps what it saved on Cancel: %s", async (_, text) => {
        const { result, canvas, cancel } = await drawAndSave();
        saveInAnotherTab(KEY, text);
        drawLine(canvas);
        window.dispatchEvent(new Event("pagehide"));
        cancel.click();
        expect(await result).toBeNull();
        expect(localStorage.getItem(KEY)).toBe(text);
      });

      it.each([
        ["what it saved while the page was in the back/forward cache", THEIRS],
        ["the drawing from before when it saved nothing in that time", undefined],
      ])("puts back on Cancel %s", async (_, theirs) => {
        const { result, canvas, cancel } = await drawAndSave();
        drawLine(canvas);
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        if (theirs) localStorage.setItem(KEY, theirs);
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        cancel.click();
        await result;
        expect(localStorage.getItem(KEY)).toBe(theirs ?? before);
      });

      it("gives both on Done", async () => {
        const { result, canvas, done } = await drawAndSave();
        saveInAnotherTab(KEY, THEIRS);
        drawLine(canvas);
        done.click();
        const data = (await result)?.data;
        expect(shapesIn(JSON.stringify(data))).toBe(2);
        expect(localStorage.getItem(KEY)).toBe(JSON.stringify(data));
      });
    });

    it("resolves with null when the saved drawing cannot be put back", async () => {
      const { result, cancel } = await drawAndSave();
      const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      try {
        cancel.click();
        expect(await result).toBeNull();
        expect(isClosed()).toBe(true);
      } finally {
        full.mockRestore();
      }
    });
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
      await expect(promise).rejects.toThrow(TypeError);
      expect(isClosed()).toBe(true);
    });

    it("closes and rejects without unhandledrejection when PNG encoding fails in Done", async () => {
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
      const dialog = shadow.querySelector<HTMLDialogElement>("dialog.p2d-dialog");
      expect(dialog).not.toBeNull();
      if (!dialog) return;
      expect(getComputedStyle(dialog).backgroundColor).toBe("rgb(12, 34, 56)");

      (dialog.querySelector(".p2d-dialog-cancel") as HTMLButtonElement).click();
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
      (dialog.querySelector(".p2d-dialog-done") as HTMLButtonElement).click();
      const done = await result;
      expect(done?.svg).not.toMatch(/<rect|<image/);
      expect(encoded).toHaveLength(1);
      const [given] = encoded as [Encoded];
      expect(given.type ?? "image/png").toBe("image/png");
      expect(done?.png).toBe(given.blob);
      expect([given.raster.width, given.raster.height]).toEqual([WIDTH, HEIGHT]);
      expect(given.pixel(45, 45)).toEqual(WHITE);
      expect(given.pixel(1395, 855)).toEqual(cellColor(1395, 855));
    });
  });
});

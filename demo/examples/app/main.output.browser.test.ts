import type { DrawingApp, DrawingAppOptions, ExportedFile } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { drawLine, fire, forget, KEY, SAVE_DELAY_MS, setup } from "../../testing/app-main-mount.ts";
import { saveSvgButton } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { later } from "../../testing/ui.ts";
import { READABLE_SAVE, UNREADABLE_SAVES } from "../../testing/unreadable-saves.ts";
import { eventually } from "../../testing/wait.ts";

describe("what the app gives back", () => {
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
      expect(app.drawing.shapes).toHaveLength(2);
    });

    it("is called once for Undo, for Clear and for hiding a shape in the list", async () => {
      const onChange = vi.fn();
      const { app, canvas, button, side } = setup({ onChange });
      drawLine(canvas);
      drawLine(canvas);
      onChange.mockClear();
      button("Undo")!.click();
      expect(onChange).toHaveBeenCalledTimes(1);
      button("New page")!.click();
      await eventually(() => expect(onChange).toHaveBeenCalledTimes(2));
      expect(app.drawing.shapes).toHaveLength(0);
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
      button("Save as SVG (sharp at any size)")!.click();
      saveSvgButton(document).click();
      await eventually(() => expect(button("Save as PNG image")!.disabled).toBe(false));
      button("Save as PNG image")!.click();
      await eventually(() => expect(files).toHaveLength(2));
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
      const svg = button("Save as SVG (sharp at any size)")!;
      const png = button("Save as PNG image")!;
      const menu = button("Save")!;
      svg.click();
      saveSvgButton(document).click();
      await eventually(() => expect(onExport).toHaveBeenCalledTimes(1));
      expect([menu.disabled, svg.disabled, png.disabled]).toEqual([true, true, true]);
      png.click();
      done();
      await eventually(() => expect(menu.disabled).toBe(false));
      expect([svg.disabled, png.disabled]).toEqual([false, false]);
      expect(onExport).toHaveBeenCalledTimes(1);
    });

    it("says so when the promise it returns is rejected, and the menu can be used again", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      later(() => logged.mockRestore());
      const offline = new Error("offline");
      const { canvas, button, part } = setup({
        clear: false,
        insertImage: false,
        onExport: () => Promise.reject(offline),
      });
      drawLine(canvas);
      button("Save as SVG (sharp at any size)")!.click();
      saveSvgButton(document).click();
      await eventually(() =>
        expect(part(".p2d-notice-box")?.textContent).toBe("Could not save the file"),
      );
      expect(button("Save")!.disabled).toBe(false);
      expect(logged).toHaveBeenCalledWith(offline);
    });

    it("downloads when there is no onExport", async () => {
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      later(() => click.mockRestore());
      const { canvas, button } = setup();
      drawLine(canvas);
      button("Save as SVG (sharp at any size)")!.click();
      saveSvgButton(document).click();
      await eventually(() => expect(click).toHaveBeenCalledTimes(1));
      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("drawing.svg");
    });
  });

  it("asks confirmClear before Clear", async () => {
    const confirmClear = vi.fn(() => false);
    const { app, canvas, button } = setup({ confirmClear });
    drawLine(canvas);
    button("New page")!.click();
    await Promise.resolve();
    expect(confirmClear).toHaveBeenCalledTimes(1);
    expect(app.drawing.shapes).toHaveLength(1);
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
      expect(second.app.drawing.shapes).toHaveLength(1);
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

    const failToSave = () => {
      const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      later(() => setItem.mockRestore());
      return setItem;
    };
    const NOT_KEPT = "The drawing could not be kept here. Save it as a file";

    it("says once that the drawing could not be saved, and again only after a save that worked", () => {
      forget();
      fakeTimers();
      const { canvas, part } = setup({ storageKey: KEY });
      const drawAndWait = () => {
        drawLine(canvas);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        return part(".p2d-notice-box")?.textContent;
      };
      expect(drawAndWait()).toBeUndefined();
      const full = failToSave();
      expect(drawAndWait()).toBe(NOT_KEPT);
      expect(drawAndWait()).toBeUndefined();
      expect(full).toHaveBeenCalledTimes(2);
      full.mockRestore();
      expect(drawAndWait()).toBeUndefined();
      failToSave();
      expect(drawAndWait()).toBe(NOT_KEPT);
    });

    it.each([
      ["in Japanese", { lang: "ja" }, "絵をここに残せませんでした。ファイルに保存してください"],
      ["in your own words", { labels: { saveFailed: "Too big" } }, "Too big"],
      ["without Clear and Insert image", { clear: false, insertImage: false }, NOT_KEPT],
    ] as const)("says that the drawing could not be saved %s", (_, options, words) => {
      forget();
      fakeTimers();
      const { canvas, part } = setup({ storageKey: KEY, ...options });
      failToSave();
      drawLine(canvas);
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(part(".p2d-notice-box")?.textContent).toBe(words);
    });

    it("keeps the notice of a failed save inside a narrow app", () => {
      forget();
      fakeTimers();
      const { canvas, part, root } = setup({ storageKey: KEY }, 320);
      failToSave();
      drawLine(canvas);
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      const box = part(".p2d-notice-box")!.getBoundingClientRect();
      const app = root.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(app.left);
      expect(box.right).toBeLessThanOrEqual(app.right);
    });

    it("removes the key when the drawing has no shape", () => {
      forget();
      fakeTimers();
      const { app, canvas } = setup({ storageKey: KEY });
      drawLine(canvas);
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(localStorage.getItem(KEY)).not.toBeNull();
      app.drawing.remove(app.drawing.shapes.map((s) => s.id));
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
      expect(app.drawing.shapes).toHaveLength(0);
      drawLine(canvas);
      expect(app.drawing.shapes).toHaveLength(1);
    });

    describe("with a saved drawing that cannot be read", () => {
      const NOT_OPENED = "The saved drawing could not be opened. It is kept as it was";
      const openOn = (text: string, options: DrawingAppOptions = {}) => {
        forget();
        fakeTimers();
        localStorage.setItem(KEY, text);
        const opened = setup({ storageKey: KEY, ...options });
        return { ...opened, notice: () => opened.part(".p2d-notice-box")?.textContent };
      };

      it.each(UNREADABLE_SAVES)("keeps it, and says so: %s", (_, text) => {
        const { app, canvas, notice } = openOn(text);
        expect(app.drawing.shapes).toHaveLength(0);
        const first = notice();
        drawLine(canvas);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(localStorage.getItem(KEY)).toBe(text);
        expect([first, notice()]).toEqual([NOT_OPENED, NOT_KEPT]);
        drawLine(canvas);
        app.destroy();
        expect(localStorage.getItem(KEY)).toBe(text);
      });

      const [, unreadable] = UNREADABLE_SAVES[0];

      it("keeps it when the new drawing is emptied again, with nothing to tell", () => {
        const { app, canvas, notice } = openOn(unreadable);
        drawLine(canvas);
        app.drawing.undo();
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(localStorage.getItem(KEY)).toBe(unreadable);
        expect(notice()).toBeUndefined();
      });

      it("keeps what another tab saves in its place", () => {
        const { canvas } = openOn(unreadable);
        localStorage.setItem(KEY, READABLE_SAVE);
        drawLine(canvas);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(localStorage.getItem(KEY)).toBe(READABLE_SAVE);
      });

      it("saves again once the page has removed the key", () => {
        const { app, canvas } = openOn(unreadable);
        localStorage.removeItem(KEY);
        for (let strokes = 1; strokes <= 2; strokes++) {
          drawLine(canvas);
          vi.advanceTimersByTime(SAVE_DELAY_MS);
          expect(localStorage.getItem(KEY)).toBe(JSON.stringify(app.drawing));
        }
      });

      it.each([
        [
          "in Japanese",
          { lang: "ja" },
          "保存した絵を開けませんでした。元の絵はそのまま残しています",
        ],
        ["in your own words", { labels: { openFailed: "Too new" } }, "Too new"],
        ["on a paper of its own size", { width: 300, height: 200 }, NOT_OPENED],
        ["on a paper with one side given", { width: 300 }, NOT_OPENED],
      ] as const)("says that it could not be opened %s", (_, options, words) => {
        expect(openOn(unreadable, options).notice()).toBe(words);
      });

      it.each(["", "null"])("saves over %j, which holds no drawing", (text) => {
        const { app, canvas, notice } = openOn(text);
        expect(notice()).toBeUndefined();
        drawLine(canvas);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(localStorage.getItem(KEY)).toBe(JSON.stringify(app.drawing));
      });

      it("opens a drawing it can read without a notice, and saves over it", () => {
        const { app, canvas, notice } = openOn(READABLE_SAVE);
        expect(app.drawing.shapes).toHaveLength(1);
        expect(notice()).toBeUndefined();
        drawLine(canvas);
        vi.advanceTimersByTime(SAVE_DELAY_MS);
        expect(localStorage.getItem(KEY)).toBe(JSON.stringify(app.drawing));
      });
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
      expect(app.drawing.shapes).toHaveLength(1);
      expect([app.drawing.width, app.drawing.height]).toEqual([300, 200]);
    });
  });
});
// 時間を測るための一時的な行

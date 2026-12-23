import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { drawingWith, lineShape, saveInAnotherTab } from "../../testing/another-tab.ts";
import { drawLine, fire, forget, KEY, SAVE_DELAY_MS, setup } from "../../testing/app-main-mount.ts";
import { shapesIn } from "../../testing/page.ts";
import { later } from "../../testing/ui.ts";
import { UNREADABLE_SAVES } from "../../testing/unreadable-saves.ts";

const A = lineShape("a");
const B = lineShape("b", "M 300 300 L 500 300");
const [, UNREADABLE] = UNREADABLE_SAVES[0];

function openOn(saved: string | null, options: DrawingAppOptions = {}) {
  forget();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  later(() => vi.useRealTimers());
  if (saved !== null) localStorage.setItem(KEY, saved);
  const onChange = vi.fn();
  const opened = setup({ storageKey: KEY, width: 800, height: 600, onChange, ...options });
  const { drawing } = opened.app;
  return {
    ...opened,
    drawing,
    onChange,
    ids: () => drawing.shapes.map((shape) => shape.id).sort(),
    notice: () => opened.part(".p2d-notice-box")?.textContent,
  };
}

const waitForSave = () => vi.advanceTimersByTime(SAVE_DELAY_MS);
const savedIds = () => Object.keys(JSON.parse(localStorage.getItem(KEY) ?? "{}").shapes).sort();

describe("the same storageKey in two tabs", () => {
  it("shows a shape the other tab added, with no step of Undo, no onChange and no save", () => {
    const { drawing, onChange, ids } = openOn(drawingWith(A));
    const theirs = drawingWith(A, B);
    saveInAnotherTab(KEY, theirs);
    expect(ids()).toEqual(["a", "b"]);
    expect(drawing.getByIds(["b"])).toMatchObject([B]);
    expect(drawing.canUndo).toBe(false);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    later(() => setItem.mockRestore());
    waitForSave();
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(setItem).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe(theirs);
  });

  it("replaces a shape the other tab changed, and keeps the size of the paper", () => {
    const { drawing } = openOn(drawingWith(A));
    const moved = lineShape("a", "M 50 50 L 60 60");
    saveInAnotherTab(KEY, JSON.stringify({ ...JSON.parse(drawingWith(moved)), width: 300 }));
    expect(drawing.shapes).toMatchObject([moved]);
    expect(drawing.width).toBe(800);
  });

  it("removes a shape the other tab removed, also from the selection", () => {
    const { drawing, ids } = openOn(drawingWith(A, B), { tool: "select" });
    drawing.select(["a", "b"]);
    saveInAnotherTab(KEY, drawingWith(B));
    expect(ids()).toEqual(["b"]);
    expect(drawing.selection.ids).toEqual(["b"]);
  });

  it("removes every shape when the key is removed", () => {
    const { ids, part } = openOn(drawingWith(A, B));
    saveInAnotherTab(KEY, null);
    expect(ids()).toEqual([]);
    expect(part(".p2d-app-hint")?.hidden).toBe(false);
  });

  it("removes every shape when the other tab clears localStorage", () => {
    const { ids } = openOn(drawingWith(A));
    localStorage.removeItem(KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
    expect(ids()).toEqual([]);
  });

  it("does not bring back or lose what the other tab changed with Undo and Redo", () => {
    const { drawing, canvas, ids } = openOn(drawingWith(A));
    drawLine(canvas);
    waitForSave();
    const mine = drawing.shapes.find((shape) => shape.id !== "a");
    if (!mine) throw new Error("no line was drawn");
    saveInAnotherTab(KEY, drawingWith(B, mine));
    drawing.undo();
    expect(ids()).toEqual(["b"]);
    drawing.redo();
    expect(ids()).toEqual(["b", mine.id].sort());
  });

  it("ignores another key and sessionStorage", () => {
    const { ids } = openOn(drawingWith(A));
    localStorage.setItem(KEY, drawingWith(B));
    for (const init of [
      { key: `${KEY}-2`, storageArea: localStorage },
      { key: KEY, storageArea: sessionStorage },
    ]) {
      window.dispatchEvent(new StorageEvent("storage", { newValue: drawingWith(B), ...init }));
    }
    expect(ids()).toEqual(["a"]);
  });

  it("does nothing after destroy()", () => {
    const { app, drawing } = openOn(drawingWith(A));
    app.destroy();
    const before = JSON.stringify(drawing);
    saveInAnotherTab(KEY, drawingWith(B));
    waitForSave();
    expect(JSON.stringify(drawing)).toBe(before);
    expect(localStorage.getItem(KEY)).toBe(drawingWith(B));
  });

  it("ignores the event of a save that this tab has already written over", () => {
    const { canvas, ids } = openOn(drawingWith(A));
    drawLine(canvas);
    waitForSave();
    drawLine(canvas);
    const before = ids();
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: KEY,
        newValue: drawingWith(B),
        storageArea: localStorage,
      }),
    );
    expect(ids()).toEqual(before);
  });

  describe("with a change here that is not saved yet", () => {
    it("keeps the last line, and saves it with the shapes of the other tab", () => {
      const { canvas, ids } = openOn(drawingWith(A));
      drawLine(canvas);
      saveInAnotherTab(KEY, drawingWith(B));
      expect(ids()).toHaveLength(2);
      expect(ids()).toContain("b");
      expect(savedIds()).toEqual(["b"]);
      waitForSave();
      expect(savedIds()).toEqual(ids());
    });

    it("keeps the last line when the key is removed", () => {
      const { canvas, ids } = openOn(drawingWith(A));
      drawLine(canvas);
      saveInAnotherTab(KEY, null);
      expect(ids()).toHaveLength(1);
      expect(ids()).not.toContain("a");
      waitForSave();
      expect(savedIds()).toEqual(ids());
    });

    it("does not bring back a shape that was removed here", () => {
      const { drawing, ids } = openOn(drawingWith(A));
      drawing.remove(["a"]);
      saveInAnotherTab(KEY, drawingWith(A, B));
      waitForSave();
      expect([ids(), savedIds()]).toEqual([["b"], ["b"]]);
    });
  });

  describe("with a save of the other tab that no event told about", () => {
    const comeBack = () =>
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    it("shows it when the page comes back from the back/forward cache, as with the event", () => {
      const { drawing, onChange, ids } = openOn(drawingWith(A));
      const theirs = drawingWith(B);
      localStorage.setItem(KEY, theirs);
      comeBack();
      expect(ids()).toEqual(["b"]);
      expect(drawing.canUndo).toBe(false);
      waitForSave();
      expect(onChange).not.toHaveBeenCalled();
      expect(localStorage.getItem(KEY)).toBe(theirs);
    });

    it("removes every shape when the page comes back and the key is gone", () => {
      const { ids } = openOn(drawingWith(A));
      localStorage.removeItem(KEY);
      comeBack();
      expect(ids()).toEqual([]);
    });

    it("keeps their new shape when a line is drawn here", () => {
      const { drawing, canvas, ids } = openOn(drawingWith(A));
      localStorage.setItem(KEY, drawingWith(A, B));
      drawLine(canvas);
      waitForSave();
      expect(savedIds()).toHaveLength(3);
      expect(savedIds()).toEqual(expect.arrayContaining(["a", "b"]));
      expect(ids()).toEqual(savedIds());
      drawing.undo();
      expect(ids()).toEqual(["a", "b"]);
      expect(drawing.canUndo).toBe(false);
    });

    it("does not bring back the shape they removed when a line is drawn here", () => {
      const { canvas, ids } = openOn(drawingWith(A, B));
      localStorage.setItem(KEY, drawingWith(B));
      drawLine(canvas);
      waitForSave();
      expect(savedIds()).toHaveLength(2);
      expect(savedIds()).not.toContain("a");
      expect(ids()).toEqual(savedIds());
    });

    it("saves the whole drawing again after the page itself removed the key", () => {
      const { canvas, ids } = openOn(drawingWith(A));
      localStorage.removeItem(KEY);
      drawLine(canvas);
      waitForSave();
      expect(savedIds()).toHaveLength(2);
      expect(savedIds()).toContain("a");
      expect(ids()).toEqual(savedIds());
    });
  });

  describe("while a tool is pressed", () => {
    it("goes on with the line", () => {
      const { canvas, ids } = openOn(drawingWith(A));
      fire(canvas, "pointerdown", [0.2, 0.2]);
      fire(canvas, "pointermove", [0.4, 0.3]);
      saveInAnotherTab(KEY, drawingWith(B));
      fire(canvas, "pointermove", [0.6, 0.6]);
      fire(canvas, "pointerup", [0.6, 0.6]);
      expect(ids()).toHaveLength(2);
      expect(ids()).toContain("b");
      waitForSave();
      expect(savedIds()).toEqual(ids());
    });

    it("leaves a shape that is being moved where it is when the other tab changed only others", () => {
      const { drawing, canvas, ids } = openOn(drawingWith(A), { tool: "select" });
      const transform = () => drawing.getByIds(["a"])[0]?.transform;
      fire(canvas, "pointerdown", [50 / 800, 50 / 600]);
      fire(canvas, "pointermove", [150 / 800, 50 / 600]);
      fire(canvas, "pointermove", [250 / 800, 50 / 600]);
      saveInAnotherTab(KEY, drawingWith(A, B));
      fire(canvas, "pointerup", [250 / 800, 50 / 600]);
      expect(ids()).toEqual(["a", "b"]);
      expect(transform()?.[4]).toBeCloseTo(200, 0);
    });
  });

  describe("with a drawing of the other tab that cannot be read", () => {
    it.each(UNREADABLE_SAVES)("changes nothing here and never writes over it: %s", (_, text) => {
      const { app, canvas, ids, notice } = openOn(drawingWith(A));
      saveInAnotherTab(KEY, text);
      expect(ids()).toEqual(["a"]);
      expect(notice()).toBeUndefined();
      drawLine(canvas);
      waitForSave();
      expect(localStorage.getItem(KEY)).toBe(text);
      expect(notice()).toBe("The drawing could not be kept here. Save it as a file");
      drawLine(canvas);
      app.destroy();
      expect(localStorage.getItem(KEY)).toBe(text);
    });

    it("does not write over it with a save that was waiting, also before the event comes", () => {
      const { canvas } = openOn(drawingWith(A));
      drawLine(canvas);
      localStorage.setItem(KEY, UNREADABLE);
      waitForSave();
      expect(localStorage.getItem(KEY)).toBe(UNREADABLE);
    });

    it("does not write over one with path data it cannot draw", () => {
      const { canvas, ids } = openOn(drawingWith(A));
      const text = drawingWith(B, lineShape("c", "M 10 10 X 5"));
      saveInAnotherTab(KEY, text);
      expect(ids()).toEqual(["b"]);
      drawLine(canvas);
      waitForSave();
      expect(localStorage.getItem(KEY)).toBe(text);
    });

    it("takes in the next one it can read, and saves the lines drawn in between with it", () => {
      const { canvas, ids } = openOn(UNREADABLE);
      drawLine(canvas);
      waitForSave();
      expect(localStorage.getItem(KEY)).toBe(UNREADABLE);
      saveInAnotherTab(KEY, drawingWith(B));
      expect(ids()).toHaveLength(2);
      waitForSave();
      expect(savedIds()).toEqual(ids());
      expect(shapesIn(localStorage.getItem(KEY))).toBe(2);
    });
  });
});

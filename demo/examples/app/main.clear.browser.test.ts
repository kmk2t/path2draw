import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, key, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

describe("Clear without a question", () => {
  const drawThree = (canvas: HTMLCanvasElement) => {
    for (let i = 0; i < 3; i++) drawLine(canvas);
  };

  it("clears at once, with no dialog, and offers Undo, which brings the 3 shapes back", () => {
    const dialog = vi.spyOn(window, "confirm");
    later(() => dialog.mockRestore());
    const { app, root, canvas, button, part } = setup();
    drawThree(canvas);
    expect(part(".p2d-notice-box")).toBeNull();

    button("Erase everything")!.click();
    expect(dialog).not.toHaveBeenCalled();
    expect(root.querySelector("dialog[open]")).toBeNull();
    expect(app.drawing.shapes).toHaveLength(0);
    const notice = part(".p2d-notice-box")!;
    expect(notice.textContent).toBe("Everything erasedUndo");
    expect(part(".p2d-notice")!.getAttribute("aria-live")).toBe("polite");

    part(".p2d-notice-undo")!.click();
    expect(app.drawing.shapes).toHaveLength(3);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("says it in Japanese, and the button is 元に戻す", () => {
    const { canvas, button, part } = setup({ lang: "ja" });
    drawLine(canvas);
    button("全部消す")!.click();
    expect(part(".p2d-notice-box")!.textContent).toBe("全部消しました元に戻す");
  });

  it("is also undone by one Ctrl+Z, and the notice goes with it", () => {
    const { app, root, canvas, button, part } = setup();
    drawThree(canvas);
    button("Erase everything")!.click();
    key(root, { key: "z", ctrlKey: true });
    expect(app.drawing.shapes).toHaveLength(3);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("is also undone by the Undo button of the toolbar", () => {
    const { app, canvas, button, part } = setup();
    drawThree(canvas);
    button("Erase everything")!.click();
    button("Undo")!.click();
    expect(app.drawing.shapes).toHaveLength(3);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("goes away when a new stroke is drawn", () => {
    const { app, canvas, button, part } = setup();
    drawThree(canvas);
    button("Erase everything")!.click();
    expect(part(".p2d-notice-box")).not.toBeNull();
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("goes away after 6 seconds", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    later(() => vi.useRealTimers());
    const { canvas, button, part } = setup();
    drawLine(canvas);
    button("Erase everything")!.click();
    vi.advanceTimersByTime(5999);
    expect(part(".p2d-notice-box")).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("stays while the focus or the pointer is on it, and goes 6 seconds after they leave", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    later(() => vi.useRealTimers());
    const { root, canvas, button, part } = setup();
    drawLine(canvas);
    button("Erase everything")!.click();
    const box = part(".p2d-notice-box")!;
    const undo = part(".p2d-notice-undo")!;
    undo.focus();
    box.dispatchEvent(new PointerEvent("pointerenter"));
    vi.advanceTimersByTime(10_000);
    expect(part(".p2d-notice-box")).not.toBeNull();
    root.focus();
    vi.advanceTimersByTime(10_000);
    expect(part(".p2d-notice-box")).not.toBeNull();
    box.dispatchEvent(new PointerEvent("pointerleave"));
    vi.advanceTimersByTime(5999);
    expect(part(".p2d-notice-box")).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("puts the focus on Undo of the toolbar after its own Undo", async () => {
    const { app, canvas, button, part } = setup();
    drawThree(canvas);
    button("Erase everything")!.click();
    part(".p2d-notice-undo")!.focus();
    await userEvent.keyboard("{Enter}");
    expect(app.drawing.shapes).toHaveLength(3);
    expect(part(".p2d-notice-box")).toBeNull();
    expect(document.activeElement).toBe(button("Undo"));
  });

  it("puts the focus on the app when it goes away with the focus in it", async () => {
    const { app, root, canvas, button, part } = setup();
    drawThree(canvas);
    button("Erase everything")!.click();
    part(".p2d-notice-undo")!.focus();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(app.drawing.shapes).toHaveLength(3);
    expect(part(".p2d-notice-box")).toBeNull();
    expect(document.activeElement).toBe(root);
  });

  it("starts the 6 seconds again at a second Clear", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    later(() => vi.useRealTimers());
    const { app, canvas, button, part } = setup();
    drawLine(canvas);
    button("Erase everything")!.click();
    vi.advanceTimersByTime(4000);
    app.drawing.undo();
    drawLine(canvas);
    button("Erase everything")!.click();
    vi.advanceTimersByTime(4000);
    expect(part(".p2d-notice-box")).not.toBeNull();
    vi.advanceTimersByTime(2000);
    expect(part(".p2d-notice-box")).toBeNull();
  });

  it("is not shown when confirmClear says no, and is shown when it says yes", async () => {
    const answers = [false, true];
    const { app, canvas, button, part } = setup({ confirmClear: () => answers.shift()! });
    drawLine(canvas);
    button("Erase everything")!.click();
    await Promise.resolve();
    expect(part(".p2d-notice-box")).toBeNull();
    button("Erase everything")!.click();
    await eventually(() => expect(app.drawing.shapes).toHaveLength(0));
    expect(part(".p2d-notice-box")).not.toBeNull();
  });

  it("has no place for a notice when nothing can show one, and none is left after destroy", () => {
    const nothingToTell = { clear: false, insertImage: false, export: false, trace: false };
    expect(setup(nothingToTell).part(".p2d-notice")).toBeNull();
    expect(setup({ ...nothingToTell, clear: true }).part(".p2d-notice")).not.toBeNull();
    const { app, canvas, button, root } = setup();
    drawLine(canvas);
    button("Erase everything")!.click();
    app.destroy();
    expect(root.isConnected).toBe(false);
  });

  it("passes axe with the notice open", async () => {
    const { root, canvas, button } = setup();
    drawLine(canvas);
    button("Erase everything")!.click();
    await userEvent.hover(canvas);
    expect(await axeViolations(root)).toEqual([]);
  });
});

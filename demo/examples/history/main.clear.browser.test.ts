import { describe, expect, it } from "vitest";
import { $, button, drag, frames, isDark, isWhite, key, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page history, Clear and the buttons", () => {
  it("keeps the buttons and the hint right: Clear is one undo step, and nothing to undo is harmless", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    // undo, redo, clear disabled, hint hidden
    const state = () => [
      button("undo").disabled,
      button("redo").disabled,
      button("clear").disabled,
      $<HTMLElement>("#hint").hidden,
    ];
    const rows = [100, 200, 300];
    const dark = () => rows.map((y) => isDark(canvas, 200, y));
    const white = () => rows.map((y) => isWhite(canvas, 200, y));
    await frames();
    expect(state()).toEqual([true, true, true, false]);
    key({ key: "z", ctrlKey: true }); // nothing to undo
    key({ key: "y", ctrlKey: true }); // nothing to redo
    expect(state()).toEqual([true, true, true, false]);

    for (const y of rows) {
      await drag(canvas, [
        [100, y],
        [300, y],
      ]);
    }
    expect(dark()).toEqual([true, true, true]);
    expect(state()).toEqual([false, true, false, true]);

    button("clear").click();
    await frames();
    expect(white()).toEqual([true, true, true]);
    expect(state()).toEqual([false, true, true, false]);

    button("undo").click(); // one step brings all three back
    await frames();
    expect(dark()).toEqual([true, true, true]);
    expect(state()).toEqual([false, false, false, true]);

    button("redo").click();
    await frames();
    expect(white()).toEqual([true, true, true]);
    expect(state()).toEqual([false, true, true, false]);
  });
});

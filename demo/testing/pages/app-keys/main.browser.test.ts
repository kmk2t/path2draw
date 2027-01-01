import { describe, expect, it } from "vitest";
import { dragOn, LINE, press } from "../../app-layers-mount.ts";
import { appCanvas, frames, openPage } from "../../page.ts";
import html from "./index.html?raw";

describe("the page app-keys", () => {
  it("hears the keys on the whole page: undo, redo and the key of a tool", async () => {
    openPage(html);
    await import("./main.ts");
    const canvas = appCanvas();
    const rows = () => document.querySelectorAll(".p2d-layer-row").length;
    const tool = () =>
      document.querySelector<HTMLInputElement>(".p2d-toolbar input:checked")?.value;
    expect(rows()).toBe(1);
    dragOn(canvas, LINE);
    await frames();
    expect(rows()).toBe(2);
    expect(press(document.body, "z", { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(rows()).toBe(1);
    press(document.body, "z", { ctrlKey: true, shiftKey: true });
    expect(rows()).toBe(2);
    expect(tool()).toBe("pen");
    press(document.body, "l");
    expect(tool()).toBe("line");
  });
});
// 時間を測るための一時的な行

import { describe, expect, it } from "vitest";
import {
  $,
  around,
  drag,
  frames,
  isWhite,
  openPage,
  reduceMotion,
  uncaptured,
} from "../../testing/page.ts";
import html from "./index.html?raw";

const button = (id: string) => $<HTMLButtonElement>(`#${id}`);
const isBlue = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).some(([r, , b]) => r < 100 && b > 150);

describe("the eraser of the page room", () => {
  it("erases the other one's line on both copies, and the undo of that line then changes nothing", async () => {
    reduceMotion();
    openPage(html);
    await import("./main.ts");
    const ann = uncaptured($<HTMLCanvasElement>("#ann-board"));
    const bo = uncaptured($<HTMLCanvasElement>("#bo-board"));
    await drag(ann, [
      [100, 150],
      [300, 150],
    ]);
    expect(isBlue(bo, 200, 150)).toBe(true);
    button("bo-eraser").click();
    expect(button("bo-eraser").getAttribute("aria-pressed")).toBe("true");
    expect(button("bo-pen").getAttribute("aria-pressed")).toBe("false");
    await drag(bo, [
      [200, 100],
      [200, 200],
    ]);
    expect(isWhite(bo, 200, 150)).toBe(true);
    expect(isWhite(ann, 200, 150)).toBe(true);
    expect($("#status").textContent).toBe("Bo sent 1 shape.");

    expect(button("ann-undo").disabled).toBe(false);
    button("ann-undo").click();
    await frames();
    expect(isWhite(ann, 200, 150)).toBe(true);
    expect(isWhite(bo, 200, 150)).toBe(true);
    expect(button("ann-undo").disabled).toBe(true);

    button("bo-undo").click();
    await frames();
    expect(isBlue(bo, 200, 150)).toBe(true);
    expect(isBlue(ann, 200, 150)).toBe(true);
  });
});
// 時間を測るための一時的な行

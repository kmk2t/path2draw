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

const isBlue = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).some(([r, , b]) => r < 100 && b > 150);
const isOrange = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).some(([r, , b]) => r > 200 && b < 100);

describe("the page room", () => {
  it("shows a line drawn on one copy on the other in the color of who drew it, and each undo takes back only its own", async () => {
    reduceMotion();
    openPage(html);
    await import("./main.ts");
    const ann = uncaptured($<HTMLCanvasElement>("#ann-board"));
    const bo = uncaptured($<HTMLCanvasElement>("#bo-board"));
    const button = (id: string) => $<HTMLButtonElement>(`#${id}`);
    expect(button("ann-undo").disabled).toBe(true);
    expect($("#status").textContent).toContain("Draw on either copy");

    await drag(ann, [
      [100, 150],
      [300, 150],
    ]);
    expect(isBlue(ann, 200, 150)).toBe(true);
    expect(isBlue(bo, 200, 150)).toBe(true);
    expect($("#status").textContent).toBe("Ann sent 1 shape.");
    expect(button("ann-undo").disabled).toBe(false);
    expect(button("bo-undo").disabled).toBe(true);

    await drag(bo, [
      [100, 400],
      [300, 400],
    ]);
    expect(isOrange(bo, 200, 400)).toBe(true);
    expect(isOrange(ann, 200, 400)).toBe(true);
    expect($("#status").textContent).toBe("Bo sent 1 shape.");

    button("ann-undo").click();
    await frames();
    expect(isWhite(ann, 200, 150)).toBe(true);
    expect(isWhite(bo, 200, 150)).toBe(true);
    expect(isOrange(ann, 200, 400)).toBe(true);
    expect(isOrange(bo, 200, 400)).toBe(true);

    button("bo-move").click();
    expect(button("bo-move").getAttribute("aria-pressed")).toBe("true");
    expect(button("bo-pen").getAttribute("aria-pressed")).toBe("false");
    await drag(bo, [
      [200, 400],
      [200, 500],
    ]);
    expect(isWhite(ann, 200, 400)).toBe(true);
    expect(isOrange(ann, 200, 500)).toBe(true);
  });

  it("names each button with the copy it is in", async () => {
    reduceMotion();
    openPage(html);
    await import("./main.ts?second-visit");
    const name = (id: string) =>
      ($(`#${id}`).getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((part) => $(`#${part}`).textContent)
        .join(" ");
    expect(name("ann-undo")).toBe("Undo Ann");
    expect(name("bo-undo")).toBe("Undo Bo");
    expect(name("ann-eraser")).toBe("Eraser Ann");
    expect(name("bo-eraser")).toBe("Eraser Bo");
  });
});
// 時間を測るための一時的な行

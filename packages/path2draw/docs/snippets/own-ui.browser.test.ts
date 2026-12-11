import { describe, expect, it } from "vitest";
import { drawAcross, pixel } from "../../testing/docs-app.ts";
import { frames, page, red } from "../../testing/docs-page.ts";
import ownUiHtml from "./own-ui.html?raw";

describe("README of the repository", () => {
  it("own-ui: the pen draws in the red of drawing.color, and Undo takes the line away", async () => {
    const canvas = page(ownUiHtml);
    await import("./own-ui.ts");
    await frames();
    expect(red(pixel(canvas, 0.5, 0.5))).toBe(false);

    await drawAcross(canvas);
    expect(red(pixel(canvas, 0.5, 0.5))).toBe(true);

    (document.querySelector("#undo") as HTMLButtonElement).click();
    await frames();
    expect(red(pixel(canvas, 0.5, 0.5))).toBe(false);
  });
});

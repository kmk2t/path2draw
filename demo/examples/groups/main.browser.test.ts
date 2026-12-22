import { describe, expect, it, vi } from "vitest";
import { $, appCanvas, button, fire, frames, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page groups", () => {
  it("ungroups and groups the face in the app, and on its own canvas", async () => {
    openPage(html);
    await import("./main.ts");
    await frames();
    const app = appCanvas();
    const inBar = (name: string) =>
      $<HTMLButtonElement>(`.p2d-selection button[aria-label="${name}"]:not([hidden])`);
    fire(app, "pointerdown", 80, 200);
    fire(app, "pointerup", 80, 200);
    await frames();
    inBar("Ungroup").click();
    expect(inBar("Group")).not.toBeNull();
    inBar("Group").click();
    expect(inBar("Ungroup")).not.toBeNull();

    const board = $<HTMLCanvasElement>("#board");
    board.setPointerCapture = () => {};
    const drawn = vi.spyOn(board.getContext("2d")!, "stroke");
    const strokes = async () => {
      drawn.mockClear();
      await frames();
      return drawn.mock.calls.length;
    };
    fire(board, "pointerdown", 80, 200);
    fire(board, "pointerup", 80, 200);
    await frames();
    button("duplicate").click();
    expect(await strokes()).toBeGreaterThanOrEqual(8);
  });
});

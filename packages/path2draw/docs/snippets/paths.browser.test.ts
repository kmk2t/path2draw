import { describe, expect, it } from "vitest";
import { around, blue, board, frames, page, red } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("paths: add, paths, pathAt, remove, undo, and a double click removes the top shape", async () => {
    page();
    await import("./paths.ts");
    await frames();
    // (50, 30) is on the red ring and inside the blue triangle
    expect(around(50, 30).some(red)).toBe(true);
    expect(around(50, 30).some(blue)).toBe(true);

    board().dispatchEvent(
      new MouseEvent("dblclick", {
        bubbles: true,
        clientX: board().getBoundingClientRect().left + 25,
        clientY: board().getBoundingClientRect().top + 15,
      }),
    );
    await frames();
    expect(around(50, 30).some(blue)).toBe(true); // the ring is gone; the triangle shows
    expect(around(50, 30).some(red)).toBe(false);
  });
});

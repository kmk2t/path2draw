import { describe, expect, it } from "vitest";
import { drag, fire, frames, isDark, isWhite, page } from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("eraser-cursor: a circle follows the pointer, goes when it leaves, and the eraser still erases", async () => {
    page();
    await import("./eraser-cursor.ts");
    await frames();
    const exampleLineMiddle = [400, 300] as const;
    const exampleLineFarFromEraser = [300, 300] as const;
    const eraserRadius = 12;
    const firstPointer = [200, 100] as const;
    const secondPointer = [500, 100] as const;
    const firstCircleEdge = [firstPointer[0] + eraserRadius, firstPointer[1]] as const;
    const secondCircleEdge = [secondPointer[0] + eraserRadius, secondPointer[1]] as const;
    expect(isDark(...exampleLineMiddle)).toBe(true);
    expect(isWhite(...firstCircleEdge)).toBe(true);

    fire("pointermove", ...firstPointer);
    await frames();
    expect(isWhite(...firstCircleEdge)).toBe(false);
    expect(isWhite(...firstPointer)).toBe(true);

    fire("pointermove", ...secondPointer);
    await frames();
    expect(isWhite(...firstCircleEdge)).toBe(true);
    expect(isWhite(...secondCircleEdge)).toBe(false);

    fire("pointerleave", ...secondPointer);
    await frames();
    expect(isWhite(...secondCircleEdge)).toBe(true);

    await drag([
      [exampleLineMiddle[0], exampleLineMiddle[1] - 20],
      [exampleLineMiddle[0], exampleLineMiddle[1] + 20],
    ]);
    expect(isWhite(...exampleLineFarFromEraser)).toBe(true);
  });
});

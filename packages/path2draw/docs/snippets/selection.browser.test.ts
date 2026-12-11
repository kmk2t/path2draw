import { describe, expect, it } from "vitest";
import { around, blue, fire, frames, isWhite, orange, page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("selection: the outline shows on the pressed shape, follows the drag, and goes when nothing is pressed", async () => {
    page();
    await import("./selection.ts");
    await frames();
    const leftEdge = [100, 175] as const;
    const inside = [150, 175] as const;
    const by = 100;
    const leftEdgeMoved = [leftEdge[0] + by, leftEdge[1] + by] as const;
    const insideMoved = [inside[0] + by, inside[1] + by] as const;
    const emptyPlace = [700, 100] as const;
    expect(around(...inside).some(blue)).toBe(true);
    expect(around(...leftEdge).some(orange)).toBe(false);

    fire("pointerdown", ...inside);
    await frames();
    expect(around(...leftEdge).some(orange)).toBe(true);

    fire("pointermove", ...insideMoved);
    await frames();
    expect(around(...leftEdgeMoved).some(orange)).toBe(true);
    expect(isWhite(...leftEdge)).toBe(true);

    fire("pointerup", ...insideMoved);
    await frames();
    expect(around(...leftEdgeMoved).some(orange)).toBe(true);
    expect(around(...insideMoved).some(blue)).toBe(true);

    fire("pointerdown", ...emptyPlace);
    fire("pointerup", ...emptyPlace);
    await frames();
    expect(around(...leftEdgeMoved).some(orange)).toBe(false);
    expect(around(...insideMoved).some(blue)).toBe(true);
  });
});

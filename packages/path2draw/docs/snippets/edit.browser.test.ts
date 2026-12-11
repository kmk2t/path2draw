import { describe, expect, it, vi } from "vitest";
import { around, blue, board, fire, frames, orange, page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("edit: the selected triangle has a handle on its corner, a drag moves that corner, and a press on the line selects the line", async () => {
    page();
    vi.spyOn(console, "log").mockImplementation(() => {});
    await import("./edit.ts");
    await frames();
    const unitsPerCssPx = 800 / board().clientWidth;
    const handleRadius = 5 * unitsPerCssPx;
    const ringOf = (x: number, y: number) => around(x, y - handleRadius);
    const triangleCorner = [700, 150] as const;
    const movedTo = [740, 100] as const;
    const lineCorner = [300, 150] as const;
    expect(ringOf(...triangleCorner).some(blue)).toBe(true);
    expect(ringOf(...lineCorner).some(blue)).toBe(false);
    expect(around(625, 200).every(orange)).toBe(true);

    fire("pointerdown", ...triangleCorner);
    fire("pointermove", ...movedTo);
    fire("pointerup", ...movedTo);
    await frames();
    expect(ringOf(...movedTo).some(blue)).toBe(true);
    expect(ringOf(...triangleCorner).some(blue)).toBe(false);
    const insideTheTriangleOnlyAfterTheMove = [710, 115] as const;
    expect(around(...insideTheTriangleOnlyAfterTheMove).every(orange)).toBe(true);

    fire("pointerdown", ...lineCorner);
    fire("pointerup", ...lineCorner);
    await frames();
    expect(ringOf(...lineCorner).some(blue)).toBe(true);
    expect(ringOf(...movedTo).some(blue)).toBe(false);
    expect(console.log).toHaveBeenLastCalledWith("a shape is selected");
  });
});

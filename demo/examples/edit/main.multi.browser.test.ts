import { describe, expect, it } from "vitest";
import { editBoard, LINE, path, RECT_STYLE } from "../../testing/edit-board.ts";

const RECT = "M100 100L300 100L300 250L100 250Z";

describe("editTool: several shapes selected", () => {
  it("shows one dashed frame and no point handles, and a press on one shape selects it alone with its handles", () => {
    const b = editBoard([
      path(RECT, { style: RECT_STYLE }),
      path("M400 400L700 400", { style: LINE }),
    ]);
    b.drawing.select([b.idOf(0), b.idOf(1)]);
    b.paint();
    expect(b.drawing.selection.ids).toEqual([b.idOf(0), b.idOf(1)]);
    expect(b.handleAt(300, 100)).toBe(false);
    expect(b.handleAt(400, 400)).toBe(false);
    expect(b.handleCounts()).toEqual({ nodes: 0, controls: 0 });
    const gap = 4 * b.unitsPerPixel + 4 / 2;
    const outer = { left: 100 - gap, top: 100 - gap, right: 700 + gap, bottom: 400 + gap };
    expect(b.dashedFrameAround(outer)).toBe(true);

    b.tap([200, 100]);
    expect(b.drawing.selection.ids).toEqual([b.idOf(0)]);
    expect(b.handleAt(300, 100)).toBe(true);
    expect(b.handleAt(400, 400)).toBe(false);
    expect(b.dashedFrameAround({ ...outer, right: 300 + gap, bottom: 250 + gap })).toBe(true);
    expect(b.dashedFrameAround({ left: 330, top: 270, right: 790, bottom: 590 })).toBe(false);
  });
});
// 時間を測るための一時的な行

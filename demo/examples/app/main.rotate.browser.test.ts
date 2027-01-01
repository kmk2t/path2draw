import { describe, expect, it } from "vitest";
import { press as pressKey } from "../../testing/app-layers-mount.ts";
import { paperBox } from "../../testing/paper.ts";
import { FILLED, RECT, selectApp, type XY } from "../../testing/select-app.ts";

const FROM_THE_LINE_CSS_PX = 28;

function handleOf({ drawing, canvas }: ReturnType<typeof selectApp>): { at: XY; center: XY } {
  const { left, right, top, bottom } = drawing.selection.bounds as DOMRectReadOnly;
  const out = (FROM_THE_LINE_CSS_PX * drawing.width) / paperBox(canvas).width;
  const x = (left + right) / 2;
  return { at: [x, top - out], center: [x, (top + bottom) / 2] };
}

describe("the handle that rotates, in the Select tool of the app", () => {
  it("turns a text, which a double press still opens to change", () => {
    const t = selectApp([
      {
        id: "words",
        d: "M0 0H200V96H0Z",
        style: { fillStyle: "#e03131" },
        text: { value: "Hello", size: 80, family: "sans-serif" },
        transform: [1, 0, 0, 1, 200, 200],
      },
    ]);
    t.drawing.select(["words"]);
    const { at, center } = handleOf(t);
    t.drag(at, [center[0] + 100, center[1]]);
    const [cos, sin] = t.shape("words").transform ?? [];
    expect([cos, sin]).toEqual([expect.closeTo(0, 3), expect.closeTo(1, 3)]);
    t.pressTwice(center);
    expect(t.field()?.value).toBe("Hello");
  });

  it("puts the shape back with Escape during the drag", () => {
    const t = selectApp([{ id: "r", d: RECT, style: FILLED }]);
    t.drawing.select(["r"]);
    const { at, center } = handleOf(t);
    const to: XY = [center[0] + 100, center[1]];
    t.down(at);
    t.fire("pointermove", to);
    pressKey(t.canvas, "Escape");
    t.fire("pointerup", to);
    expect(t.shape("r").transform).toBeUndefined();
  });

  it("does not turn anything while the app is disabled", () => {
    const t = selectApp([{ id: "r", d: RECT, style: FILLED }]);
    t.drawing.select(["r"]);
    const { at, center } = handleOf(t);
    t.app.disabled = true;
    t.drag(at, [center[0] + 100, center[1]]);
    expect(t.shape("r").transform).toBeUndefined();
  });
});
// 時間を測るための一時的な行

import { moveTool, penTool } from "path2draw";
import { describe, expect, it, vi } from "vitest";
import { board, boxOf, finger, mouse, type Pointer, pen, saved } from "../../testing/pen-input.ts";
import { addShape } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const setup = (options: { touchAction?: string; tool?: ReturnType<typeof penTool> } = {}) => {
  const b = board({
    background: "#ffffff",
    tool: options.tool ?? penTool({ strokeStyle: "#111111", lineWidth: 10 }),
  });
  return b;
};

function withTouchAction(touchAction: string) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
  canvas.style.touchAction = touchAction;
  document.body.append(canvas);
  canvas.setPointerCapture = () => {};
  later(() => canvas.remove());
  return board({ tool: penTool({ strokeStyle: "#111111", lineWidth: 10 }) }, canvas);
}

/** The pen reports pressure 0 when it is lifted */
function penStroke(b: ReturnType<typeof setup>, y: number, pressure: number, liftedAt = 0): void {
  const withPressure = (value: number) => ({ pressure: value });
  b.fire("pointerdown", [100, y], pen, withPressure(pressure));
  for (const x of [200, 300, 400, 500]) b.fire("pointermove", [x, y], pen, withPressure(pressure));
  b.fire("pointerup", [520, y], pen, withPressure(liftedAt));
}

const widthOf = (b: ReturnType<typeof setup>, index: number): number =>
  b.drawing.shapes[index]?.style.lineWidth as number;

describe("pen", () => {
  it("the pressure of a pen changes the width of the line, and a mouse and a touch give the width asked for", () => {
    const b = setup();
    penStroke(b, 100, 0.2);
    penStroke(b, 300, 0.9);
    b.stroke(
      [
        [100, 500],
        [200, 500],
        [300, 500],
      ],
      mouse(0),
    );
    b.stroke(
      [
        [100, 550],
        [200, 550],
        [300, 550],
      ],
      finger(1, true),
    );
    expect(b.drawing.shapes).toHaveLength(4);
    expect(widthOf(b, 0)).toBeLessThan(widthOf(b, 1));
    expect(widthOf(b, 2)).toBe(10);
    expect(widthOf(b, 3)).toBe(10);
  });

  it("the pressure 0 that a pen reports when it is lifted does not count", () => {
    const lifted = setup();
    penStroke(lifted, 100, 0.5, 0);
    const held = setup();
    penStroke(held, 100, 0.5, 0.5);
    expect(widthOf(lifted, 0)).toBeGreaterThan(0);
    expect(widthOf(lifted, 0)).toBeCloseTo(widthOf(held, 0), 6);
  });

  it("what the tool wrote for a pen and for a mouse is saved as it is, one shape each", () => {
    const b = setup();
    penStroke(b, 100, 0.5);
    b.stroke(
      [
        [100, 300],
        [200, 300],
        [300, 300],
      ],
      mouse(0),
    );
    const data = saved(b.drawing);
    const lines = Object.values(data.shapes);
    expect(lines).toHaveLength(2);
    expect(data).toEqual(JSON.parse(JSON.stringify(b.drawing.toJSON())));
    for (const line of lines) expect(line.d).toBeTruthy();
    const [first, second] = b.drawing.shapes;
    expect(first?.d).toMatch(/^M100 100/);
    expect(second?.d).toMatch(/^M100 300/);
    // The curve is relative: it ends 200 right of its start, which is 300 300
    expect(second?.d).toMatch(/ 200 0$/);
  });

  it("a pen stroke is one undo step, and the line goes away with it", () => {
    const b = setup();
    penStroke(b, 100, 0.5);
    expect(b.drawing.shapes).toHaveLength(1);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the tolerance function of a tool gets the pointer event: a pen and a touch can reach farther than a mouse", () => {
    const seen: { pointerType: string; pressure: number }[] = [];
    const b = board({
      tool: moveTool({
        tolerance: (event) => {
          seen.push({ pointerType: event.pointerType, pressure: event.pressure });
          return event.pointerType === "touch" ? 30 : 4;
        },
      }),
    });
    const line = addShape(b.drawing, "M100 100L300 100", { strokeStyle: "#000", lineWidth: 4 });
    b.fire("pointerdown", [200, 120], mouse(0));
    b.fire("pointerup", [200, 120], mouse(0));
    expect(b.drawing.selection.ids).toEqual([]);
    b.fire("pointerdown", [200, 120], finger(1, true));
    b.fire("pointerup", [200, 120], finger(1, true));
    expect(b.drawing.selection.ids).toEqual([line]);
    b.fire("pointerdown", [200, 100], pen, { pressure: 0.5 });
    b.fire("pointerup", [200, 100], pen, { pressure: 0 });
    expect(seen.map((s) => s.pointerType)).toEqual(["mouse", "touch", "pen"]);
    expect(seen[2]?.pressure).toBe(0.5);
  });
});

describe("touch", () => {
  it("a second finger put down while the first draws does not start another line", () => {
    const b = setup();
    // An error in a listener does not reach the test, only `window`
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent): void => {
      e.preventDefault();
      errors.push(e.error);
    };
    window.addEventListener("error", onError);
    later(() => window.removeEventListener("error", onError));

    b.fire("pointerdown", [100, 100], finger(1, true));
    b.fire("pointermove", [200, 100], finger(1, true));
    b.fire("pointerdown", [100, 500], finger(2, false));
    b.fire("pointermove", [200, 500], finger(2, false));
    b.fire("pointermove", [300, 100], finger(1, true));
    b.fire("pointerup", [200, 500], finger(2, false));
    expect(b.drawing.active).toBe(true);
    b.fire("pointerup", [300, 100], finger(1, true));

    expect(errors).toEqual([]);
    expect(b.drawing.shapes).toHaveLength(1);
    expect(b.drawing.active).toBe(false);
    expect(b.drawing.toSVG()).not.toMatch(/\b500\b/);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a second finger alone (not the primary pointer) draws nothing", () => {
    const b = setup();
    b.fire("pointerdown", [100, 100], finger(2, false));
    b.fire("pointerup", [100, 100], finger(2, false));
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("pointercancel (the system took the gesture) leaves no line and no undo step", () => {
    const b = setup();
    const changes = vi.fn();
    b.drawing.onChange((c) => {
      if (Object.keys(c.shapes).length > 0) changes();
    });
    b.fire("pointerdown", [100, 100], finger(1, true));
    b.fire("pointermove", [200, 150], finger(1, true));
    b.fire("pointermove", [300, 100], finger(1, true));
    expect(b.drawing.shapes).toHaveLength(0);
    b.fire("pointercancel", [300, 100], finger(1, true));

    expect(b.drawing.active).toBe(false);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
    expect(b.drawing.toSVG()).not.toMatch(/<(path|polyline)/);

    const settled = changes.mock.calls.length;
    b.fire("pointerup", [300, 100], finger(1, true));
    expect(b.drawing.shapes).toHaveLength(0);
    expect(changes).toHaveBeenCalledTimes(settled);
    b.stroke(
      [
        [100, 100],
        [200, 100],
      ],
      finger(3, true),
    );
    expect(b.drawing.shapes).toHaveLength(1);
  });
});

describe("mouse", () => {
  it("the right and the middle buttons do not draw, and the left button does", () => {
    const b = setup();
    for (const button of [2, 1]) {
      const down = b.fire("pointerdown", [100, 100], mouse(button));
      b.fire("pointermove", [200, 100], mouse(button));
      b.fire("pointerup", [200, 100], mouse(button));
      expect(down.defaultPrevented).toBe(false);
      expect(b.drawing.shapes).toHaveLength(0);
      expect(b.drawing.active).toBe(false);
    }
    expect(b.drawing.canUndo).toBe(false);

    b.stroke(
      [
        [100, 100],
        [200, 100],
      ],
      mouse(0),
    );
    expect(b.drawing.shapes).toHaveLength(1);
  });

  it("the line goes on when the pointer leaves the canvas and comes back", () => {
    const b = setup();
    // A real browser sends events to the captured element even outside it. A synthetic event
    // has no active pointer to capture, so check that the capture is asked for, and that the line goes on past the edge.
    const capture = vi.spyOn(b.canvas, "setPointerCapture");
    const who: Pointer = mouse(0);
    b.fire("pointerdown", [700, 300], who);
    expect(capture).toHaveBeenCalledWith(who.pointerId);
    b.fire("pointermove", [790, 300], who);
    b.fire("pointerleave", [900, 300], who);
    b.fire("pointermove", [900, -100], who);
    expect(b.drawing.active).toBe(true);
    b.fire("pointermove", [600, 200], who);
    b.fire("pointerup", [500, 200], who);

    expect(b.drawing.shapes).toHaveLength(1);
    const box = boxOf(b.drawing, b.drawing.shapes[0]?.id as string);
    expect((box?.[0] ?? 0) + (box?.[2] ?? 0)).toBeGreaterThan(850);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);
  });

  it("changing drawing.tool in the middle of a drag cancels it", () => {
    const b = setup();
    const changes = vi.fn();
    b.drawing.onChange((c) => {
      if (Object.keys(c.shapes).length > 0) changes();
    });
    b.fire("pointerdown", [100, 100], mouse(0));
    b.fire("pointermove", [200, 150], mouse(0));
    expect(b.drawing.active).toBe(true);

    b.drawing.tool = moveTool();
    expect(b.drawing.active).toBe(false);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);

    const settled = changes.mock.calls.length;
    b.fire("pointermove", [300, 150], mouse(0));
    b.fire("pointerup", [300, 150], mouse(0));
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
    expect(changes).toHaveBeenCalledTimes(settled);
  });
});

describe("destroy", () => {
  it("after destroy(), a press draws nothing, touch-action is put back, and no call of onChange comes", () => {
    const b = withTouchAction("pan-y");
    expect(b.canvas.style.touchAction).toBe("none");
    const changes = vi.fn();
    b.drawing.onChange((c) => {
      if (Object.keys(c.shapes).length > 0) changes();
    });

    b.drawing.destroy();
    expect(b.canvas.style.touchAction).toBe("pan-y");

    const down = b.fire("pointerdown", [100, 100], mouse(0));
    b.fire("pointermove", [200, 100], mouse(0));
    b.fire("pointerup", [200, 100], mouse(0));
    b.fire("pointerdown", [100, 300], pen, { pressure: 0.5 });
    b.fire("pointerup", [200, 300], pen, { pressure: 0 });
    expect(down.defaultPrevented).toBe(false);
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
    expect(changes).not.toHaveBeenCalled();
  });

  it("destroy() in the middle of a drag leaves no line, and the touch-action goes back to empty", () => {
    const b = setup();
    const changes = vi.fn();
    b.fire("pointerdown", [100, 100], pen, { pressure: 0.5 });
    b.fire("pointermove", [200, 100], pen, { pressure: 0.5 });
    b.drawing.onChange((c) => {
      if (Object.keys(c.shapes).length > 0) changes();
    });
    b.drawing.destroy();
    expect(b.canvas.style.touchAction).toBe("");
    const settled = changes.mock.calls.length;
    b.fire("pointerup", [200, 100], pen, { pressure: 0 });
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
    expect(changes).toHaveBeenCalledTimes(settled);
  });
});
// 時間を測るための一時的な行

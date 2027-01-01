import { type DrawingData, editTool, eraserTool, moveTool, penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import fixture from "../../testing/pen-drawing-schema-1.json" with { type: "json" };
import {
  at,
  type Board,
  board,
  HEIGHT,
  newCanvas,
  type SavedShape,
  saved,
  WIDTH,
  type XY,
} from "../../testing/pen-input.ts";
import { addShape, idsOf, matrixOf, shapeOf } from "../../testing/shapes.ts";

const LINE = { strokeStyle: "#111111", lineWidth: 4, lineCap: "round", lineJoin: "round" } as const;
const RECT = "M100 100L300 100L300 250L100 250Z";
const RECT_STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };
const BLUE = "#0000ff";
const RED = "#ff0000";

function sceneOf(...list: Record<string, unknown>[]): DrawingData {
  return {
    schema: 1,
    width: WIDTH,
    height: HEIGHT,
    background: "#ffffff",
    shapes: Object.fromEntries(list.map((s) => [s.id, s])),
  } as DrawingData;
}

function framed(b: Board, color: "blue" | "red"): boolean {
  b.drawing.redraw();
  const ctx = b.canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const { data } = ctx.getImageData(0, 0, b.canvas.width, b.canvas.height);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, bl, a] = data.slice(i, i + 4) as unknown as [number, number, number, number];
    if (a < 255) continue;
    if (color === "blue" && bl > 200 && r < 60 && g < 60) return true;
    if (color === "red" && r > 200 && g < 60 && bl < 60) return true;
  }
  return false;
}

function pickBoard(options: { data?: DrawingData; frame?: string } = {}) {
  return board({
    ...(options.data ? { data: options.data } : { background: "#ffffff" }),
    tool: moveTool({ frame: options.frame ?? BLUE }),
  });
}

describe("a tool that picks: drawing.selection, drawing.select and the selection change", () => {
  it("select takes the ids of the drawing, and says false when it leaves one out", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    const line = addShape(b.drawing, "M400 400L700 400", LINE);
    expect(b.drawing.selection.ids).toEqual([]);

    expect(b.drawing.select([rect])).toBe(true);
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(b.selects).toHaveLength(1);
    expect(framed(b, "blue")).toBe(true);

    expect(b.drawing.select([rect])).toBe(true);
    expect(b.selects).toHaveLength(1);

    expect(b.drawing.select([rect, "missing"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(b.selects).toHaveLength(1);

    expect(b.drawing.select([line])).toBe(true);
    expect(b.drawing.selection.ids).toEqual([line]);
    expect(b.drawing.select([])).toBe(true);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(b.selects).toHaveLength(3);
    expect(b.drawing.canUndo).toBe(true);
  });

  it("is empty once the selected shape is removed, by remove (also of every shape) or an undo; the undo of a remove does not select it again", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.drawing.select([rect]);

    b.drawing.remove([rect]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(b.selects).toHaveLength(2);
    b.drawing.undo();
    expect(b.drawing.selection.ids).toEqual([]);
    b.drawing.select([rect]);

    b.drawing.remove(idsOf(b.drawing));
    expect(b.drawing.selection.ids).toEqual([]);
    b.drawing.undo();
    expect(b.drawing.selection.ids).toEqual([]);
    b.drawing.select([rect]);

    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.selection.ids).toEqual([]);
    b.drawing.select([]);
    b.drawing.redo();
    expect(b.drawing.selection.ids).toEqual([]);
  });

  it("new path data of the selected shape keeps it selected (its id stays), through undo and redo", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 100]);
    expect(b.drawing.shapes[0]?.id).toBe(rect);
    const edited = "M100 80L350 80L350 250L100 250Z";
    b.drawing.update([{ id: rect, d: edited }]);
    expect(shapeOf(b.drawing, rect)?.d).toBe(edited);
    b.drawing.undo();
    expect(shapeOf(b.drawing, rect)?.d).toBe(RECT);
    b.drawing.redo();
    expect(shapeOf(b.drawing, rect)?.d).toBe(edited);
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(b.selects.length).toBeGreaterThan(0);
    expect(b.selects.every((id) => id === rect)).toBe(true);
  });

  it("restyle and a move keep the shape selected: the selection never goes to another shape or to none", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 175]);
    b.drag([200, 175], [260, 235]);
    b.drawing.update([{ id: rect, style: { fillStyle: "#cc3333" } }]);
    expect(b.selects.every((id) => id === rect)).toBe(true);
    expect(b.drawing.selection.ids).toEqual([rect]);
  });

  it("the selection stays when the tool changes; what a tool shows is drawn only while it is the tool", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 100]);
    expect(framed(b, "blue")).toBe(true);

    b.drawing.tool = penTool();
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(framed(b, "blue")).toBe(false);

    b.drawing.tool = moveTool({ frame: BLUE });
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(framed(b, "blue")).toBe(true);
    b.drag([200, 100], [250, 80]);
    expect(shapeOf(b.drawing, rect)?.transform).toEqual([1, 0, 0, 1, 50, -20]);
  });

  it("a tool that picks selects the shape it picks, and nothing when it picks nothing", () => {
    const b = pickBoard();
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 100]);
    expect(b.drawing.selection.ids).toEqual([rect]);
    b.tap([600, 500]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(b.selects).toEqual([rect, null]);
  });
});

describe("a tool that picks: what is drawn over the selected shape", () => {
  it("the selection stays when the tool changes, and only the tool that is the tool draws its frame", () => {
    const b = pickBoard({ frame: BLUE });
    const rect = addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 100]);
    expect(framed(b, "blue")).toBe(true);
    expect(framed(b, "red")).toBe(false);

    b.drawing.tool = moveTool({ frame: RED });
    expect(framed(b, "blue")).toBe(false);
    expect(framed(b, "red")).toBe(true);

    b.drawing.tool = penTool();
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(framed(b, "blue")).toBe(false);
    expect(framed(b, "red")).toBe(false);

    b.drawing.tool = null;
    expect(framed(b, "red")).toBe(false);

    b.drawing.tool = moveTool({ frame: BLUE });
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(framed(b, "blue")).toBe(true);
  });

  it("frame: false draws no frame", () => {
    const b = pickBoard({ frame: BLUE });
    addShape(b.drawing, RECT, RECT_STYLE);
    b.tap([200, 100]);
    expect(framed(b, "blue")).toBe(true);
    b.drawing.tool = moveTool({ frame: false });
    expect(framed(b, "blue")).toBe(false);
    expect(b.drawing.selection.ids).not.toEqual([]);
  });
});

describe("a tool that picks: a drag that is cancelled", () => {
  it("writes nothing: cancel(), a change of tool, and pointercancel", () => {
    const cancels: ((b: Board) => void)[] = [
      (b) => b.drawing.cancel(),
      (b) => {
        b.drawing.tool = eraserTool();
      },
      (b) => b.fire("pointercancel", [260, 60]),
    ];
    for (const cancel of cancels) {
      const b = pickBoard();
      addShape(b.drawing, RECT, RECT_STYLE);
      const before = JSON.stringify(b.drawing);
      b.tap([200, 100]);

      b.fire("pointerdown", [200, 100]);
      b.fire("pointermove", [260, 60]);
      expect(b.drawing.active).toBe(true);
      cancel(b);
      b.fire("pointerup", [260, 60]);
      expect(JSON.stringify(b.drawing)).toBe(before);

      b.drawing.tool = penTool();
      b.fire("pointerdown", [200, 100]);
      b.fire("pointermove", [260, 160]);
      expect(b.drawing.active).toBe(true);
      cancel(b);
      b.fire("pointerup", [260, 160]);
      expect(JSON.stringify(b.drawing)).toBe(before);
      expect(b.drawing.active).toBe(false);
      b.drawing.undo();
      expect(b.drawing.shapes).toHaveLength(0);
    }
  });
});

describe("a tool that picks: saved data of what is edited", () => {
  const wave = (count: number): number[] => {
    const points: number[] = [];
    for (let i = 0; i < count; i++) {
      points.push(60 + (680 * i) / (count - 1), 300 + 90 * Math.sin((i / (count - 1)) * 9));
    }
    return points;
  };

  it("an edited drawing is saved in the same format and loads with the same shapes and the same picture", () => {
    const points = wave(200);
    const at40: XY = [points[40] as number, points[41] as number];
    const b = pickBoard({
      data: sceneOf({ id: "line", type: "stroke", z: "a1", points, style: LINE }),
    });
    addShape(b.drawing, RECT, RECT_STYLE);
    b.tap(at40);
    b.drag(at40, [at40[0] + 20, at40[1] + 30]);
    b.tap([200, 100]);
    b.drag([200, 100], [250, 80]);

    const text = JSON.stringify(b.drawing);
    expect((JSON.parse(text) as { schema: number }).schema).toBe(2);

    const again = pickBoard({ data: JSON.parse(text) as DrawingData });
    expect(again.drawing.shapes).toHaveLength(b.drawing.shapes.length);
    expect(again.drawing.toSVG()).toBe(b.drawing.toSVG());
    expect(JSON.stringify(again.drawing)).toBe(text);
  });

  it("a drawing saved before the tools of today loads, and its shapes can be moved and changed", () => {
    const b = pickBoard({ data: fixture as unknown as DrawingData });
    const count = b.drawing.shapes.length;
    const penStroke = "ydUEu7Of9gZuc5hqZsoQU";
    const movedTriangle = "lXXLoX8INwKvBEyYtuc1F";
    // The pen line of the older form (type "stroke") is path data now
    const strokeD = shapeOf(b.drawing, penStroke)?.d;
    expect(strokeD).toMatch(/^M100 100/);

    b.tap([200, 120]);
    b.drag([140, 130], [160, 150]);
    const stroke = saved(b.drawing).shapes[penStroke] as SavedShape;
    expect(stroke.d).toBe(strokeD);
    expect(stroke.transform).toEqual([1, 0, 0, 1, 20, 20]);

    expect(saved(b.drawing).shapes[movedTriangle]?.transform).toEqual([1, 0, 0, 1, 60, 70]);
    b.tap([560, 370]);
    b.drag([560, 370], [540, 380]);
    const triangle = saved(b.drawing).shapes[movedTriangle] as SavedShape;
    expect(triangle.d).toBe("M450 300L550 300L500 380Z");
    expect(triangle.transform).toEqual([1, 0, 0, 1, 40, 80]);

    const last = b.drawing.shapes[b.drawing.shapes.length - 1]?.id as string;
    b.drawing.update([{ id: last, style: { strokeStyle: "#c33" } }]);
    expect(b.drawing.shapes).toHaveLength(count);
    const again = pickBoard({ data: JSON.parse(JSON.stringify(b.drawing)) as DrawingData });
    expect(JSON.stringify(again.drawing)).toBe(JSON.stringify(b.drawing));
  });
});

describe("a tool that picks: two presses in a row", () => {
  const POLYGON = "M100 100L300 120L280 260L90 240Z";
  const ON_THE_TOP_SIDE: XY = [200, 110];
  const corner: XY = [300, 120];

  function editBoard() {
    const b = board({
      data: sceneOf({ id: "shape", type: "path", z: "a1", d: POLYGON, style: LINE }),
      tool: editTool(),
    });
    const d = () => b.drawing.shapes[0]?.d;
    const activeAtChange: boolean[] = [];
    b.drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) activeAtChange.push(b.drawing.active);
    });
    return { ...b, d, activeAtChange };
  }

  it("a press the tool takes is prevented, and the point is removed when the second press is released, not before", () => {
    const b = editBoard();
    const pointsBefore = b.d();
    b.fire("pointerdown", ON_THE_TOP_SIDE);
    b.fire("pointerup", ON_THE_TOP_SIDE);
    b.activeAtChange.length = 0;

    at(b.fire("pointerdown", corner), 20_000);
    at(b.fire("pointerup", corner), 20_050);
    const second = at(b.fire("pointerdown", corner), 20_100);
    expect(second.defaultPrevented).toBe(true);
    expect(b.d()).toBe(pointsBefore);
    expect(b.activeAtChange).toEqual([]);

    at(b.fire("pointerup", corner), 20_200);
    expect(b.d()).not.toBe(pointsBefore);
    expect(b.activeAtChange.length).toBeGreaterThan(0);
    expect(b.activeAtChange).not.toContain(true);
    expect(b.drawing.canUndo).toBe(true);
    b.drawing.undo();
    expect(b.d()).toBe(pointsBefore);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a press the tool does not take is not prevented", () => {
    const b = board({ background: "#ffffff", tool: editTool() });
    addShape(b.drawing, RECT, RECT_STYLE);
    const empty = b.fire("pointerdown", [600, 500]);
    expect(empty.defaultPrevented).toBe(false);
    b.fire("pointerup", [600, 500]);
    const on = b.fire("pointerdown", [200, 100]);
    expect(on.defaultPrevented).toBe(true);
  });

  it("moveTool takes a press on nothing, to draw the box that selects", () => {
    const b = pickBoard();
    addShape(b.drawing, RECT, RECT_STYLE);
    const empty = b.fire("pointerdown", [600, 500]);
    expect(empty.defaultPrevented).toBe(true);
    expect(b.drawing.active).toBe(true);
    b.fire("pointerup", [600, 500]);
    expect(b.drawing.active).toBe(false);
  });

  it("a second press that is cancelled changes nothing: cancel(), a change of tool, and pointercancel", () => {
    const cancels: ((b: ReturnType<typeof editBoard>) => void)[] = [
      (b) => b.drawing.cancel(),
      (b) => {
        b.drawing.tool = editTool();
      },
      (b) => b.fire("pointercancel", corner),
    ];
    for (const cancel of cancels) {
      const b = editBoard();
      b.fire("pointerdown", ON_THE_TOP_SIDE);
      b.fire("pointerup", ON_THE_TOP_SIDE);
      at(b.fire("pointerdown", corner), 20_000);
      at(b.fire("pointerup", corner), 20_050);
      at(b.fire("pointerdown", corner), 20_100);
      cancel(b);
      at(b.fire("pointerup", corner), 20_200);
      expect(b.d()).toBe("M100 100L300 120L280 260L90 240Z");
      expect(b.drawing.canUndo).toBe(false);
    }
  });

  it("two presses further apart in time than the double-press time are two single presses, as the browser times them", async () => {
    const b = editBoard();
    const pointsBefore = b.d();
    b.fire("pointerdown", ON_THE_TOP_SIDE);
    b.fire("pointerup", ON_THE_TOP_SIDE);
    b.fire("pointerdown", corner);
    b.fire("pointerup", corner);
    await new Promise((resolve) => setTimeout(resolve, 450));
    b.fire("pointerdown", corner);
    b.fire("pointerup", corner);
    expect(b.d()).toBe(pointsBefore);
    expect(b.drawing.canUndo).toBe(false);
  });
});

describe("a tool that picks: a shape that was scaled", () => {
  it("is moved by the amount the pointer moved, and keeps its scale", () => {
    const b = pickBoard();
    const scaled = addShape(b.drawing, "M0 50L100 50", { strokeStyle: "#000", lineWidth: 2 });
    b.drawing.update([{ id: scaled, transform: { a: 4, d: 4 } }]);
    const rect = addShape(b.drawing, "M10 10L60 10L60 40L10 40Z", {
      strokeStyle: "#000",
      lineWidth: 2,
    });
    b.drawing.update([{ id: rect, transform: { a: 2, d: 2 } }]);
    b.drawing.select([rect]);
    b.drag([60, 20], [80, 30]);
    expect(b.drawing.selection.ids).toEqual([rect]);
    expect(shapeOf(b.drawing, rect)?.transform).toEqual([2, 0, 0, 2, 20, 10]);
    expect(b.drawing.shapes[0]?.id).toBe(scaled);
    expect(b.drawing.shapes[1]?.id).toBe(rect);
  });

  it("is found by the eraser within its radius in drawing units", () => {
    const b = board({ tool: eraserTool({ radius: 8 }) });
    const path = addShape(b.drawing, "M0 50L100 50", { strokeStyle: "#000", lineWidth: 2 });
    b.drawing.update([{ id: path, transform: { a: 4, d: 4 } }]);
    b.drag([300, 213], [310, 213]);
    expect(idsOf(b.drawing)).toEqual([path]);
    b.drag([300, 211], [310, 211]);
    expect(b.drawing.shapes).toHaveLength(0);
    b.drawing.undo();
    expect(b.drawing.shapes).toHaveLength(1);
  });
});

describe("a tool that picks: how far a press reaches is a CSS pixel count, whatever the shown size", () => {
  for (const shown of [800, 360]) {
    it(`a corner handle is grabbed from near, and a press inside the shape moves it: an 800 wide drawing shown ${shown} pixels wide`, () => {
      const unitsPerPixel = 800 / shown;
      const canvas = newCanvas(`width:${shown}px;aspect-ratio:800/600`);
      const b = board({ tool: moveTool() }, canvas);
      const rect = addShape(b.drawing, "M300 200L500 200L500 400L300 400Z", RECT_STYLE);
      const press = (from: XY, to: XY) => {
        const send = (type: string, [x, y]: XY) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              isPrimary: true,
              pointerType: "mouse",
              button: 0,
              buttons: type === "pointerup" ? 0 : 1,
              clientX: 20 + x / unitsPerPixel,
              clientY: 30 + y / unitsPerPixel,
            }),
          );
        send("pointerdown", from);
        send("pointermove", to);
        send("pointerup", to);
      };
      const corner = (dx: number, dy: number): XY => [
        300 + dx * unitsPerPixel,
        200 + dy * unitsPerPixel,
      ];
      b.drawing.select([rect]);
      press(corner(-4, -4), corner(10, 10));
      expect(matrixOf(shapeOf(b.drawing, rect)).a).not.toBe(1);
      b.drawing.undo();
      b.drawing.select([rect]);
      press(corner(40, 40), corner(60, 40));
      const moved = matrixOf(shapeOf(b.drawing, rect));
      expect(moved.a).toBe(1);
      expect(moved.e).toBeCloseTo(20 * unitsPerPixel, 3);
    });
  }
});
// 時間を測るための一時的な行

import { type DrawingChange, eraserTool, moveTool, penTool, type ShapeData } from "path2draw";
import { describe, expect, it, vi } from "vitest";
import {
  frames as appFrames,
  drawLine,
  fire,
  forget,
  KEY,
  setup,
} from "../../testing/app-main-mount.ts";
import { LINE_STYLE } from "../../testing/eraser-board.ts";
import { board, frames, type XY } from "../../testing/pen-input.ts";
import { roomBoard } from "../../testing/room-board.ts";
import { addShape } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const POLYLINE = /^M[^a-zA-Z]*(l[^a-zA-Z]*)+$/;
const ON_LINE: XY = [200, 100];
const FAR: XY = [200, 400];

interface Call {
  change: DrawingChange;
  active: boolean;
  shapesNow: readonly ShapeData[];
  json: string;
  canUndo: boolean;
}

function lined() {
  const b = board({ background: "#fff", tool: penTool() });
  const { drawing } = b;
  const id = addShape(drawing, "M100 100L300 100", { strokeStyle: "#111", lineWidth: 8 });
  const calls: Call[] = [];
  drawing.onChange((change) => {
    calls.push({
      change,
      active: drawing.active,
      shapesNow: drawing.shapes,
      json: JSON.stringify(drawing),
      canUndo: drawing.canUndo,
    });
  });
  return { ...b, id, calls, before: { shapes: drawing.shapes, json: JSON.stringify(drawing) } };
}

const onlyShape = (call: Call | undefined) => {
  const entries = Object.entries(call?.change.shapes ?? {});
  expect(entries).toHaveLength(1);
  return entries[0] as [string, ShapeData | null];
};

describe("onChange while a tool is pressed", () => {
  describe("the pen", () => {
    it("is called every frame the line changed, with the line as straight pieces between the points", async () => {
      const { drawing, fire, calls, before } = lined();
      fire("pointerdown", [100, 300]);
      const canUndo = drawing.canUndo;
      fire("pointermove", [200, 320]);
      await frames();
      expect(calls).toHaveLength(1);
      const [id, first] = onlyShape(calls[0]);
      expect(id).not.toBe(before.shapes[0]?.id);
      expect(first?.d).toMatch(POLYLINE);
      expect(first?.d.match(/l/g)).toHaveLength(1);

      fire("pointermove", [300, 300]);
      fire("pointermove", [400, 340]);
      await frames();
      expect(calls).toHaveLength(2);
      const [sameId, grown] = onlyShape(calls[1]);
      expect(sameId).toBe(id);
      expect(grown?.d).toMatch(POLYLINE);
      expect(grown?.d.match(/l/g)).toHaveLength(3);
      expect(grown?.style.lineWidth).toBe(drawing.lineWidth);

      for (const call of calls) {
        expect(call.active).toBe(true);
        expect(call.shapesNow).toBe(before.shapes);
        expect(call.json).toBe(before.json);
        expect(call.canUndo).toBe(canUndo);
        expect(call.change.selection).toBe(false);
        expect(call.change.view).toBe(false);
      }
      expect(drawing.shapes).toBe(before.shapes);
      fire("pointerup", [400, 340]);
    });

    it("is not called in a frame where nothing the canvas shows has changed", async () => {
      const { fire, calls } = lined();
      fire("pointerdown", [100, 300]);
      fire("pointermove", [200, 320]);
      await frames();
      expect(calls).toHaveLength(1);
      await frames();
      fire("pointermove", [200, 320]);
      await frames();
      expect(calls).toHaveLength(1);
      fire("pointerup", [200, 320]);
    });

    it("is called once when the press ends, with the line as the smooth path it is saved as", async () => {
      const { drawing, fire, calls, id: lineId } = lined();
      fire("pointerdown", [100, 300]);
      fire("pointermove", [200, 340]);
      fire("pointermove", [300, 300]);
      fire("pointermove", [400, 340]);
      await frames();
      const [id, live] = onlyShape(calls[0]);
      calls.length = 0;

      fire("pointerup", [400, 340]);
      expect(calls).toHaveLength(1);
      const [sameId, done] = onlyShape(calls[0]);
      expect(sameId).toBe(id);
      expect(calls[0]?.active).toBe(false);
      expect(done?.d).not.toBe(live?.d);
      expect(done?.d).toMatch(/c/);
      expect(drawing.getByIds([id])).toEqual([done]);
      expect(drawing.shapes.map((s) => s.id)).toEqual([lineId, id]);
      expect(drawing.canUndo).toBe(true);
      await frames();
      expect(calls).toHaveLength(1);
    });

    it("is called once for a press that is cancelled, to say the line is gone", async () => {
      const { drawing, fire, calls, before } = lined();
      fire("pointerdown", [100, 300]);
      fire("pointermove", [200, 340]);
      await frames();
      const [id] = onlyShape(calls[0]);
      calls.length = 0;

      fire("pointercancel", [200, 340]);
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, null]);
      expect(calls[0]?.active).toBe(false);
      expect(drawing.shapes).toBe(before.shapes);
      await frames();
      expect(calls).toHaveLength(1);
    });

    it("is called once for a press that is cancelled by changing the tool", async () => {
      const { drawing, fire, calls } = lined();
      fire("pointerdown", [100, 300]);
      fire("pointermove", [200, 340]);
      await frames();
      const [id] = onlyShape(calls[0]);
      calls.length = 0;

      drawing.tool = moveTool();
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, null]);
    });

    it("makes the same call as before when the press ends before a frame was drawn", () => {
      const { fire, calls, drawing } = lined();
      drawing.tool = penTool();
      fire("pointerdown", [100, 300]);
      fire("pointermove", [200, 340]);
      fire("pointerup", [200, 340]);
      expect(calls).toHaveLength(1);
      const [, done] = onlyShape(calls[0]);
      expect(done?.d).toBeTypeOf("string");
    });
  });

  describe("the move tool", () => {
    it("gives the shape where it is moved to, and the saved value when it is let go", async () => {
      const { drawing, fire, calls, id, before } = lined();
      drawing.tool = moveTool();
      calls.length = 0;
      fire("pointerdown", ON_LINE);
      fire("pointermove", [260, 160]);
      await frames();
      const moving = calls.filter((c) => Object.keys(c.change.shapes).length > 0);
      expect(moving).toHaveLength(1);
      const [movedId, moved] = onlyShape(moving[0]);
      expect(movedId).toBe(id);
      expect(moved?.transform).toEqual([1, 0, 0, 1, 60, 60]);
      expect(moving[0]?.active).toBe(true);
      expect(drawing.shapes).toBe(before.shapes);
      expect(JSON.stringify(drawing)).toBe(before.json);

      calls.length = 0;
      fire("pointerup", [260, 160]);
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, drawing.getByIds([id])[0]]);
      expect(calls[0]?.active).toBe(false);
      expect(drawing.getByIds([id])[0]?.transform).toEqual([1, 0, 0, 1, 60, 60]);
    });

    it("gives the saved value when the shape is moved back to where it was before it is let go", async () => {
      const { drawing, fire, calls, id } = lined();
      const original = drawing.getByIds([id])[0];
      drawing.tool = moveTool();
      calls.length = 0;
      fire("pointerdown", ON_LINE);
      fire("pointermove", [260, 160]);
      await frames();
      expect(calls.some((c) => c.change.shapes[id]?.transform)).toBe(true);
      calls.length = 0;
      fire("pointermove", ON_LINE);
      fire("pointerup", ON_LINE);
      const last = calls.at(-1);
      expect(last?.active).toBe(false);
      expect(last?.change.shapes[id]).toEqual(original);
      expect(last?.change.shapes[id]?.transform).toBeUndefined();
    });

    it("is called once for a press that is cancelled, with the shape where it was", async () => {
      const { drawing, fire, calls, id } = lined();
      const original = drawing.getByIds([id])[0];
      drawing.tool = moveTool();
      calls.length = 0;
      fire("pointerdown", ON_LINE);
      fire("pointermove", [260, 160]);
      await frames();
      calls.length = 0;
      fire("pointercancel", [260, 160]);
      const shapeCalls = calls.filter((c) => Object.keys(c.change.shapes).length > 0);
      expect(shapeCalls).toHaveLength(1);
      expect(onlyShape(shapeCalls[0])).toEqual([id, original]);
    });
  });

  describe("the eraser", () => {
    it("gives null for the shape it is erasing, and drawing.shapes still has it", async () => {
      const { drawing, fire, calls, id, before } = lined();
      drawing.tool = eraserTool();
      calls.length = 0;
      fire("pointerdown", FAR);
      fire("pointermove", ON_LINE);
      await frames();
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, null]);
      expect(calls[0]?.active).toBe(true);
      expect(drawing.shapes).toBe(before.shapes);

      calls.length = 0;
      fire("pointerup", ON_LINE);
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, null]);
      expect(drawing.shapes).toHaveLength(0);
    });

    it("gives the shape back when the press is cancelled", async () => {
      const { drawing, fire, calls, id } = lined();
      const original = drawing.getByIds([id])[0];
      drawing.tool = eraserTool();
      calls.length = 0;
      fire("pointerdown", FAR);
      fire("pointermove", ON_LINE);
      await frames();
      calls.length = 0;
      fire("pointercancel", ON_LINE);
      expect(calls).toHaveLength(1);
      expect(onlyShape(calls[0])).toEqual([id, original]);
      expect(drawing.shapes).toHaveLength(1);
    });
  });
});

describe("the app while a tool is pressed", () => {
  it("gives onChange(data) and the storageKey save only when the press ends", async () => {
    forget();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    later(() => vi.useRealTimers());
    const onChange = vi.fn();
    const { app, canvas } = setup({ storageKey: KEY, onChange });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    later(() => setItem.mockRestore());
    const live = vi.fn();
    app.drawing.onChange(live);

    fire(canvas, "pointerdown", [0.2, 0.2]);
    fire(canvas, "pointermove", [0.4, 0.3]);
    await appFrames();
    fire(canvas, "pointermove", [0.6, 0.6]);
    await appFrames();
    vi.advanceTimersByTime(1000);
    expect(live).toHaveBeenCalled();
    expect(app.drawing.active).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();

    fire(canvas, "pointerup", [0.6, 0.6]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(app.drawing.toJSON());
    vi.advanceTimersByTime(1000);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(app.drawing));
  });

  it("tells onChange(data) nothing new for a press that is cancelled", async () => {
    const onChange = vi.fn();
    const { app, canvas } = setup({ onChange, width: 800, height: 500 });
    drawLine(canvas);
    const saved = app.drawing.toJSON();
    onChange.mockClear();
    const live = vi.fn();
    app.drawing.onChange(live);
    fire(canvas, "pointerdown", [0.2, 0.7]);
    fire(canvas, "pointermove", [0.4, 0.8]);
    await appFrames();
    expect(live).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    fire(canvas, "pointercancel", [0.4, 0.8]);
    await appFrames();
    expect(live).toHaveBeenCalledTimes(2);
    for (const [data] of onChange.mock.calls) expect(data).toEqual(saved);
    expect(app.drawing.shapes).toHaveLength(1);
  });
});

describe("onChange while a tool is pressed, in a room", () => {
  it("does not tell a shape that the room writes from another member in the middle of a press", async () => {
    const { b, room } = roomBoard("me");
    const told: string[] = [];
    b.drawing.onChange((change) => told.push(...Object.keys(change.shapes)));
    b.down([100, 100]);
    b.move([200, 150]);
    await frames();
    expect(told).toHaveLength(1);
    room.receive({
      type: "edit",
      shapes: { remote: { id: "remote", z: "remote", d: "M0 0L50 50", style: LINE_STYLE } },
    });
    b.move([260, 200]);
    await frames();
    expect(told).not.toContain("remote");
    expect(b.drawing.shapes.map((shape) => shape.id)).toContain("remote");
  });
});
// 時間を測るための一時的な行

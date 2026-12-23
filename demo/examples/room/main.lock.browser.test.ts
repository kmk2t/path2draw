import {
  type DrawingChange,
  editTool,
  eraserTool,
  moveTool,
  penTool,
  type ShapeData,
  type Tool,
} from "path2draw";
import type { RoomMember, RoomMessage } from "path2draw/room";
import { createRoom } from "path2draw/room";
import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { frame, press } from "../../testing/app-layers-mount.ts";
import { isBlack, isBlue, isRed, isWhite, LINE_STYLE } from "../../testing/eraser-board.ts";
import { BLUE, frames, peer, roomBoard } from "../../testing/room-board.ts";
import { axeViolations, later, openLayers } from "../../testing/ui.ts";

const shape = (id: string, d: string): ShapeData => ({ id, z: id, d, style: LINE_STYLE });
const A = shape("a", "M100 100L300 100");
const B = shape("b", "M100 300L300 300");

const move = (member: RoomMember): RoomMessage => ({ type: "move", member });
const selects = (...selected: string[]) => move(peer("you", { selected }));

function setup(tool: Tool = penTool()) {
  const r = roomBoard("me", { tool });
  r.b.drawing.update([A, B]);
  r.room.receive(selects("a"));
  const changes: DrawingChange[] = [];
  r.b.drawing.onChange((change) => changes.push(change));
  const idsOf = () => r.b.drawing.shapes.map((s) => s.id);
  return { ...r, changes, idsOf };
}

describe("the tools leave a shape that someone else has selected alone", () => {
  it("the eraser does not erase it, and erases the other one", () => {
    const { b, idsOf } = setup(eraserTool());
    b.drag([200, 50], [200, 350]);
    expect(idsOf()).toEqual(["a"]);
    expect(isBlack(b.pixel(200, 102))).toBe(true);
  });

  it("the part eraser does not cut it", () => {
    const { b } = setup(eraserTool({ part: true }));
    const before = JSON.stringify(b.drawing.getByIds(["a"]));
    b.drag([200, 50], [200, 350]);
    expect(JSON.stringify(b.drawing.getByIds(["a"]))).toBe(before);
    expect(isBlack(b.pixel(200, 102))).toBe(true);
    expect(isWhite(b.pixel(200, 300))).toBe(true);
  });

  it("the move tool does not take it, and a box over both takes the other one", () => {
    const { b } = setup(moveTool());
    b.drag([200, 100], [200, 200]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(isBlack(b.pixel(200, 102))).toBe(true);
    expect(isWhite(b.pixel(200, 200))).toBe(true);
    b.drag([50, 50], [350, 350]);
    expect(b.drawing.selection.ids).toEqual(["b"]);
  });

  it("the edit tool does not take it, so no point of it moves", () => {
    const { b } = setup(editTool());
    const before = JSON.stringify(b.drawing.getByIds(["a"]));
    b.tap([200, 100]);
    b.drag([300, 100], [350, 200]);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(JSON.stringify(b.drawing.getByIds(["a"]))).toBe(before);
  });

  it("the eraser that is pressed before the other one selects the shape does not erase it when it passes over it", () => {
    const { b, room, idsOf } = setup(eraserTool());
    room.receive(selects());
    b.down([200, 50]);
    b.move([200, 80]);
    room.receive(selects("a"));
    b.move([200, 350]);
    b.up([200, 350]);
    expect(idsOf()).toEqual(["a"]);
    expect(isBlack(b.pixel(200, 102))).toBe(true);
  });

  it("select skips it and returns false, and selects the others", () => {
    const { b } = setup(moveTool());
    expect(b.drawing.select(["a", "b"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual(["b"]);
    expect(b.drawing.select(["a"])).toBe(false);
    expect(b.drawing.selection.ids).toEqual([]);
    expect(b.drawing.select(["b"])).toBe(true);
  });

  it("keeps it in your selection when you had it before the other one selected it", () => {
    const { b, room } = setup(moveTool());
    room.receive(selects());
    expect(b.drawing.select(["a"])).toBe(true);
    room.receive(selects("a"));
    expect(b.drawing.selection.ids).toEqual(["a"]);
  });
});

describe("a shape you had selected first", () => {
  it("you go on changing it, and the edit is sent; it is kept when you let it go", () => {
    const { b, room, sent } = setup(moveTool());
    room.receive(selects());
    b.drawing.select(["a"]);
    room.receive(selects("a"));
    sent.length = 0;
    b.drag([200, 100], [200, 200]);
    const edit = sent.find((message) => message.type === "edit");
    expect(edit?.type === "edit" && Object.keys(edit.shapes)).toEqual(["a"]);
    const moved = JSON.stringify(b.drawing.getByIds(["a"]));
    expect(moved).not.toBe(JSON.stringify([A]));
    expect(isWhite(b.pixel(200, 100))).toBe(true);

    b.drawing.select([]);
    sent.length = 0;
    b.drag([200, 200], [200, 250]);
    expect(sent.filter((message) => message.type === "edit")).toEqual([]);
    expect(JSON.stringify(b.drawing.getByIds(["a"]))).toBe(moved);
  });

  it("is kept from the tools one shape at a time", () => {
    const { b, room } = setup(eraserTool());
    expect(b.drawing.select(["b"])).toBe(true);
    room.receive(selects("a", "b"));
    expect(b.drawing.selection.ids).toEqual(["b"]);
    b.drag([200, 50], [200, 350]);
    expect(b.drawing.shapes.map((s) => s.id)).toEqual(["a"]);
  });
});

describe("what ends the keeping", () => {
  const ends: [string, (r: ReturnType<typeof setup>) => void][] = [
    ["the other one selects nothing", (r) => r.room.receive(selects())],
    ["the other one leaves", (r) => r.room.receive({ type: "leave", id: "you" })],
    ["room.destroy()", (r) => r.room.destroy()],
    ["room.join()", (r) => r.room.join()],
  ];
  it.each(ends)("%s", (name, end) => {
    const r = setup(eraserTool());
    end(r);
    r.b.drag([200, 250], [200, 350]);
    r.b.drag([200, 50], [200, 150]);
    expect(r.idsOf(), name).toEqual([]);
  });

  it("the other one selects something else: b is kept now, and a is not", () => {
    const { b, room, idsOf } = setup(eraserTool());
    room.receive(selects("b"));
    b.drag([200, 250], [200, 350]);
    expect(idsOf()).toEqual(["a", "b"]);
    b.drag([200, 50], [200, 150]);
    expect(idsOf()).toEqual(["b"]);
  });
});

describe("keeping a shape is not a change of the drawing", () => {
  it("calls no onChange listener, leaves canUndo, and puts nothing in toJSON() or shapes", () => {
    const { b, room, changes } = setup();
    room.receive(selects());
    const json = JSON.stringify(b.drawing.toJSON());
    const shapes = JSON.stringify(b.drawing.shapes);
    const canUndo = b.drawing.canUndo;
    const calls = changes.length;
    room.receive(selects("a", "b"));
    room.receive(selects("b"));
    room.receive({ type: "leave", id: "you" });
    room.receive(selects("a"));
    expect(changes).toHaveLength(calls);
    expect(b.drawing.canUndo).toBe(canUndo);
    expect(JSON.stringify(b.drawing.toJSON())).toBe(json);
    expect(JSON.stringify(b.drawing.shapes)).toBe(shapes);
    expect(json).not.toContain("locked");
  });

  it("still draws it, and exports it", async () => {
    const { b } = setup();
    expect(isBlack(b.pixel(200, 102))).toBe(true);
    expect(b.drawing.toSVG()).toContain("M100 100");
  });
});

describe("what still changes a shape that is kept", () => {
  it("update, remove, undo and receive", () => {
    const { b, room, idsOf } = setup();
    b.drawing.update([{ id: "a", d: "M100 150L300 150" }]);
    expect(b.drawing.getByIds(["a"])[0]?.d).toBe("M100 150L300 150");
    b.drawing.undo();
    expect(b.drawing.getByIds(["a"])[0]?.d).toBe(A.d);
    expect(room.receive({ type: "edit", shapes: { a: { ...A, d: "M100 200L300 200" } } })).toBe(
      true,
    );
    expect(b.drawing.getByIds(["a"])[0]?.d).toBe("M100 200L300 200");
    b.drawing.remove(["a"]);
    expect(idsOf()).toEqual(["b"]);
  });

  it("the other one's selection is of a shape that comes later too", () => {
    const { b, room, idsOf } = setup(eraserTool());
    room.receive(selects("later"));
    room.receive({ type: "edit", shapes: { later: shape("later", "M100 450L300 450") } });
    b.drag([200, 400], [200, 500]);
    expect(idsOf()).toEqual(["a", "b", "later"]);
  });
});

describe("the outline of a shape that two have selected", () => {
  it("is in the color of the one who was heard first, and goes to the other when the first lets go", () => {
    const { b, room } = setup();
    room.receive(selects());
    room.receive(move(peer("one", { name: "Ann", color: "#e03131", selected: ["a"] })));
    room.receive(move(peer("two", { name: "Bo", color: BLUE, selected: ["a"] })));
    expect(isRed(b.pixel(200, 100))).toBe(true);
    expect(isRed(b.pixel(103, 90))).toBe(true);
    room.receive(
      move(
        peer("one", { name: "Ann", color: "#e03131", selected: ["a"], cursor: { x: 600, y: 500 } }),
      ),
    );
    expect(isRed(b.pixel(200, 100))).toBe(true);
    room.receive(move(peer("one", { name: "Ann", color: "#e03131", selected: [] })));
    expect(isBlue(b.pixel(200, 100))).toBe(true);
    expect(isBlue(b.pixel(103, 90))).toBe(true);
    room.receive({ type: "leave", id: "two" });
    expect(isBlack(b.pixel(200, 100))).toBe(true);
  });

  it("keeps the shape until the last one lets go", () => {
    const { b, room, idsOf } = setup(eraserTool());
    room.receive(selects());
    room.receive(move(peer("one", { selected: ["a"] })));
    room.receive(move(peer("two", { selected: ["a"] })));
    room.receive({ type: "leave", id: "one" });
    b.drag([200, 50], [200, 150]);
    expect(idsOf()).toEqual(["a", "b"]);
    room.receive({ type: "leave", id: "two" });
    b.drag([200, 50], [200, 150]);
    expect(idsOf()).toEqual(["b"]);
  });
});

describe("two rooms joined by send and receive", () => {
  it("keep the shape that the other one has selected, and let it go when it is let go", async () => {
    const rooms: Record<string, ReturnType<typeof roomBoard>["room"]> = {};
    const to = (id: string) => (message: RoomMessage) =>
      rooms[id]?.receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
    const one = roomBoard("one", { tool: eraserTool(), name: "Ann", send: to("two") });
    const two = roomBoard("two", { tool: moveTool(), name: "Bo", color: BLUE, send: to("one") });
    rooms.one = one.room;
    rooms.two = two.room;
    one.b.drawing.update([A, B]);
    two.b.tap([200, 100]);
    await frames();
    expect(two.b.drawing.selection.ids).toEqual(["a"]);
    one.b.drag([200, 50], [200, 350]);
    expect(one.b.drawing.shapes.map((s) => s.id)).toEqual(["a"]);
    expect(two.b.drawing.shapes.map((s) => s.id)).toEqual(["a"]);
    two.b.drawing.select([]);
    await frames();
    one.b.drag([200, 50], [200, 150]);
    expect(one.b.drawing.shapes).toEqual([]);
    expect(two.b.drawing.shapes).toEqual([]);
  });
});

describe("the drawing app with a room, and a shape that someone else has selected", () => {
  const FROZEN = shape("frozen", "M80 80C140 40 220 40 280 80");
  const OTHER = shape("other", "M500 120L700 280");

  function mount() {
    const container = frame(1000, 640);
    const app = mountDrawingApp(container, { width: 800, height: 600 });
    later(() => app.destroy());
    const { drawing } = app;
    openLayers(container);
    const room = createRoom(drawing, { id: "me", send: () => {} });
    room.receive({
      type: "edit",
      shapes: {
        frozen: { ...FROZEN, style: { strokeStyle: "#e03131", lineWidth: 8 } },
        other: { ...OTHER, style: { strokeStyle: "#e03131", lineWidth: 8 } },
      },
    });
    room.receive(selects("frozen"));
    const rows = () => [...container.querySelectorAll<HTMLElement>(".p2d-layer-row")];
    const rowOf = (id: "frozen" | "other") => rows()[id === "other" ? 0 : 1] as HTMLElement;
    const inspector = () => container.querySelector<HTMLFieldSetElement>(".p2d-inspector");
    const clear = () =>
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="Erase everything"]',
      ) as HTMLButtonElement;
    const canvas = container.querySelector<HTMLCanvasElement>(
      ".p2d-app-canvas",
    ) as HTMLCanvasElement;
    const snapshot = () =>
      JSON.stringify({ shapes: drawing.shapes, selection: drawing.selection.ids });
    return { container, drawing, room, rows, rowOf, inspector, clear, canvas, snapshot };
  }

  it("disables the three buttons of its row, which keep their aria-label, and marks the row", () => {
    const { rowOf } = mount();
    const row = rowOf("frozen");
    expect(row.getAttribute("data-frozen")).toBe("true");
    const buttons = [...row.querySelectorAll<HTMLButtonElement>("button")];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      expect(button.getAttribute("aria-label")).toBeTruthy();
    }
    expect(rowOf("other").hasAttribute("data-frozen")).toBe(false);
  });

  it("changes nothing on a click on the row or its buttons", async () => {
    const { rowOf, snapshot } = mount();
    const before = snapshot();
    const row = rowOf("frozen");
    await userEvent.click(row);
    for (const label of ["Hide", "Lock", "Delete"]) {
      row.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();
    }
    expect(snapshot()).toBe(before);
  });

  it("changes nothing on Delete, H, L and Alt+ArrowUp pressed on the row", async () => {
    const { rowOf, snapshot } = mount();
    const before = snapshot();
    rowOf("frozen").focus();
    await userEvent.keyboard("{Delete}h{Alt>}{ArrowUp}{/Alt}");
    await userEvent.keyboard("l");
    expect(snapshot()).toBe(before);
  });

  it("is not selected by Ctrl+A, and not changed by the keys", async () => {
    const { drawing, canvas, snapshot } = mount();
    canvas.focus();
    await userEvent.keyboard("{Control>}a{/Control}");
    expect(drawing.selection.ids).not.toContain("frozen");
    drawing.select(["other"]);
    const before = JSON.stringify(drawing.getByIds(["frozen"]));
    press(document.body, "Delete");
    press(document.body, "ArrowRight");
    press(document.body, "[");
    press(document.body, "]");
    expect(JSON.stringify(drawing.getByIds(["frozen"]))).toBe(before);
    expect(drawing.shapes.map((s) => s.id)).toContain("frozen");
    expect(snapshot()).toContain("frozen");
  });

  it("does not show it in the inspector", () => {
    const { drawing, inspector } = mount();
    drawing.select(["frozen"]);
    expect(drawing.selection.ids).toEqual([]);
    expect(inspector()?.hidden).toBe(true);
  });

  it("is not changed by the Clear button, which cannot be pressed, and works again when it is let go", () => {
    const { room, clear } = mount();
    expect(clear().disabled).toBe(true);
    room.receive({ type: "leave", id: "you" });
    expect(clear().disabled).toBe(false);
  });

  it("makes the row work as before when it is let go", () => {
    const { drawing, room, rowOf } = mount();
    room.receive(selects());
    const row = rowOf("frozen");
    expect(row.hasAttribute("data-frozen")).toBe(false);
    for (const button of row.querySelectorAll<HTMLButtonElement>("button")) {
      expect(button.disabled).toBe(false);
    }
    row.querySelector<HTMLButtonElement>('button[aria-label="Hide"]')?.click();
    expect(drawing.getByIds(["frozen"])[0]?.hidden).toBe(true);
  });

  it("goes on with a shape you had selected first", () => {
    const { drawing, room, inspector } = mount();
    room.receive(selects());
    drawing.select(["frozen"]);
    room.receive(selects("frozen"));
    expect(drawing.selection.ids).toEqual(["frozen"]);
    expect(inspector()?.hidden).toBe(false);
  });

  it("has no accessibility violation with a row that is kept", async () => {
    const { container } = mount();
    expect(await axeViolations(container)).toEqual([]);
  });
});

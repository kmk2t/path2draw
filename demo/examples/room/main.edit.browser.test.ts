import {
  type DrawingChange,
  editTool,
  eraserTool,
  moveTool,
  penTool,
  type ShapeData,
} from "path2draw";
import { createRoom, type Room, type RoomMessage } from "path2draw/room";
import { describe, expect, it } from "vitest";
import { type Board, board, isBlack, isWhite, LINE_STYLE } from "../../testing/eraser-board.ts";

const shape = (id: string, d: string, more: Partial<ShapeData> = {}): ShapeData => ({
  id,
  z: id,
  d,
  style: LINE_STYLE,
  ...more,
});
const A = shape("a", "M100 100L300 100");
const B = shape("b", "M100 300L300 300");

function member(id: string, send: (message: RoomMessage) => void = () => {}) {
  const b = board(penTool({ lineWidth: 6, strokeStyle: "#111111" }));
  const sent: RoomMessage[] = [];
  const changes: DrawingChange[] = [];
  b.drawing.onChange((change) => changes.push(change));
  const room = createRoom(b.drawing, {
    id,
    send(message) {
      sent.push(message);
      send(message);
    },
  });
  const edits = () => sent.filter((message) => message.type === "edit");
  return { b, room, sent, edits, changes };
}

function joined() {
  const rooms: Record<string, Room> = {};
  const to = (id: string) => (message: RoomMessage) =>
    rooms[id]?.receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
  const one = member("one", to("two"));
  const two = member("two", to("one"));
  rooms.one = one.room;
  rooms.two = two.room;
  const same = (what: string) =>
    expect(one.b.drawing.toJSON(), what).toEqual(two.b.drawing.toJSON());
  return { one, two, same };
}

const idsOf = (b: Board) => b.drawing.shapes.map((s) => s.id);

describe("a room sends your changes as edits", () => {
  it("sends one edit when the pen is lifted, and none while it draws", () => {
    const { b, edits } = member("me");
    b.down([100, 100]);
    b.move([200, 120]);
    b.move([300, 140]);
    expect(edits()).toEqual([]);
    b.up([300, 140]);
    expect(edits()).toHaveLength(1);
    const [edit] = edits();
    expect(edit).toEqual({
      type: "edit",
      member: {
        id: "me",
        cursor: { x: expect.closeTo(300, 0), y: expect.closeTo(140, 0) },
        selected: [],
      },
      shapes: { [idsOf(b)[0] as string]: b.drawing.shapes[0] },
    });
  });

  it("sends the shapes onChange got, once for each change", () => {
    const { b, edits, changes } = member("me");
    b.drawing.update([A, B]);
    b.drawing.remove(["a"]);
    b.drawing.undo();
    const withShapes = changes.filter((change) => Object.keys(change.shapes).length > 0);
    expect(edits().map((edit) => edit.type === "edit" && edit.shapes)).toEqual(
      withShapes.map((change) => change.shapes),
    );
    expect(edits()).toHaveLength(3);
  });

  it("sends no edit for select or changeCanvas", () => {
    const { b, edits } = member("me");
    b.drawing.update([A]);
    const before = edits().length;
    b.drawing.select(["a"]);
    b.drawing.select([]);
    b.drawing.changeCanvas({ zoom: 2 });
    b.drawing.changeCanvas({ reset: true });
    expect(edits()).toHaveLength(before);
  });
});

describe("two drawings joined by their rooms", () => {
  it("are the same after each change, made with a tool or with the API", () => {
    const { one, two, same } = joined();
    one.b.drag([100, 100], [200, 100], [300, 100]);
    same("a line of the pen");
    two.b.drag([100, 300], [200, 300], [300, 300]);
    same("a line of the other pen");
    const [first, second] = idsOf(one.b) as [string, string];

    one.b.drawing.update([{ id: first, style: { strokeStyle: "#e03131" } }]);
    same("a color");
    two.b.drawing.tool = moveTool();
    two.b.drag([200, 300], [200, 400]);
    same("a move with moveTool");
    one.b.drawing.update([
      {
        id: second,
        transform: new DOMMatrix().translate(200, 400).scale(1.5).translate(-200, -400),
      },
    ]);
    same("a resize");
    const dOfFirst = () => one.b.drawing.getByIds([first])[0]?.d;
    const before = dOfFirst();
    two.b.drawing.tool = editTool();
    two.b.tap([200, 100]);
    two.b.drag([300, 100], [350, 200]);
    expect(dOfFirst()).not.toBe(before);
    same("a point moved with editTool");
    one.b.drawing.update([{ id: first, hidden: true }]);
    same("hidden");
    one.b.drawing.update([{ id: first, hidden: undefined, locked: true }]);
    same("locked");
    two.b.drawing.update([{ id: second, z: { below: first } }]);
    same("reordered");
    one.b.drawing.update([A, { id: second, d: "M100 500L700 500" }]);
    same("update: a shape added, and one changed");
    two.b.drawing.remove(["a"]);
    same("remove");
    one.b.drawing.tool = eraserTool({ part: true });
    one.b.drag([400, 450], [400, 550]);
    expect(one.b.drawing.shapes.length).toBeGreaterThan(2);
    same("a part of a line erased");
    two.b.drawing.undo();
    same("undo");
    two.b.drawing.redo();
    same("redo");
    one.b.drawing.remove(one.b.drawing.shapes.map((s) => s.id));
    same("everything removed");
    expect(two.b.drawing.shapes).toEqual([]);
    one.b.drawing.undo();
    same("everything back");
    expect(two.b.drawing.shapes.length).toBeGreaterThan(0);
  });

  it("are the same when each send is given straight to the other's receive, as in the README", () => {
    const ann = board(penTool({ lineWidth: 6, strokeStyle: "#111111" }));
    const bo = board(penTool({ lineWidth: 6, strokeStyle: "#111111" }));
    const annRoom = createRoom(ann.drawing, {
      id: "ann",
      send: (message) => boRoom.receive(message),
    });
    const boRoom = createRoom(bo.drawing, {
      id: "bo",
      send: (message) => annRoom.receive(message),
    });
    ann.drag([100, 100], [300, 100]);
    bo.drag([100, 300], [300, 300]);
    expect(idsOf(bo)).toHaveLength(2);
    ann.drawing.update([{ id: idsOf(ann)[0] as string, style: { strokeStyle: "#e03131" } }]);
    bo.drawing.undo();
    expect(idsOf(ann)).toHaveLength(1);
    expect(ann.drawing.toJSON()).toEqual(bo.drawing.toJSON());
  });

  it("send nothing back: what receive wrote calls no onChange and is not sent", () => {
    const { one, two } = joined();
    one.b.drag([100, 100], [300, 100]);
    expect(one.sent).toHaveLength(1);
    expect(two.sent).toEqual([]);
    expect(two.changes).toEqual([]);
    expect(two.b.drawing.canUndo).toBe(false);
  });

  it("keep each one's undo to its own changes", () => {
    const { one, two, same } = joined();
    one.b.drag([100, 100], [300, 100]);
    two.b.drag([100, 300], [300, 300]);
    const [own, other] = idsOf(one.b) as [string, string];
    one.b.drawing.undo();
    same("after one undid");
    expect(idsOf(one.b)).toEqual([other]);
    expect(one.b.drawing.canUndo).toBe(false);
    expect(two.b.drawing.canUndo).toBe(true);
    one.b.drawing.redo();
    expect(idsOf(two.b).sort()).toEqual([own, other].sort());
  });

  it("keep a shape as it was received when you undo a change you made to it before", () => {
    const { one, two, same } = joined();
    one.b.drawing.update([A]);
    one.b.drawing.update([{ id: "a", style: { strokeStyle: "#e03131" } }]);
    two.b.drawing.update([{ id: "a", d: "M100 200L300 200" }]);
    const received = one.b.drawing.shapes[0];
    one.b.drawing.undo();
    expect(one.b.drawing.shapes[0]).toEqual(received);
    same("after the undo of the color");
    one.b.drawing.undo();
    expect(one.b.drawing.shapes[0]).toEqual(received);
    expect(one.b.drawing.canUndo).toBe(false);
  });

  it("let you go on drawing while an edit comes in, and show it at once", () => {
    const { one, two, same } = joined();
    one.b.down([100, 500]);
    one.b.move([200, 500]);
    two.b.drawing.update([A]);
    expect(isBlack(one.b.pixel(200, 100))).toBe(true);
    expect(one.b.drawing.active).toBe(true);
    one.b.move([300, 500]);
    one.b.up([300, 500]);
    expect(isBlack(one.b.pixel(280, 500))).toBe(true);
    const [edit] = one.edits();
    expect(Object.keys(edit?.type === "edit" ? edit.shapes : {})).toHaveLength(1);
    expect(edit?.type === "edit" && edit.shapes.a).toBeUndefined();
    same("after the line");
    one.b.drawing.undo();
    expect(idsOf(one.b)).toEqual(["a"]);
  });

  it("keep what came in when a press is cancelled", () => {
    const { one, two } = joined();
    one.b.down([100, 500]);
    one.b.move([200, 500]);
    two.b.drawing.update([A]);
    one.b.drawing.cancel();
    expect(idsOf(one.b)).toEqual(["a"]);
  });

  it("do not throw when the shape moveTool drags is changed or removed by the other", () => {
    const { one, two } = joined();
    two.b.drawing.update([A, B]);
    one.b.drawing.tool = moveTool();
    one.b.down([200, 100]);
    one.b.move([200, 150]);
    expect(() => two.b.drawing.update([{ id: "a", d: "M100 400L300 400" }])).not.toThrow();
    one.b.move([200, 180]);
    expect(() => two.b.drawing.remove(["a"])).not.toThrow();
    expect(() => one.b.up([200, 200])).not.toThrow();
    expect(idsOf(one.b)).toEqual(["b"]);
    expect(isWhite(one.b.pixel(200, 200))).toBe(true);
  });
});

describe("room.receive", () => {
  it("writes an edit with no member, as from a CRDT, and returns true", () => {
    const { b, room, changes, sent } = member("me");
    expect(room.receive({ type: "edit", shapes: { a: A, b: B } })).toBe(true);
    expect(idsOf(b)).toEqual(["a", "b"]);
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    expect(
      room.receive({ type: "edit", shapes: { a: { ...A, d: "M100 200L300 200" }, b: null } }),
    ).toBe(true);
    expect(idsOf(b)).toEqual(["a"]);
    expect(isWhite(b.pixel(200, 100))).toBe(true);
    expect(isBlack(b.pixel(200, 200))).toBe(true);
    expect([b.drawing.canUndo, b.drawing.canRedo]).toEqual([false, false]);
    expect(changes).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("replaces a shape whole: what the other took off is gone here too", () => {
    const { b, room } = member("me");
    room.receive({
      type: "edit",
      shapes: { a: { ...A, transform: [1, 0, 0, 1, 5, 5], hidden: true } },
    });
    room.receive({ type: "edit", shapes: { a: A } });
    expect(b.drawing.shapes[0]).toEqual(A);
  });

  it("leaves a shape alone that already is as given, compared by its values", () => {
    const { b, room } = member("me");
    room.receive({ type: "edit", shapes: { a: A } });
    const before = b.drawing.shapes[0];
    expect(
      room.receive(JSON.parse(JSON.stringify({ type: "edit", shapes: { a: A, none: null } }))),
    ).toBe(true);
    expect(b.drawing.shapes[0]).toBe(before);
  });

  it("changes nothing for a message with your own id", () => {
    const { b, room } = member("me");
    const mine = { id: "me", cursor: null, selected: [] };
    expect(room.receive({ type: "edit", member: mine, shapes: { a: A } })).toBe(true);
    expect(b.drawing.shapes).toEqual([]);
  });

  it("takes a removed shape out of the selection, without onChange", () => {
    const { b, room, changes } = member("me");
    room.receive({ type: "edit", shapes: { a: A, b: B } });
    b.drawing.select(["a", "b"]);
    const calls = changes.length;
    room.receive({ type: "edit", shapes: { a: null } });
    expect(b.drawing.selection.ids).toEqual(["b"]);
    expect(changes).toHaveLength(calls);
  });

  it("returns false for what is no message, and for broken shapes, and does not throw", () => {
    const { b, room } = member("me");
    const anyValue = (value: unknown) => room.receive(value as RoomMessage);
    for (const value of [
      null,
      "edit",
      { type: "edit" },
      { type: "edit", shapes: [A] },
      { type: "draw" },
    ]) {
      expect(anyValue(value), JSON.stringify(value)).toBe(false);
    }
    expect(b.drawing.shapes).toEqual([]);
    const result = anyValue({
      type: "edit",
      shapes: {
        a: A,
        bad: shape("bad", "M0 0 L oops"),
        noStyle: { id: "noStyle", z: "n", d: "M0 0L1 1" },
        other: shape("not-other", "M0 0L1 1"),
        stroke: { type: "stroke", id: "stroke", z: "s", points: [0, 0, 9, 9], style: LINE_STYLE },
      },
    });
    expect(result).toBe(false);
    expect(idsOf(b)).toEqual(["a"]);
  });

  it("checks a join, a move and a leave, and changes nothing", () => {
    const { b, room, changes } = member("me");
    const you = { id: "you", name: "Bo", cursor: { x: 10, y: 20 }, selected: ["a"] };
    expect(room.receive({ type: "join", member: you })).toBe(true);
    expect(room.receive({ type: "move", member: you })).toBe(true);
    expect(room.receive({ type: "leave", id: "you" })).toBe(true);
    expect(room.receive({ type: "move", member: { ...you, cursor: { x: "1" } } } as never)).toBe(
      false,
    );
    expect(b.drawing.shapes).toEqual([]);
    expect(changes).toEqual([]);
  });
});

describe("createRoom and destroy", () => {
  it("sends a join on join(), and a leave on destroy()", () => {
    const { room, sent } = member("me");
    room.join();
    room.destroy();
    expect(sent).toEqual([
      { type: "join", member: { id: "me", cursor: null, selected: [] } },
      { type: "leave", id: "me" },
    ]);
  });

  it("puts a drawing in one room; after destroy() it sends nothing and can be put in a room again", () => {
    const { b, room, edits } = member("me");
    expect(() => createRoom(b.drawing, { id: "again", send: () => {} })).toThrow(Error);
    room.destroy();
    b.drag([100, 100], [300, 100]);
    expect(edits()).toEqual([]);
    expect(room.receive({ type: "edit", shapes: { a: A } })).toBe(false);
    expect(idsOf(b)).not.toContain("a");

    const again: RoomMessage[] = [];
    createRoom(b.drawing, { id: "again", send: (message) => again.push(message) });
    b.drag([100, 300], [300, 300]);
    expect(again.map((message) => message.type)).toEqual(["edit"]);
  });

  it("does nothing more after drawing.destroy(), and still sends its leave", () => {
    const { b, room, sent } = member("me");
    b.drawing.destroy();
    expect(room.receive({ type: "edit", shapes: { a: A } })).toBe(false);
    expect(() => room.join()).not.toThrow();
    expect(() => room.destroy()).not.toThrow();
    expect(sent.at(-1)).toEqual({ type: "leave", id: "me" });
  });

  it("throws a TypeError for options of the wrong form", () => {
    const { b } = member("me");
    for (const options of [
      { id: "", send: () => {} },
      { id: "x".repeat(65), send: () => {} },
      { id: "you" },
    ]) {
      expect(() => createRoom(b.drawing, options as never)).toThrow(TypeError);
    }
  });
});
// 時間を測るための一時的な行

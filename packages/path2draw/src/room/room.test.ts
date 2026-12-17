import { describe, expect, it, vi } from "vitest";
// colocation-ignore: a room writes through the internals of a drawing, which a fake drawing has to have
import { internals } from "../pointer/internals.ts";
import type {
  Drawing,
  DrawingChange,
  RoomMessage,
  RoomOptions,
  ShapeChanges,
  ShapeData,
} from "../publicInterface.ts";
import { createRoom } from "./room.ts";

const LINE: ShapeData = { id: "a", z: "a", d: "M0 0L10 10", style: { strokeStyle: "#111" } };
const member = (id: string) => ({ id, cursor: null, selected: [] });

function fakeDrawing(written = true) {
  const listeners = new Set<(change: DrawingChange) => void>();
  const drawing = {
    onChange(listener: (change: DrawingChange) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Drawing;
  const writes: ShapeChanges[] = [];
  internals.set(drawing, {
    writeShapes(changes) {
      writes.push(changes);
      return written;
    },
    onWrite: () => () => {},
    freezeShapes: () => {},
    frozenShapes: () => new Set(),
    onFreeze: () => () => {},
  });
  const change = (shapes: ShapeChanges, more: Partial<DrawingChange> = {}) => {
    for (const listener of listeners) listener({ shapes, selection: false, view: false, ...more });
  };
  return { drawing, writes, change, listening: () => listeners.size };
}

function setup(options: Partial<RoomOptions> = {}, written = true) {
  const fake = fakeDrawing(written);
  const sent: RoomMessage[] = [];
  const room = createRoom(fake.drawing, { id: "me", send: (m) => sent.push(m), ...options });
  return { ...fake, sent, room };
}

describe("createRoom", () => {
  it("checks the options, and throws a TypeError", () => {
    const { drawing } = fakeDrawing();
    const send = () => {};
    for (const options of [
      undefined,
      null,
      {},
      { id: "", send },
      { id: "x".repeat(65), send },
      { id: 1, send },
      { id: "me" },
      { id: "me", send: "send" },
      { id: "me", send, name: 1 },
      { id: "me", send, color: null },
    ]) {
      expect(
        () => createRoom(drawing, options as unknown as RoomOptions),
        JSON.stringify(options),
      ).toThrow(TypeError);
    }
    expect(() => createRoom(drawing, { id: "x".repeat(64), send })).not.toThrow();
  });

  it("puts a drawing in one room at a time, and in another after destroy()", () => {
    const { drawing, room } = setup();
    expect(() => createRoom(drawing, { id: "you", send: () => {} })).toThrow(Error);
    room.destroy();
    expect(() => createRoom(drawing, { id: "you", send: () => {} })).not.toThrow();
  });

  it("does not count a value it could not listen to as a drawing in a room", () => {
    const notADrawing = {} as Drawing;
    const options = { id: "me", send: () => {} };
    expect(() => createRoom(notADrawing, options)).toThrow(TypeError);
    expect(() => createRoom(notADrawing, options)).toThrow(TypeError);
  });
});

describe("what a room sends", () => {
  it("sends an edit with the shapes of each onChange that has shapes, from you", () => {
    const { change, sent } = setup({ name: "Ann", color: "#e03131" });
    const shapes = { a: LINE, b: null };
    change(shapes);
    expect(sent).toEqual([
      {
        type: "edit",
        member: { id: "me", name: "Ann", color: "#e03131", cursor: null, selected: [] },
        shapes,
      },
    ]);
    expect((sent[0] as { shapes: unknown }).shapes).toBe(shapes);
  });

  it("leaves out the name and the color it was not given", () => {
    const { change, sent } = setup();
    change({ a: LINE });
    expect((sent[0] as { member: object }).member).toStrictEqual(member("me"));
  });

  it("sends nothing for a change of the selection or the view alone", () => {
    const { change, sent } = setup();
    change({}, { selection: true });
    change({}, { view: true });
    expect(sent).toEqual([]);
  });

  it("sends a join on join(), and a leave on destroy(), once", () => {
    const { room, sent, change, listening } = setup();
    room.join();
    expect(sent).toEqual([{ type: "join", member: member("me") }]);
    room.destroy();
    room.destroy();
    expect(sent.slice(1)).toEqual([{ type: "leave", id: "me" }]);
    expect(listening()).toBe(0);
    change({ a: LINE });
    room.join();
    expect(sent).toHaveLength(2);
  });
});

describe("room.receive", () => {
  it("writes the shapes of an edit, with a member or without one, and returns what the write did", () => {
    const { room, writes, sent } = setup();
    const shapes = { a: LINE, gone: null };
    expect(room.receive({ type: "edit", member: member("you"), shapes })).toBe(true);
    expect(room.receive({ type: "edit", shapes })).toBe(true);
    expect(writes).toEqual([shapes, shapes]);
    expect(writes[0]).toBe(shapes);
    expect(sent).toEqual([]);

    const skipped = setup({}, false);
    expect(skipped.room.receive({ type: "edit", shapes })).toBe(false);
  });

  it("reads over a message with your own id", () => {
    const { room, writes } = setup();
    expect(room.receive({ type: "edit", member: member("me"), shapes: { a: LINE } })).toBe(true);
    expect(room.receive({ type: "leave", id: "me" })).toBe(true);
    expect(writes).toEqual([]);
  });

  it("checks a join, a move and a leave, and writes nothing", () => {
    const { room, writes } = setup();
    const you = { id: "you", name: "Bo", color: "red", cursor: { x: 1, y: 2 }, selected: ["a"] };
    expect(room.receive({ type: "join", member: you })).toBe(true);
    expect(room.receive({ type: "move", member: you })).toBe(true);
    expect(room.receive({ type: "leave", id: "you" })).toBe(true);
    expect(writes).toEqual([]);
  });

  it("returns false for what is no message, and writes nothing", () => {
    const { room, writes } = setup();
    const bad = (value: unknown) => room.receive(value as RoomMessage);
    for (const value of [
      undefined,
      null,
      1,
      "edit",
      [],
      {},
      { type: "draw" },
      { type: "edit" },
      { type: "edit", shapes: null },
      { type: "edit", shapes: [LINE] },
      { type: "edit", shapes: "a" },
      { type: "edit", member: null, shapes: {} },
      { type: "edit", member: { id: "you" }, shapes: {} },
      { type: "join" },
      { type: "join", member: { ...member("you"), id: "" } },
      { type: "join", member: { ...member("you"), id: "x".repeat(65) } },
      { type: "join", member: { ...member("you"), name: 1 } },
      { type: "join", member: { ...member("you"), color: {} } },
      { type: "move", member: { ...member("you"), cursor: { x: 1 } } },
      { type: "move", member: { ...member("you"), cursor: { x: 1, y: Number.NaN } } },
      { type: "move", member: { ...member("you"), cursor: undefined } },
      { type: "move", member: { ...member("you"), selected: "a" } },
      { type: "move", member: { ...member("you"), selected: [1] } },
      { type: "leave" },
      { type: "leave", id: 1 },
      { type: "leave", id: "" },
    ]) {
      expect(bad(value), JSON.stringify(value)).toBe(false);
    }
    expect(writes).toEqual([]);
  });

  it("does nothing after destroy()", () => {
    const { room, writes } = setup();
    room.destroy();
    expect(room.receive({ type: "edit", shapes: { a: LINE } })).toBe(false);
    expect(writes).toEqual([]);
  });

  it("does not throw for a drawing without the internals of path2draw", () => {
    const drawing = { onChange: () => () => {} } as unknown as Drawing;
    const room = createRoom(drawing, { id: "me", send: vi.fn() });
    expect(room.receive({ type: "edit", shapes: { a: LINE } })).toBe(false);
  });
});

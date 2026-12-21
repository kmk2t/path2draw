import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomMember, RoomMessage, RoomOptions } from "../publicInterface.ts";
import { fakeDrawing, stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

let nextFrame = () => {};
beforeEach(() => {
  nextFrame = stubFrames();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const you = (more: Partial<RoomMember> = {}): RoomMember => ({
  id: "you",
  name: "Bo",
  color: "#e8590c",
  cursor: null,
  selected: [],
  ...more,
});

function setup(options: Partial<RoomOptions> = {}) {
  const fake = fakeDrawing();
  const sent: RoomMessage[] = [];
  const room = createRoom(fake.drawing, {
    id: "me",
    name: "Ann",
    send: (message) => sent.push(message),
    ...options,
  });
  const moves = () => sent.filter((message) => message.type === "move");
  return { ...fake, sent, room, moves };
}

describe("the cursor and the selection you send", () => {
  it("sends one move a frame, for the last place the pointer was at", () => {
    const { point, moves, sent } = setup();
    point({ x: 10, y: 20 });
    point({ x: 30, y: 40 });
    expect(sent).toEqual([]);
    nextFrame();
    expect(moves()).toEqual([
      {
        type: "move",
        member: { id: "me", name: "Ann", cursor: { x: 30, y: 40 }, selected: [] },
      },
    ]);
    nextFrame();
    expect(moves()).toHaveLength(1);
  });

  it("sends nothing for the same values again, also when the pointer went and came back in a frame", () => {
    const { point, moves } = setup();
    point({ x: 10, y: 20 });
    nextFrame();
    point({ x: 10, y: 20 });
    nextFrame();
    point({ x: 50, y: 50 });
    point({ x: 10, y: 20 });
    nextFrame();
    expect(moves()).toHaveLength(1);
  });

  it("counts the pointer as on the drawing from 0 to the width and the height, and off it outside", () => {
    const { point, moves } = setup();
    const cursors = () => moves().map((move) => (move as { member: RoomMember }).member.cursor);
    for (const at of [
      { x: 0, y: 0 },
      { x: 800, y: 600 },
      { x: -0.5, y: 10 },
      { x: 801, y: 10 },
      { x: 10, y: 600.5 },
      { x: 10, y: 10 },
      null,
    ]) {
      point(at);
      nextFrame();
    }
    expect(cursors()).toEqual([{ x: 0, y: 0 }, { x: 800, y: 600 }, null, { x: 10, y: 10 }, null]);
  });

  it("on an infinite canvas, sends the cursor wherever it is, and none when it leaves the canvas", () => {
    const fake = setup();
    Object.assign(fake.drawing, { width: Infinity, height: Infinity });
    const cursors = () =>
      fake.moves().map((move) => (move as { member: RoomMember }).member.cursor);
    for (const at of [{ x: -5000, y: -20 }, { x: 90_000, y: 70_000 }, null]) {
      fake.point(at);
      nextFrame();
    }
    expect(cursors()).toEqual([{ x: -5000, y: -20 }, { x: 90_000, y: 70_000 }, null]);
  });

  it("sends the selection when onChange says it changed, and not for other changes", () => {
    const { select, change, moves, state } = setup();
    state.selected = ["a"];
    change({}, { view: true });
    nextFrame();
    expect(moves()).toEqual([]);
    select("a", "b");
    nextFrame();
    expect(moves().map((move) => (move as { member: RoomMember }).member.selected)).toEqual([
      ["a", "b"],
    ]);
    select();
    nextFrame();
    expect(moves()).toHaveLength(2);
  });

  it("also sends it when a write took a selected shape away", () => {
    const { select, selectionLeftByAWrite, moves } = setup();
    select("a");
    nextFrame();
    selectionLeftByAWrite();
    nextFrame();
    expect(moves().map((move) => (move as { member: RoomMember }).member.selected)).toEqual([
      ["a"],
      [],
    ]);
  });

  it("puts the values of now in an edit and a join, and then sends no move for them", () => {
    const { point, select, change, room, sent, moves } = setup();
    point({ x: 5, y: 6 });
    select("a");
    change({ a: null });
    room.join();
    nextFrame();
    expect(sent.map((message) => message.type)).toEqual(["edit", "join"]);
    for (const message of sent) {
      expect((message as { member: RoomMember }).member).toEqual({
        id: "me",
        name: "Ann",
        cursor: { x: 5, y: 6 },
        selected: ["a"],
      });
    }
    expect(moves()).toEqual([]);
  });

  it("sends nothing after destroy(), and stops listening to the pointer", () => {
    const { point, room, sent, pointerListening, writeListening } = setup();
    expect(pointerListening()).toBe(2);
    expect(writeListening()).toBe(1);
    point({ x: 1, y: 1 });
    room.destroy();
    nextFrame();
    expect(sent).toEqual([{ type: "leave", id: "me" }]);
    expect(pointerListening()).toBe(0);
    expect(writeListening()).toBe(0);
    point({ x: 2, y: 2 });
    nextFrame();
    expect(sent).toHaveLength(1);
  });
});

describe("the members a room knows", () => {
  it("answers a join with a move of its own, at once, and a move with nothing", () => {
    const { room, point, sent } = setup();
    point({ x: 7, y: 8 });
    room.receive({ type: "move", member: you() });
    expect(sent).toEqual([]);
    expect(room.receive({ type: "join", member: you() })).toBe(true);
    expect(sent).toEqual([
      { type: "move", member: { id: "me", name: "Ann", cursor: { x: 7, y: 8 }, selected: [] } },
    ]);
    nextFrame();
    expect(sent).toHaveLength(1);
  });

  it("does not answer its own join, and reads over its own move", () => {
    const { room, sent, frozen } = setup();
    room.receive({ type: "join", member: { ...you(), id: "me", selected: ["a"] } });
    room.receive({ type: "move", member: { ...you(), id: "me", selected: ["a"] } });
    expect(sent).toEqual([]);
    expect(frozen).toEqual([]);
  });

  it("draws the members as an edit, a join and a move say, and a leave takes one away", () => {
    const { room, painters, state } = setup();
    expect(painters.size).toBe(1);
    const redraws = state.redraws;
    room.receive({ type: "edit", member: you({ cursor: { x: 1, y: 2 } }), shapes: {} });
    room.receive({ type: "join", member: you({ cursor: { x: 3, y: 4 } }) });
    room.receive({ type: "move", member: you({ cursor: { x: 5, y: 6 } }) });
    room.receive({ type: "leave", id: "you" });
    expect(state.redraws).toBe(redraws);
    nextFrame();
    expect(state.redraws).toBe(redraws + 1);
    nextFrame();
    expect(state.redraws).toBe(redraws + 1);
  });

  it("does not take a member away after a time", () => {
    vi.useFakeTimers();
    try {
      const { room, frozen } = setup();
      room.receive({ type: "move", member: you({ selected: ["a"] }) });
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      expect(frozen).toEqual([["a"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forgets the members on join(), then sends a join", () => {
    const { room, frozen, sent } = setup();
    room.receive({ type: "move", member: you({ selected: ["a"] }) });
    room.join();
    expect(frozen).toEqual([["a"], []]);
    expect(sent.map((message) => message.type)).toEqual(["join"]);
    room.receive({ type: "move", member: you({ selected: ["a"] }) });
    expect(frozen.at(-1)).toEqual(["a"]);
  });
});

describe("the shapes someone else has selected", () => {
  it("are kept from changing here: the selected of every member, and only while they have them", () => {
    const { room, frozen } = setup();
    room.receive({ type: "move", member: you({ selected: ["a", "b"] }) });
    room.receive({ type: "join", member: you({ id: "cy", selected: ["c"] }) });
    expect(frozen).toEqual([
      ["a", "b"],
      ["a", "b", "c"],
    ]);
    room.receive({ type: "move", member: you({ selected: ["b"] }) });
    expect(frozen.at(-1)).toEqual(["b", "c"]);
    room.receive({ type: "edit", member: you({ id: "cy", selected: [] }), shapes: {} });
    expect(frozen.at(-1)).toEqual(["b"]);
    room.receive({ type: "leave", id: "you" });
    expect(frozen.at(-1)).toEqual([]);
  });

  it("are not kept from you while you have them selected, one shape at a time", () => {
    const { room, frozen, select } = setup();
    select("a");
    room.receive({ type: "move", member: you({ selected: ["a", "b"] }) });
    expect(frozen.at(-1)).toEqual(["b"]);
    select("a", "b");
    expect(frozen.at(-1)).toEqual([]);
    select();
    expect(frozen.at(-1)).toEqual(["a", "b"]);
    select("b");
    expect(frozen.at(-1)).toEqual(["a"]);
  });

  it("are kept for as long as one member has them, when two have selected the same one", () => {
    const { room, frozen } = setup();
    room.receive({ type: "move", member: you({ selected: ["a"] }) });
    room.receive({ type: "move", member: you({ id: "cy", selected: ["a"] }) });
    room.receive({ type: "leave", id: "you" });
    expect(frozen.at(-1)).toEqual(["a"]);
    room.receive({ type: "leave", id: "cy" });
    expect(frozen.at(-1)).toEqual([]);
  });

  it("are let go of by destroy(), and by nothing but a message or join() before it", () => {
    const { room, frozen } = setup();
    room.receive({ type: "move", member: you({ selected: ["a"] }) });
    room.destroy();
    expect(frozen.at(-1)).toEqual([]);
    const count = frozen.length;
    room.receive({ type: "move", member: you({ selected: ["a"] }) });
    expect(frozen).toHaveLength(count);
  });

  it("leaves the drawing without a freeze for a message that selects nothing", () => {
    const { room, frozen } = setup();
    room.receive({ type: "move", member: you() });
    room.receive({ type: "leave", id: "you" });
    expect(frozen.every((ids) => ids.length === 0)).toBe(true);
  });
});

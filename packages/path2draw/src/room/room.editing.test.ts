import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  RoomMember,
  RoomMessage,
  RoomOptions,
  ShapeChanges,
  ShapeData,
} from "../publicInterface.ts";
import { fakeDrawing, stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

let nextFrame: (time?: number) => void = () => {};
beforeEach(() => {
  nextFrame = stubFrames();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const line = (id: string, d = "M0 0L10 10"): ShapeData => ({
  id,
  z: id,
  d,
  style: { strokeStyle: "#111" },
});
const A = line("a");
const A_MOVED = { ...A, transform: [1, 0, 0, 1, 50, 0] } as ShapeData;
const NEW = line("new", "M0 0L5 5");
const LONGER = line("new", "M0 0L5 5L9 9");

const you = (more: Partial<RoomMember> = {}): RoomMember => ({
  id: "you",
  name: "Bo",
  cursor: null,
  selected: [],
  ...more,
});

function setup(options: Partial<RoomOptions> = {}) {
  const fake = fakeDrawing();
  const sent: RoomMessage[] = [];
  const room = createRoom(fake.drawing, {
    id: "me",
    send: (message) => sent.push(message),
    ...options,
  });
  const moves = () =>
    sent.filter(
      (message): message is Extract<RoomMessage, { type: "move" }> => message.type === "move",
    );
  const editing = () => moves().map((message) => message.member.editing);
  return { ...fake, sent, room, moves, editing };
}

describe("syncThrottle", () => {
  it("is checked as the other options are: a TypeError for no number, a RangeError for a negative or endless one", () => {
    const { drawing } = fakeDrawing();
    const send = () => {};
    const make = (syncThrottle: unknown) => () =>
      createRoom(drawing, { id: "me", send, syncThrottle } as unknown as RoomOptions).destroy();
    for (const value of ["50", null, true, {}, [], 10n]) {
      expect(make(value), String(value)).toThrow(
        new TypeError("createRoom: syncThrottle must be a number"),
      );
    }
    for (const value of [
      -1,
      -0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(make(value), String(value)).toThrow(
        new RangeError("createRoom: syncThrottle must be a finite number of 0 or more"),
      );
    }
    for (const value of [undefined, 0, 0.5, 100]) {
      expect(make(value), String(value)).not.toThrow();
    }
  });
});

describe("what you are drawing, while a tool is pressed", () => {
  it("is not sent by a room without syncThrottle", () => {
    const { pressing, sent } = setup();
    pressing({ new: NEW });
    nextFrame();
    pressing({ new: LONGER });
    nextFrame();
    expect(sent).toEqual([]);
  });

  it("is sent with syncThrottle 0 in a move for each call, once a frame at most, and not again for the same values", () => {
    const { pressing, editing, moves } = setup({ syncThrottle: 0 });
    pressing({ new: NEW });
    expect(moves()).toEqual([]);
    nextFrame();
    expect(editing()).toEqual([{ new: NEW }]);
    pressing({ new: LONGER });
    pressing({ a: null });
    nextFrame();
    expect(editing()).toEqual([{ new: NEW }, { new: LONGER, a: null }]);
    nextFrame();
    pressing({ a: null });
    nextFrame();
    expect(moves()).toHaveLength(2);
  });

  it("is sent once every syncThrottle milliseconds at most, the last of it, in a frame that comes after the wait", () => {
    const { pressing, editing } = setup({ syncThrottle: 100 });
    pressing({ new: NEW });
    nextFrame(1000);
    expect(editing()).toEqual([{ new: NEW }]);
    pressing({ new: LONGER });
    nextFrame(1050);
    expect(editing()).toHaveLength(1);
    nextFrame(1099);
    expect(editing()).toHaveLength(1);
    nextFrame(1100);
    expect(editing()).toEqual([{ new: NEW }, { new: LONGER }]);
    nextFrame(1300);
    expect(editing()).toHaveLength(2);
  });

  it("goes with the cursor and the selection in the move, and a move for the cursor alone keeps the editing last sent", () => {
    const { pressing, point, moves } = setup({ syncThrottle: 100 });
    pressing({ new: NEW });
    point({ x: 1, y: 2 });
    nextFrame(0);
    point({ x: 3, y: 4 });
    pressing({ new: LONGER });
    nextFrame(16);
    expect(moves().map((message) => message.member)).toEqual([
      { id: "me", cursor: { x: 1, y: 2 }, selected: [], editing: { new: NEW } },
      { id: "me", cursor: { x: 3, y: 4 }, selected: [], editing: { new: NEW } },
    ]);
  });

  it("is left out of the edit at the end of the press, and of the moves after it", () => {
    const { pressing, lift, sent, point, moves } = setup({ syncThrottle: 0 });
    pressing({ new: NEW });
    nextFrame();
    lift({ new: LONGER });
    expect(sent.at(-1)).toEqual({
      type: "edit",
      member: { id: "me", cursor: null, selected: [] },
      shapes: { new: LONGER },
    });
    nextFrame();
    point({ x: 1, y: 1 });
    nextFrame();
    expect(moves().at(-1)?.member).not.toHaveProperty("editing");
  });

  it("is let go of by the edit of a cancelled press, and the next move has none", () => {
    const { pressing, lift, sent, select, moves } = setup({ syncThrottle: 0 });
    pressing({ a: A_MOVED });
    nextFrame();
    lift({ a: A });
    expect(sent.at(-1)).toMatchObject({ type: "edit", shapes: { a: A } });
    expect((sent.at(-1) as { member: RoomMember }).member).not.toHaveProperty("editing");
    select("a");
    nextFrame();
    expect(moves().at(-1)?.member).toEqual({ id: "me", cursor: null, selected: ["a"] });
  });

  it("is taken away by a move when a press ends with no shapes to tell", () => {
    const { pressing, lift, sent, moves } = setup({ syncThrottle: 0 });
    pressing({ new: NEW });
    nextFrame();
    lift({});
    nextFrame();
    expect(sent.filter((message) => message.type === "edit")).toEqual([]);
    expect(moves().at(-1)?.member).not.toHaveProperty("editing");
    expect(moves()).toHaveLength(2);
  });

  it("is taken away by a move when a press ends with nothing changed, and so no call of onChange", () => {
    const { pressing, letGo, sent, moves } = setup({ syncThrottle: 0 });
    pressing({ a: A_MOVED });
    nextFrame();
    pressing({ a: A });
    nextFrame();
    letGo();
    nextFrame();
    expect(sent.filter((message) => message.type === "edit")).toEqual([]);
    expect(moves().map((message) => message.member.editing)).toEqual([
      { a: A_MOVED },
      { a: A },
      undefined,
    ]);
  });

  it("is not sent once the press has ended, even if it waited for syncThrottle", () => {
    const { pressing, letGo, editing } = setup({ syncThrottle: 100 });
    pressing({ a: A_MOVED });
    nextFrame(0);
    pressing({ a: A });
    nextFrame(50);
    letGo();
    nextFrame(150);
    nextFrame(300);
    expect(editing()).toEqual([{ a: A_MOVED }, undefined]);
  });

  it("is sent from the next press on, without what the last press drew", () => {
    const { pressing, lift, editing } = setup({ syncThrottle: 0 });
    pressing({ new: NEW });
    nextFrame();
    lift({ new: LONGER });
    pressing({ a: null });
    nextFrame();
    expect(editing().at(-1)).toEqual({ a: null });
  });

  it("is not sent after destroy()", () => {
    const { pressing, room, sent } = setup({ syncThrottle: 0 });
    pressing({ new: NEW });
    room.destroy();
    nextFrame();
    expect(sent).toEqual([{ type: "leave", id: "me" }]);
  });
});

describe("what someone else is drawing", () => {
  const editingOf = (editing: ShapeChanges, more: Partial<RoomMember> = {}): RoomMessage => ({
    type: "move",
    member: you({ editing, ...more }),
  });

  it("is taken, and changes neither the shapes nor anything else of the drawing", () => {
    const { room, writes, sent, frozen } = setup();
    expect(room.receive(editingOf({ a: A_MOVED, new: NEW, gone: null }))).toBe(true);
    expect(writes).toEqual([]);
    expect(sent).toEqual([]);
    expect(frozen.at(-1)).toEqual(["a", "gone", "new"]);
  });

  it("is checked: a move whose editing is not of that form returns false and changes nothing", () => {
    const { room, frozen, writes } = setup();
    for (const editing of [
      null,
      1,
      "a",
      [],
      [A],
      { a: 1 },
      { a: "M0 0" },
      { a: [A] },
      { a: true },
    ]) {
      expect(
        room.receive({
          type: "move",
          member: you({ editing: editing as unknown as ShapeChanges }),
        }),
        JSON.stringify(editing),
      ).toBe(false);
    }
    expect(frozen).toEqual([]);
    expect(writes).toEqual([]);
  });

  it("keeps the shapes the member is changing from changing here, but not the ones that do not pass the check", () => {
    const { room, frozen } = setup();
    const broken = { ...line("bad"), d: "not a path" };
    const otherId = line("other");
    room.receive(editingOf({ a: A_MOVED, bad: broken, wrong: otherId, gone: null }));
    expect(frozen.at(-1)).toEqual(["a", "gone"]);
  });

  it("does not keep from you a shape you had selected first", () => {
    const { room, frozen, select } = setup();
    select("a");
    room.receive(editingOf({ a: A_MOVED, b: null }));
    expect(frozen.at(-1)).toEqual(["b"]);
  });

  it("is let go of by the edit of the member, and by a move without editing", () => {
    const { room, frozen, writes } = setup();
    room.receive(editingOf({ a: A_MOVED }));
    room.receive({ type: "edit", member: you(), shapes: { a: A_MOVED } });
    expect(frozen.at(-1)).toEqual([]);
    expect(writes).toEqual([{ a: A_MOVED }]);
    room.receive(editingOf({ a: null }));
    expect(frozen.at(-1)).toEqual(["a"]);
    room.receive({ type: "move", member: you() });
    expect(frozen.at(-1)).toEqual([]);
  });

  it("is let go of by a leave, by join() and by destroy()", () => {
    const { room, frozen } = setup();
    room.receive(editingOf({ a: A_MOVED }));
    room.receive({ type: "leave", id: "you" });
    expect(frozen.at(-1)).toEqual([]);
    room.receive(editingOf({ a: A_MOVED }));
    room.join();
    expect(frozen.at(-1)).toEqual([]);
    room.receive(editingOf({ a: A_MOVED }));
    room.destroy();
    expect(frozen.at(-1)).toEqual([]);
  });

  it("stays while the member is quiet", () => {
    vi.useFakeTimers();
    try {
      const { room, frozen } = setup();
      room.receive(editingOf({ a: A_MOVED }));
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      expect(frozen.at(-1)).toEqual(["a"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("redraws the drawing when it changes, and not for the same editing again", () => {
    const { room, state } = setup();
    room.receive(editingOf({ new: NEW }));
    nextFrame();
    const redraws = state.redraws;
    room.receive(editingOf({ new: NEW }));
    nextFrame();
    expect(state.redraws).toBe(redraws);
    room.receive(editingOf({ new: LONGER }));
    nextFrame();
    expect(state.redraws).toBe(redraws + 1);
  });
});

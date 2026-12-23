import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomMember, RoomMessage, ShapeData } from "../publicInterface.ts";
import { fakeDrawing, stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

beforeEach(() => {
  stubFrames();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const member = (id: string, more: Partial<RoomMember> = {}): RoomMember => ({
  id,
  cursor: null,
  selected: [`${id}-shape`],
  ...more,
});
const ids = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => `${prefix}${String(i).padStart(4, "0")}`);

function setup() {
  const fake = fakeDrawing();
  const sent: RoomMessage[] = [];
  const room = createRoom(fake.drawing, { id: "me", send: (message) => sent.push(message) });
  const move = (from: RoomMember) => room.receive({ type: "move", member: from });
  const heldShapeIds = () => fake.frozen.at(-1) ?? [];
  const fill = (count: number) => {
    for (const id of ids(count, "peer")) move(member(id));
  };
  return { ...fake, sent, room, move, heldShapeIds, fill };
}

describe("the members a room keeps", () => {
  it("keeps 64, and takes the move of a 65th without keeping it", () => {
    const { move, heldShapeIds, fill } = setup();
    fill(64);
    expect(heldShapeIds()).toHaveLength(64);
    expect(move(member("late"))).toBe(true);
    expect(heldShapeIds()).toHaveLength(64);
    expect(heldShapeIds()).not.toContain("late-shape");
  });

  it("writes the shapes of an edit of a 65th, and returns true", () => {
    const { room, writes, heldShapeIds, fill } = setup();
    fill(64);
    const shape: ShapeData = { id: "a", z: "a", d: "M0 0L1 1", style: { strokeStyle: "#111" } };
    expect(room.receive({ type: "edit", member: member("late"), shapes: { a: shape } })).toBe(true);
    expect(writes).toEqual([{ a: shape }]);
    expect(heldShapeIds()).not.toContain("late-shape");
  });

  it("answers the join of a 65th with a move, as of anyone", () => {
    const { room, sent, fill } = setup();
    fill(64);
    expect(room.receive({ type: "join", member: member("late") })).toBe(true);
    expect(sent.map((message) => message.type)).toEqual(["move"]);
  });

  it("keeps one more once one of the 64 leaves, and not the ones before", () => {
    const { room, move, heldShapeIds, fill } = setup();
    fill(64);
    move(member("late"));
    room.receive({ type: "leave", id: "peer0000" });
    expect(heldShapeIds()).toHaveLength(63);
    move(member("next"));
    expect(heldShapeIds()).toHaveLength(64);
    expect(heldShapeIds()).toContain("next-shape");
    move(member("late"));
    expect(heldShapeIds()).not.toContain("late-shape");
  });

  it("takes what a member it knows tells, also with 64", () => {
    const { move, heldShapeIds, fill } = setup();
    fill(64);
    move(member("peer0063", { selected: ["other"] }));
    expect(heldShapeIds()).toContain("other");
    expect(heldShapeIds()).not.toContain("peer0063-shape");
  });

  it("has room for 64 again after join()", () => {
    const { room, move, heldShapeIds, fill } = setup();
    fill(64);
    room.join();
    expect(move(member("late"))).toBe(true);
    expect(heldShapeIds()).toEqual(["late-shape"]);
  });
});

describe("what a room keeps of one member", () => {
  it("is the first 1000 of selected", () => {
    const { move, heldShapeIds } = setup();
    const selected = ids(1001, "s");
    expect(move(member("you", { selected }))).toBe(true);
    expect(heldShapeIds()).toEqual(selected.slice(0, 1000));
  });

  it("is the first 100 of editing", () => {
    const { move, heldShapeIds } = setup();
    const shapes = ids(101, "e");
    const editing = Object.fromEntries(shapes.map((id) => [id, null]));
    expect(move(member("you", { selected: [], editing }))).toBe(true);
    expect(heldShapeIds()).toEqual(shapes.slice(0, 100));
  });
});

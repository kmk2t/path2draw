import { afterEach, describe, expect, it, vi } from "vitest";
import { canvasForSquares, mouseOn, square } from "../../testing/squares.ts";
// colocation-ignore: the room joins two real drawings of draw
import { draw } from "../pointer/attach.ts";
import { moveTool } from "../pointer/move.ts";
import type { Drawing, RoomMessage } from "../publicInterface.ts";
import { stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

afterEach(() => vi.unstubAllGlobals());

const CHARACTER = [
  square("l1", 0, "body/eyeL"),
  square("l2", 40, "body/eyeL"),
  square("m", 80, "body"),
  square("tree", 300),
];
const [ON_L1, ON_M] = [15, 95];
const RIGHT_40 = [1, 0, 0, 1, 40, 0] as const;

function side(id: string) {
  const canvas = canvasForSquares();
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  const drawing = draw(canvas, { tool: moveTool() });
  const sent: RoomMessage[] = [];
  const room = createRoom(drawing, { id, send: (message) => sent.push(message) });
  return { drawing, room, sent, mouse: mouseOn(canvas) };
}

/** Two members with the same shapes. What they send waits for `deliver`, so messages can cross; it returns those of A. */
function twoMembers(shapes = CHARACTER) {
  const [a, b] = [side("A"), side("B")];
  const frame = stubFrames();
  const deliver = (): RoomMessage[] => {
    frame();
    const [ofA, ofB] = [a.sent.splice(0), b.sent.splice(0)];
    const copy = (message: RoomMessage) => JSON.parse(JSON.stringify(message));
    for (const message of ofA) expect(b.room.receive(copy(message))).toBe(true);
    for (const message of ofB) expect(a.room.receive(copy(message))).toBe(true);
    return ofA;
  };
  a.drawing.update(shapes);
  deliver();
  return { A: a.drawing, B: b.drawing, a, b, deliver };
}

const groupsIn = (drawing: Drawing) =>
  Object.fromEntries(drawing.shapes.map((s) => [s.id, s.groups?.join("/") ?? ""]));
const xOf = (drawing: Drawing) =>
  Object.fromEntries(drawing.shapes.map((s) => [s.id, s.transform?.[4] ?? 0]));
const edits = (messages: RoomMessage[]) =>
  messages.flatMap((message) => (message.type === "edit" ? [message.shapes] : []));
const by40 = (id: string) => [{ id, transformBy: RIGHT_40 }];

const LOOSE = { l1: "eyeL", l2: "eyeL", m: "", tree: "" };
const AT_START = { l1: 0, l2: 40, m: 80, tree: 300 };
const MOVED = { l1: 40, l2: 80, m: 120, tree: 300 };

describe("a group in a room", () => {
  it("comes over with its shapes, and is undone and back on both sides", () => {
    const { A, B, deliver } = twoMembers();
    expect(B.shapes).toEqual(A.shapes);
    A.ungroup(["body"]);
    deliver();
    expect(groupsIn(B)).toEqual(LOOSE);
    A.undo();
    deliver();
    expect(B.shapes).toEqual(A.shapes);
    expect(groupsIn(B).l1).toBe("body/eyeL");
  });

  it("has an id that names nothing once someone else undid it, until they undo that", () => {
    const { A, B, deliver } = twoMembers();
    B.ungroup(["body"]);
    deliver();
    expect([
      A.select(["body"]),
      A.remove(["body"]),
      A.duplicate(["body"]),
      A.group(["body"]),
      A.ungroup(["body"]),
      A.getByIds(["body"]),
    ]).toEqual([false, [], [], null, [], []]);
    expect(() => A.update([{ id: "body", hidden: true }])).toThrow(TypeError);
    expect(() => A.update(by40("body"))).toThrow(TypeError);
    B.undo();
    deliver();
    expect(A.getByIds(["body"])).toHaveLength(3);
  });

  it("is moved by transformBy, which is sent as the transform that comes out", () => {
    const { A, B, deliver } = twoMembers();
    A.update(by40("body"));
    expect(JSON.stringify(deliver())).not.toContain("transformBy");
    expect(xOf(B)).toEqual(MOVED);
  });
});

describe("someone else holding a shape of a group", () => {
  it("keeps a press from selecting the group; a double press selects the part nobody holds", () => {
    const { A, B, b, deliver } = twoMembers();
    A.select(["eyeL"]);
    deliver();
    b.mouse.press(ON_M);
    expect(B.selection.ids).toEqual([]);
    b.mouse.twice(ON_M);
    expect(B.selection.ids).toEqual(["m"]);
  });

  it("is left out by select, which returns false", () => {
    const { A, B, deliver } = twoMembers();
    A.select(["eyeL"]);
    deliver();
    expect(B.select(["body"])).toBe(false);
    expect(B.selection.ids).toEqual(["m"]);
  });
});

describe("one undoes a group while the other moves it", () => {
  it("moves the loose shapes when the undoing arrives first", () => {
    const { A, B, b, deliver } = twoMembers();
    A.ungroup(["body"]);
    deliver();
    b.mouse.drag([ON_M, 5], [ON_M + 40, 5]);
    deliver();
    for (const drawing of [A, B]) {
      expect(groupsIn(drawing)).toEqual(LOOSE);
      expect(xOf(drawing)).toEqual({ ...AT_START, m: 120 });
    }
  });

  it("writes no move when the undoing arrives during the drag", () => {
    const { A, B, b, deliver } = twoMembers();
    b.mouse.hold([ON_L1, 5], [ON_L1 + 40, 5]);
    A.ungroup(["body"]);
    deliver();
    b.mouse.release([ON_L1 + 40, 5]);
    deliver();
    for (const drawing of [A, B]) {
      expect(groupsIn(drawing)).toEqual(LOOSE);
      expect(xOf(drawing)).toEqual(AT_START);
    }
  });

  it.each(["a drag", "transformBy"])(
    "differs when the messages cross, until the next change of those shapes: %s",
    (how) => {
      const { A, B, b, deliver } = twoMembers();
      A.ungroup(["body"]);
      if (how === "a drag") b.mouse.drag([ON_L1, 5], [ON_L1 + 40, 5]);
      else B.update(by40("body"));
      deliver();
      expect([groupsIn(A), xOf(A)]).toEqual([
        { l1: "body/eyeL", l2: "body/eyeL", m: "body", tree: "" },
        MOVED,
      ]);
      expect([groupsIn(B), xOf(B)]).toEqual([LOOSE, AT_START]);

      A.update(by40("body"));
      deliver();
      expect(B.shapes).toEqual(A.shapes);
    },
  );

  it("differs in the moved part only when the other moved one eye", () => {
    const { A, B, deliver } = twoMembers();
    A.ungroup(["body"]);
    B.update([{ id: "eyeL", transformBy: [1, 0, 0, 1, 20, 0] }]);
    deliver();
    expect([groupsIn(A), xOf(A)]).toEqual([
      { l1: "body/eyeL", l2: "body/eyeL", m: "", tree: "" },
      { ...AT_START, l1: 20, l2: 60 },
    ]);
    expect([groupsIn(B), xOf(B)]).toEqual([LOOSE, AT_START]);

    B.update(by40("eyeL"));
    deliver();
    expect(B.shapes).toEqual(A.shapes);
  });
});

describe("a duplicate of a group in a room", () => {
  it("is one message with the copies only, with their groups", () => {
    const { A, B, deliver } = twoMembers();
    const ids = A.duplicate(["body"]);
    const [edit, ...more] = edits(deliver());
    expect(more).toEqual([]);
    expect(Object.keys(edit ?? {}).sort()).toEqual([...ids].sort());
    expect(Object.values(edit ?? {}).map((shape) => shape?.groups?.length)).toEqual([2, 2, 1]);
    expect(B.shapes).toEqual(A.shapes);
    A.undo();
    expect(edits(deliver())).toHaveLength(1);
    expect(B.shapes).toEqual(A.shapes);
  });

  const meanwhile = (given: string[], other: (drawing: Drawing) => void) => {
    const { A, B, deliver } = twoMembers();
    const ids = A.duplicate(given);
    const copies = A.getByIds(ids);
    other(B);
    deliver();
    expect(B.shapes).toEqual(A.shapes);
    expect(B.getByIds(ids)).toEqual(copies);
    return { A, ids, groups: copies.map((shape) => shape.groups ?? []) };
  };

  it.each<[string, (drawing: Drawing) => void, object]>([
    ["moves", (drawing) => drawing.update(by40("body")), MOVED],
    ["removes", (drawing) => drawing.remove(["body"]), { tree: 300 }],
    ["ungroups", (drawing) => drawing.ungroup(["body"]), AT_START],
  ])("of the whole stays as it was copied while the other %s the original", (_, other, left) => {
    const { A, groups } = meanwhile(["body"], other);
    expect(xOf(A)).toMatchObject(left);
    expect(A.shapes).toHaveLength(Object.keys(left).length + 3);
    const [l1, l2, m] = groups;
    expect(m).toHaveLength(1);
    expect(l1).toEqual([m?.[0], expect.any(String)]);
    expect(l2).toEqual(l1);
  });

  const ungroup = (drawing: Drawing) => drawing.ungroup(["body"]);

  it("of one eye is still one eye when the other ungroups the whole, undone by one ungroup", () => {
    const { A, ids, groups } = meanwhile(["eyeL"], ungroup);
    expect(groupsIn(A)).toMatchObject(LOOSE);
    expect(groups[0]).toEqual(["body", expect.any(String)]);
    expect(groups[1]).toEqual(groups[0]);
    A.ungroup(ids);
    expect(A.getByIds(ids).map((shape) => shape.groups)).toEqual([undefined, undefined]);
  });

  it("of an eye and one more line stays a group of its own", () => {
    const shapes = [...CHARACTER, square("n", 120, "body")];
    const { A, B, deliver } = twoMembers(shapes);
    const ids = A.duplicate(["eyeL", "m"]);
    B.ungroup(["body"]);
    deliver();
    expect(B.shapes).toEqual(A.shapes);
    expect(A.getByIds(["body"]).map((shape) => shape.id)).toEqual(expect.arrayContaining([...ids]));
    expect(A.getByIds(["body"])).toHaveLength(3);
    expect(groupsIn(A)).toMatchObject({ l1: "eyeL", m: "", n: "" });
  });

  it("of one line of an eye is a plain shape", () => {
    const { A, ids, groups } = meanwhile(["l1"], ungroup);
    expect(groups).toEqual([["body", "eyeL"]]);
    expect(A.ungroup(ids)).toEqual([]);
    A.remove(["l1", "l2", "m", "tree"]);
    expect(A.toSVG()).not.toContain("<g>");
  });

  it("is there twice when both duplicate the whole, each a group of its own", () => {
    const { A, B, deliver } = twoMembers();
    const [byA, byB] = [A.duplicate(["body"]), B.duplicate(["body"])];
    deliver();
    expect(B.shapes).toEqual(A.shapes);
    const outer = (ids: string[]) => new Set(A.getByIds(ids).map((shape) => shape.groups?.[0]));
    expect([outer(byA).size, outer(byB).size]).toEqual([1, 1]);
    expect(outer(byA)).not.toEqual(outer(byB));
    const copies = A.shapes.filter((s) => [...byA, ...byB].includes(s.id));
    const whose = copies.map((shape) => (byA.includes(shape.id) ? "A" : "B")).join("");
    expect(whose).toMatch(/^(AB|BA){3}$/);
    expect(A.toSVG()).toBe(B.toSVG());
  });
});

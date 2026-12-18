import { describe, expect, it } from "vitest";
import type { RoomMember } from "../publicInterface.ts";
import { COLOR_LIMIT, colorOfId, NAME_LIMIT, peerOf, shortName } from "./peers.ts";

const member = (more: Partial<RoomMember> = {}): RoomMember => ({
  id: "you",
  name: "Bo",
  color: "#e03131",
  cursor: { x: 10, y: 20 },
  selected: ["a"],
  ...more,
});

describe("shortName", () => {
  it("keeps a name of up to the limit as it is", () => {
    expect(shortName("Bo")).toBe("Bo");
    expect(shortName("x".repeat(NAME_LIMIT))).toBe("x".repeat(NAME_LIMIT));
  });

  it("cuts a longer name at the limit", () => {
    expect(shortName("x".repeat(NAME_LIMIT + 1))).toBe("x".repeat(NAME_LIMIT));
    expect(shortName("x".repeat(10_000))).toHaveLength(NAME_LIMIT);
  });

  it("counts a character that takes two code units as one, and does not cut it in two", () => {
    const cut = shortName("𠮷".repeat(NAME_LIMIT + 5)) as string;
    expect([...cut]).toHaveLength(NAME_LIMIT);
    expect(cut).toBe("𠮷".repeat(NAME_LIMIT));
  });

  it("leaves no name as none", () => {
    expect(shortName(undefined)).toBeUndefined();
  });
});

describe("peerOf", () => {
  it("takes the values of the member, with the name cut", () => {
    const peer = peerOf(member({ name: "y".repeat(100) }));
    expect(peer).toMatchObject({
      id: "you",
      color: "#e03131",
      cursor: { x: 10, y: 20 },
      selected: ["a"],
    });
    expect(peer.name).toBe("y".repeat(NAME_LIMIT));
  });

  it("does not follow the member after: its cursor and selection are copies", () => {
    const source = member({ cursor: { x: 1, y: 2 }, selected: ["a"] });
    const peer = peerOf(source);
    (source.cursor as { x: number }).x = 99;
    (source.selected as string[]).push("b");
    expect(peer.cursor).toEqual({ x: 1, y: 2 });
    expect(peer.selected).toEqual(["a"]);
  });

  it("makes the same signature for the same values, and another for any change", () => {
    const signature = (more: Partial<RoomMember> = {}) => peerOf(member(more)).signature;
    expect(signature()).toBe(signature());
    expect(signature({ name: "Cy" })).not.toBe(signature());
    expect(signature({ color: "#000" })).not.toBe(signature());
    expect(signature({ cursor: { x: 10, y: 21 } })).not.toBe(signature());
    expect(signature({ cursor: null })).not.toBe(signature());
    expect(signature({ selected: ["a", "b"] })).not.toBe(signature());
    expect(signature({ selected: ["a b"] })).not.toBe(signature({ selected: ["a", "b"] }));
  });

  it("makes the same signature for names that are the same after the cut", () => {
    const long = (tail: string) =>
      peerOf(member({ name: "x".repeat(NAME_LIMIT) + tail })).signature;
    expect(long("1")).toBe(long("2"));
  });

  it("keeps no color that is too long to be one, and the same signature for any such color", () => {
    const long = (more: string) => peerOf(member({ color: `#${more.repeat(COLOR_LIMIT)}` }));
    expect(long("a").color).toBeUndefined();
    expect(long("a").signature).toBe(long("b").signature);
    expect(peerOf(member({ color: "x".repeat(COLOR_LIMIT) })).color).toBe("x".repeat(COLOR_LIMIT));
  });

  it("leaves the cursor none for none", () => {
    expect(peerOf(member({ cursor: null })).cursor).toBeNull();
  });

  describe("editing", () => {
    const shape = (id: string, d = "M0 0L10 10") => ({ id, z: id, d, style: {} });

    it("is none without editing", () => {
      expect(peerOf(member()).editing).toEqual([]);
    });

    it("keeps the shapes that pass the check of an edit, and the ids of null", () => {
      const editing = {
        a: shape("a"),
        gone: null,
        bad: shape("bad", "M0 0 nothing"),
        other: shape("not-other"),
        noz: { id: "noz", d: "M0 0", style: {} },
        more: { ...shape("more"), points: [0, 0] },
      };
      const peer = peerOf(member({ editing: editing as never }));
      expect(peer.editing.map(([id]) => id)).toEqual(["a", "gone"]);
      expect(peer.editing[0]?.[1]).toMatchObject(shape("a"));
      expect(peer.editing[1]?.[1]).toBeNull();
    });

    it("does not follow the member after", () => {
      const editing = { a: shape("a") };
      const peer = peerOf(member({ editing }));
      editing.a.d = "M5 5L6 6";
      expect(peer.editing[0]?.[1]).toMatchObject({ d: "M0 0L10 10" });
    });

    it("makes another signature for other editing, and the same for the same", () => {
      const signature = (editing?: Record<string, ReturnType<typeof shape> | null>) =>
        peerOf(member(editing ? { editing } : {})).signature;
      expect(signature({ a: shape("a") })).toBe(signature({ a: shape("a") }));
      expect(signature({ a: shape("a") })).not.toBe(signature());
      expect(signature({ a: shape("a") })).not.toBe(signature({ a: shape("a", "M0 0L9 9") }));
      expect(signature({ a: null })).not.toBe(signature({ a: shape("a") }));
      expect(signature({ a: null })).not.toBe(signature({ b: null }));
    });
  });
});

describe("colorOfId", () => {
  it("is the same for the same id, and a color that is dark enough to be seen", () => {
    expect(colorOfId("you")).toBe(colorOfId("you"));
    expect(colorOfId("you")).toMatch(/^hsl\(\d{1,3} 70% 40%\)$/);
  });

  it("differs for ids that differ", () => {
    const colors = new Set(["a", "b", "c", "ann", "bo", "user-1", "user-2"].map(colorOfId));
    expect(colors.size).toBeGreaterThan(4);
  });

  it("makes a color of any id, an empty one too", () => {
    expect(colorOfId("")).toMatch(/^hsl\(/);
    expect(colorOfId("𠮷".repeat(1000))).toMatch(/^hsl\(/);
  });
});

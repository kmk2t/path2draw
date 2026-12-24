import { describe, expect, it } from "vitest";
import {
  given,
  grouped,
  groupsOf,
  groupsOfCopies,
  levelAround,
  levelsOf,
  type Member,
  partsOf,
  shapeIdsOf,
  ungrouped,
} from "./groups.ts";

const shape = (id: string, path = "", more: Partial<Member> = {}): Member => ({
  id,
  ...(path && { groups: path.split("/") }),
  ...more,
});
const BODY = [
  shape("l1", "body/eyeL"),
  shape("l2", "body/eyeL"),
  shape("r1", "body/eyeR"),
  shape("r2", "body/eyeR"),
  shape("m", "body"),
  shape("tree"),
];
const hiding = (...ids: string[]): Member[] =>
  BODY.map((s) => (ids.includes(s.id) ? { ...s, hidden: true } : s));
const ids = (shapes: readonly Member[]): string => shapes.map((s) => s.id).join(" ");
const newIds = () => {
  let n = 0;
  return () => `new${++n}`;
};
const groupsAfter = (shapes: Member[], writes: readonly { id: string; groups: string[] }[]) =>
  shapes.map((s) => (writes.find((w) => w.id === s.id) ?? s).groups?.join("/") ?? "");

describe("shapeIdsOf", () => {
  it("puts the shapes of a group in the place of its id, each once", () => {
    expect(shapeIdsOf(BODY, ["tree", "body", "eyeL", "l1", "none"])).toEqual([
      "tree",
      "l1",
      "l2",
      "r1",
      "r2",
      "m",
      "none",
    ]);
  });

  it("takes an id that a shape has for the shape", () => {
    const shapes = [shape("eye"), shape("a", "eye"), shape("b", "eye")];
    expect(shapeIdsOf(shapes, ["eye"])).toEqual(["eye"]);
  });

  it("finds the group in two places", () => {
    const shapes = [shape("a", "body/eye"), shape("b", "body"), shape("c", "eye")];
    expect(shapeIdsOf(shapes, ["eye"])).toEqual(["a", "c"]);
  });

  it("leaves the id of a group with nothing to keep", () => {
    const visible = (s: Member) => !s.hidden;
    expect(shapeIdsOf(hiding("l1"), ["eyeL"], visible)).toEqual(["l2"]);
    expect(shapeIdsOf(hiding("l1", "l2"), ["eyeL"], visible)).toEqual(["eyeL"]);
  });
});

describe("given", () => {
  it("brings the hidden and locked shapes of a group whose others are all given", () => {
    expect(ids(given(hiding("m"), ["l1", "l2", "r1", "r2"]).shapes)).toBe("l1 l2 r1 r2 m");
    expect(ids(given(hiding("m"), ["l1", "l2", "r1"]).shapes)).toBe("l1 l2 r1");
  });

  it("does not bring a group that is hidden whole for nothing", () => {
    const shapes = [shape("a", "g", { hidden: true }), shape("b", "g", { hidden: true })];
    expect(given(shapes, []).shapes).toEqual([]);
    expect(given(shapes, ["a"]).whole("g")).toBe(false);
    expect(given(shapes, ["a", "b"]).whole("g")).toBe(true);
  });
});

describe("grouped and ungrouped", () => {
  it("keeps a group inside the new one, and takes a part of a group out of it", () => {
    const { id, writes } = grouped(given(BODY, ["l1", "l2", "m", "tree"]), newIds());
    expect(id).toBe("new1");
    expect(groupsAfter(BODY, writes)).toEqual([
      "new1/eyeL",
      "new1/eyeL",
      "body/eyeR",
      "body/eyeR",
      "new1",
      "new1",
    ]);
  });

  it("keeps two groups apart that would get the same path", () => {
    const shapes = [
      shape("a", "x/eye"),
      shape("b", "x/eye"),
      shape("c", "x"),
      shape("d", "eye"),
      shape("e", "eye"),
    ];
    const both = grouped(given(shapes, ["a", "b", "d", "e"]), newIds());
    expect(groupsAfter(shapes, both.writes)).toEqual([
      "new1/eye",
      "new1/eye",
      "x",
      "new1/new2",
      "new1/new2",
    ]);
    const loose = ungrouped(given(shapes, ["a", "b", "c"]), newIds());
    expect(loose.ids).toEqual(["x"]);
    expect(groupsAfter(shapes, loose.writes)).toEqual(["new1", "new1", "", "eye", "eye"]);
  });

  it("undoes levels with the same shapes together", () => {
    const shapes = [shape("a", "x/y/z"), shape("b", "x/y/z"), shape("c", "x/y/z/w")];
    const { ids: undone, writes } = ungrouped(given(shapes, ["a", "b", "c"]), newIds());
    expect(undone).toEqual(["x", "y", "z"]);
    expect(groupsAfter(shapes, writes)).toEqual(["", "", "w"]);
  });
});

describe("groupsOfCopies", () => {
  it("gives a new id to what is copied whole only", () => {
    const eye = given(BODY, ["l1", "l2"]);
    const copy = groupsOfCopies(eye.whole, newIds());
    expect(eye.shapes.map(copy)).toEqual([
      { groups: ["body", "new1"] },
      { groups: ["body", "new1"] },
    ]);
  });
});

describe("levelsOf, levelAround and partsOf", () => {
  const levels = (shapes: readonly Member[], id: string) =>
    levelsOf(groupsOf(shapes), shapes.find((s) => s.id === id) as Member).map(ids);

  it("goes from the outermost group in to the shape", () => {
    expect(levels(BODY, "l1")).toEqual(["l1 l2 r1 r2 m", "l1 l2", "l1"]);
    expect(levels(BODY, "tree")).toEqual(["tree"]);
  });

  it("skips a level with the same shapes, also when others are hidden", () => {
    expect(levels(hiding("r1", "r2", "m"), "l1")).toEqual(["l1 l2", "l1"]);
    expect(levels(hiding("l2"), "l1")).toEqual(["l1 r1 r2 m", "l1"]);
  });

  it("finds the group around a part of it", () => {
    const [l1, l2, r1, r2, m, tree] = BODY as [Member, Member, Member, Member, Member, Member];
    const ofL1 = levelsOf(groupsOf(BODY), l1);
    expect(levelAround(ofL1, [])).toBe(-1);
    expect(levelAround(ofL1, [l1, l2, r1, r2, m])).toBe(-1);
    expect(levelAround(ofL1, [r1, r2])).toBe(0);
    expect(levelAround(ofL1, [l2])).toBe(1);
    expect(levelAround(ofL1, [l1, tree])).toBe(-1);
  });

  it("parts a selection into whole groups and shapes", () => {
    const parts = (...chosen: string[]) =>
      partsOf(
        groupsOf(BODY),
        BODY.filter((s) => chosen.includes(s.id)),
      ).map(ids);
    expect(parts("l1", "l2", "r1", "r2", "m", "tree")).toEqual(["l1 l2 r1 r2 m", "tree"]);
    expect(parts("l1", "l2", "r1")).toEqual(["l1 l2", "r1"]);
  });
});

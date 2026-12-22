import { describe, expect, it } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { validationError } from "../../testing/validation-error.ts";
import type { ShapeUpdate } from "../publicInterface.ts";
import type { Drawing } from "./attach.ts";
import { draw } from "./attach.ts";

const line = (id: string, groups = "", more: Partial<ShapeUpdate> = {}): ShapeUpdate => ({
  id,
  d: "M0 0L10 10",
  style: { strokeStyle: "#123" },
  ...(groups && { groups: groups.split("/") }),
  ...more,
});
const CHARACTER = [
  line("l1", "body/eyeL"),
  line("l2", "body/eyeL"),
  line("r1", "body/eyeR"),
  line("r2", "body/eyeR"),
  line("m", "body"),
  line("tree"),
];

function open(shapes: ShapeUpdate[] = CHARACTER): Drawing {
  const drawing = draw(fakeCanvas());
  drawing.update(shapes);
  return drawing;
}

const order = (drawing: Drawing) => drawing.shapes.map((shape) => shape.id).join(" ");
const groupsIn = (drawing: Drawing) =>
  Object.fromEntries(drawing.shapes.map((s) => [s.id, s.groups?.join("/") ?? ""]));
const groupsOf = (drawing: Drawing, ids: readonly string[]) =>
  drawing.getByIds(ids).map((s) => s.groups ?? []);
const xOf = (drawing: Drawing) =>
  Object.fromEntries(drawing.shapes.map((s) => [s.id, s.transform?.[4] ?? 0]));
const RIGHT_40 = [1, 0, 0, 1, 40, 0] as const;

/** What `act` returns, and how often `onChange` was called meanwhile. */
function counted<T>(drawing: Drawing, act: () => T): [result: T, changes: number] {
  let changes = 0;
  const stop = drawing.onChange(() => changes++);
  const result = act();
  stop();
  return [result, changes];
}

describe("the groups of a shape in drawing.update", () => {
  it("are written, read, and taken away by an empty array", () => {
    const drawing = open();
    expect(drawing.getByIds(["l1"])[0]?.groups).toEqual(["body", "eyeL"]);
    drawing.update([{ id: "l1", groups: [] }]);
    expect(drawing.getByIds(["l1"])[0]).not.toHaveProperty("groups");
    expect(drawing.getByIds(["tree"])[0]).not.toHaveProperty("groups");
  });

  it("stay when the color, z, transform, path, hidden or locked change", () => {
    const drawing = open();
    drawing.update([
      { id: "l1", style: { strokeStyle: "red" }, z: { above: "tree" }, transform: RIGHT_40 },
      { id: "l1", d: "M5 5L6 6", hidden: true, locked: true },
    ]);
    expect(drawing.getByIds(["l1"])[0]).toMatchObject({
      groups: ["body", "eyeL"],
      style: { strokeStyle: "red" },
      transform: RIGHT_40,
      hidden: true,
    });
  });

  it("are the same in a drawing made from toJSON", () => {
    const drawing = open();
    const data = JSON.parse(JSON.stringify(drawing.toJSON()));
    const other = draw(fakeCanvas(), { data });
    expect(other.shapes).toEqual(drawing.shapes);
  });

  it("change nothing when they are the same as before", () => {
    const drawing = open();
    const [, changes] = counted(drawing, () =>
      drawing.update([{ id: "l1", groups: ["body", "eyeL"] }]),
    );
    expect(changes).toBe(0);
  });

  it("are a copy that nobody can change", () => {
    const drawing = open();
    const groups = ["a", "b"];
    drawing.update([{ id: "tree", groups }]);
    groups.push("c");
    expect(drawing.getByIds(["tree"])[0]?.groups).toEqual(["a", "b"]);
    expect(Object.isFrozen(drawing.getByIds(["tree"])[0]?.groups)).toBe(true);
  });

  it.each([
    ["an id twice", ["a", "a"]],
    ["a wrong character", ["a b"]],
    ["33 ids", Array.from({ length: 33 }, (_, i) => `g${i}`)],
  ])("throw a ValidationError for %s, and nothing is written", (_, groups) => {
    const drawing = open();
    const before = drawing.shapes;
    expect(() =>
      drawing.update([
        { id: "m", hidden: true },
        { id: "tree", groups },
      ]),
    ).toThrow(validationError());
    expect(drawing.shapes).toBe(before);
  });

  it("throw a ValidationError for one id that reads like the groups the shape has", () => {
    const drawing = open();
    expect(() => drawing.update([{ id: "l1", groups: ["body,eyeL"] }])).toThrow(validationError());
  });

  it("throw a TypeError for anything but an array of strings", () => {
    const drawing = open();
    for (const groups of ["body", [1], {}, null]) {
      expect(() => drawing.update([{ id: "tree", groups } as never])).toThrow(TypeError);
    }
  });
});

describe("transformBy", () => {
  it("moves and resizes a shape from where it is, and is kept nowhere", () => {
    const drawing = open();
    drawing.update([{ id: "tree", transform: [1, 0, 0, 1, 90, 0] }]);
    const changed: unknown[] = [];
    drawing.onChange((change) => changed.push(change.shapes));
    expect(drawing.update([{ id: "tree", transformBy: RIGHT_40 }])).toEqual(["tree"]);
    expect(xOf(drawing).tree).toBe(130);
    drawing.update([{ id: "tree", transformBy: { a: 2, d: 2 } }]);
    expect(drawing.getByIds(["tree"])[0]?.transform).toEqual([2, 0, 0, 2, 260, 0]);
    expect(changed).toHaveLength(2);
    expect(JSON.stringify([changed, drawing.toJSON(), drawing.shapes])).not.toContain(
      "transformBy",
    );
    drawing.undo();
    drawing.undo();
    expect(xOf(drawing).tree).toBe(90);
  });

  it("moves every shape of a group, the hidden and locked ones too, in one step", () => {
    const drawing = open();
    drawing.update([
      { id: "m", hidden: true, transform: [1, 0, 0, 1, 5, 0] },
      { id: "l1", locked: true },
    ]);
    const [ids, changes] = counted(drawing, () =>
      drawing.update([{ id: "body", transformBy: RIGHT_40 }]),
    );
    expect(ids).toEqual(["body"]);
    expect(changes).toBe(1);
    expect(xOf(drawing)).toEqual({ l1: 40, l2: 40, r1: 40, r2: 40, m: 45, tree: 0 });
    drawing.undo();
    expect(xOf(drawing)).toEqual({ l1: 0, l2: 0, r1: 0, r2: 0, m: 5, tree: 0 });
  });

  it.each(["tree", "body"])("with transform in one item is a TypeError: %s", (id) => {
    const drawing = open();
    const before = drawing.shapes;
    expect(() =>
      drawing.update([
        { id: "m", hidden: true },
        { id, transform: RIGHT_40, transformBy: RIGHT_40 },
      ]),
    ).toThrow(TypeError);
    expect(drawing.shapes).toBe(before);
  });

  it("works in the order of the items: a shape and its group, a group and one inside it", () => {
    const moved = (...ids: string[]) => {
      const drawing = open();
      drawing.update(ids.map((id) => ({ id, transformBy: RIGHT_40 })));
      return xOf(drawing);
    };
    const twice = { l1: 80, l2: 40, r1: 40, r2: 40, m: 40, tree: 0 };
    expect(moved("body", "l1")).toEqual(twice);
    expect(moved("l1", "body")).toEqual(twice);
    expect(moved("body", "eyeL")).toEqual({ ...twice, l2: 80 });
    expect(moved("tree", "tree").tree).toBe(80);
  });

  it("moves from the place an earlier item put the shape in, and the other way round", () => {
    const drawing = open();
    const to500 = { id: "l1", transform: [1, 0, 0, 1, 500, 0] } as const;
    drawing.update([to500, { id: "body", transformBy: RIGHT_40 }]);
    expect(xOf(drawing)).toMatchObject({ l1: 540, l2: 40 });
    drawing.update([{ id: "body", transformBy: RIGHT_40 }, to500]);
    expect(xOf(drawing)).toMatchObject({ l1: 500, l2: 80 });
  });

  it("goes with a new d, and with a shape that is not there yet", () => {
    const drawing = open();
    drawing.update([{ id: "tree", transform: [1, 0, 0, 1, 90, 0] }]);
    drawing.update([
      { id: "tree", d: "M0 0L5 5", transformBy: RIGHT_40 },
      { id: "new", d: "M0 0L5 5", transformBy: RIGHT_40 },
    ]);
    expect(xOf(drawing)).toMatchObject({ tree: 130, new: 40 });
    expect(drawing.getByIds(["tree"])[0]?.d).toBe("M0 0L5 5");
  });

  it("writes nothing for the identity: no change and no step", () => {
    const drawing = open();
    drawing.update([{ id: "tree", transform: RIGHT_40 }]);
    const [, changes] = counted(drawing, () =>
      drawing.update(["body", "tree"].map((id) => ({ id, transformBy: [1, 0, 0, 1, 0, 0] }))),
    );
    expect(changes).toBe(0);
    drawing.undo();
    expect(xOf(drawing).tree).toBe(0);
  });

  it.each([
    ["five numbers", [1, 0, 0, 1, 0], TypeError],
    ["a string", "translate(4 0)", TypeError],
    ["null", null, TypeError],
    ["a number that is not finite", [1, 0, 0, 1, Number.NaN, 0], RangeError],
  ])("throws for %s, and writes nothing", (_, transformBy, error) => {
    const drawing = open();
    const before = drawing.shapes;
    for (const id of ["tree", "body"]) {
      expect(() =>
        drawing.update([{ id: "m", hidden: true }, { id, transformBy } as never]),
      ).toThrow(error);
    }
    expect(drawing.shapes).toBe(before);
  });
});

describe("the id of a group in drawing.update", () => {
  it("takes style, hidden and locked for every shape, in the order of the items", () => {
    const drawing = open();
    const ids = drawing.update([
      { id: "body", style: { strokeStyle: "red" }, locked: true },
      { id: "m", style: { strokeStyle: "blue" } },
    ]);
    expect(ids).toEqual(["body", "m"]);
    expect(drawing.shapes.map((s) => s.style.strokeStyle).join(" ")).toBe(
      "red red red red blue #123",
    );
    drawing.update([{ id: "eyeL", hidden: true }]);
    drawing.update([{ id: "body", hidden: false, locked: false }]);
    expect(drawing.shapes.some((s) => s.hidden || s.locked)).toBe(false);
  });

  it.each([
    ["d", "M0 0L1 1"],
    ["transform", RIGHT_40],
    ["z", { above: "tree" }],
    ["groups", []],
    ["text", { value: "a", size: 10, family: "serif" }],
    ["image", { src: "data:image/png;base64,AAAA", width: 1, height: 1 }],
  ])("is a TypeError that names transformBy with %s, and nothing is written", (name, value) => {
    const drawing = open();
    const before = drawing.shapes;
    const update = () =>
      drawing.update([{ id: "tree", hidden: true }, { id: "body", [name]: value } as ShapeUpdate]);
    expect(update).toThrow(TypeError);
    expect(update).toThrow(/shapes\[1\].*transformBy/);
    expect(drawing.shapes).toBe(before);
  });

  it("adds a new shape for an item without an id, and for a new id with a d", () => {
    const drawing = open();
    const [id] = drawing.update([{ d: "M0 0L1 1", groups: ["body"] }]);
    drawing.update([line("named", "body")]);
    expect(drawing.getByIds(["body"]).map((s) => s.id)).toEqual([
      ...["l1", "l2", "r1", "r2", "m"],
      id,
      "named",
    ]);
  });

  it("is a TypeError for an id that names no shape and no group", () => {
    const drawing = open();
    expect(() => drawing.update([{ id: "none", hidden: true }])).toThrow(TypeError);
    expect(() => drawing.update([{ id: "none", transformBy: RIGHT_40 }])).toThrow(
      /no shape or group has the id "none"/,
    );
  });
});

describe("the id of a group in the other methods", () => {
  it("skips an id that names nothing", () => {
    const drawing = open();
    const [results, changes] = counted(drawing, () => [
      drawing.select(["none"]),
      drawing.remove(["none"]),
      drawing.duplicate(["none"]),
      drawing.group(["none", "tree"]),
      drawing.ungroup(["none"]),
      drawing.getByIds(["none"]),
    ]);
    expect(results).toEqual([false, [], [], null, [], []]);
    expect(changes).toBe(0);
  });

  it("means the shape when a shape has the same id", () => {
    const drawing = open([line("eye"), line("a", "eye"), line("b", "eye")]);
    expect(drawing.getByIds(["eye"]).map((s) => s.id)).toEqual(["eye"]);
    drawing.update([{ id: "eye", transformBy: RIGHT_40 }]);
    expect(xOf(drawing)).toEqual({ eye: 40, a: 0, b: 0 });
    drawing.select(["eye"]);
    expect(drawing.selection.ids).toEqual(["eye"]);
    expect(drawing.duplicate(["eye"])).toHaveLength(1);
    expect(drawing.remove(["eye"])).toEqual(["eye"]);
  });

  describe("in two places", () => {
    const twoPlaces = () =>
      open([
        line("a", "body/eye"),
        line("b", "body/eye"),
        line("m", "body"),
        line("c", "eye"),
        line("d", "eye"),
      ]);

    it("means the shapes of both", () => {
      const drawing = twoPlaces();
      expect(drawing.getByIds(["eye"]).map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
      expect(drawing.select(["eye"])).toBe(true);
      expect(drawing.selection.ids).toEqual(["a", "b", "c", "d"]);
      drawing.update([{ id: "eye", transformBy: RIGHT_40 }]);
      expect(xOf(drawing)).toEqual({ a: 40, b: 40, m: 0, c: 40, d: 40 });
    });

    it("gives the copies an id each", () => {
      const drawing = twoPlaces();
      const [a, b, c, d] = groupsOf(drawing, drawing.duplicate(["eye"]));
      expect(a).toEqual(["body", expect.any(String)]);
      expect(b).toEqual(a);
      expect(c).toHaveLength(1);
      expect(d).toEqual(c);
      expect(a?.[1]).not.toBe(c?.[0]);
    });

    it("is ungrouped, and removed, in both", () => {
      const drawing = twoPlaces();
      expect(drawing.ungroup(["eye"])).toEqual(["eye"]);
      expect(groupsIn(drawing)).toEqual({ a: "body", b: "body", m: "body", c: "", d: "" });
      drawing.undo();
      drawing.remove(["eye"]);
      expect(order(drawing)).toBe("m");
    });
  });

  it("counts each shape once for a group and a group inside it", () => {
    const drawing = open();
    expect(drawing.select(["eyeL", "body"])).toBe(true);
    expect(drawing.selection.ids).toHaveLength(5);
    expect(drawing.getByIds(["body", "eyeL"])).toHaveLength(5);
    expect(drawing.duplicate(["body", "eyeL", "l1"])).toHaveLength(5);
    drawing.undo();
    expect(drawing.ungroup(["body", "eyeL"])).toEqual(["body"]);
    expect(groupsIn(drawing)).toMatchObject({ l1: "eyeL", m: "" });
    drawing.undo();
    expect(drawing.remove(["body", "eyeL"])).toHaveLength(5);
  });

  it("has the shapes of the group in its place in getByIds, bottom to top", () => {
    const drawing = open();
    drawing.update([{ id: "l1", z: { above: "m" }, hidden: true }]);
    expect(
      drawing
        .getByIds(["tree", "body"])
        .map((s) => s.id)
        .join(" "),
    ).toBe("tree l2 r1 r2 m l1");
    expect(drawing.getByIds(["tree", "tree"])).toHaveLength(2);
  });

  it("selects the shapes that are not hidden or locked, and false for none", () => {
    const drawing = open();
    drawing.update([
      { id: "m", hidden: true },
      { id: "l1", locked: true },
    ]);
    expect(drawing.select(["body"])).toBe(true);
    expect(drawing.selection.ids).toEqual(["l2", "r1", "r2"]);
    drawing.update([{ id: "eyeR", locked: true }]);
    expect(drawing.select(["eyeR"])).toBe(false);
    expect(drawing.selection.ids).toEqual([]);
    expect(drawing.select(["l1"])).toBe(false);
  });

  it("has the hidden and locked shapes in every other method", () => {
    const drawing = open();
    drawing.update([
      { id: "m", hidden: true },
      { id: "l1", locked: true },
    ]);
    expect(drawing.getByIds(["body"])).toHaveLength(5);
    expect(drawing.duplicate(["body"])).toHaveLength(5);
    drawing.undo();
    expect(drawing.ungroup(["body"])).toEqual(["body"]);
    expect(groupsIn(drawing)).toMatchObject({ l1: "eyeL", m: "" });
    drawing.undo();
    drawing.group(["body", "tree"]);
    expect(groupsIn(drawing).m).toMatch(/\/body$/);
    drawing.undo();
    expect([...drawing.remove(["body"])].sort()).toEqual(["l1", "l2", "m", "r1", "r2"]);
  });

  describe("given as the ids of all its shapes that can be selected", () => {
    const withAHiddenMouth = () => {
      const drawing = open();
      drawing.update([{ id: "m", hidden: true }]);
      drawing.select(["body"]);
      return { drawing, ids: drawing.selection.ids };
    };

    it("brings the hidden shape along in remove, duplicate, group and ungroup", () => {
      const { drawing, ids } = withAHiddenMouth();
      expect(ids).not.toContain("m");
      expect(drawing.duplicate(ids)).toHaveLength(5);
      drawing.undo();
      expect(drawing.ungroup(ids)).toEqual(["body"]);
      expect(groupsIn(drawing).m).toBe("");
      drawing.undo();
      const id = drawing.group([...ids, "tree"]);
      expect(groupsIn(drawing).m).toBe(`${id}/body`);
      drawing.undo();
      expect(drawing.remove(ids)).toContain("m");
      drawing.undo();
      expect(drawing.remove(["l1"])).toEqual(["l1"]);
    });

    it("means those shapes only in update, select and getByIds", () => {
      const { drawing, ids } = withAHiddenMouth();
      drawing.update(ids.map((id) => ({ id, transformBy: RIGHT_40 })));
      expect(xOf(drawing)).toMatchObject({ l1: 40, m: 0 });
      expect(drawing.getByIds(ids)).toHaveLength(4);
      expect(drawing.select(ids)).toBe(true);
      expect(drawing.selection.ids).toEqual(ids);
    });
  });

  it("is not among the ids of the selection and of onChange", () => {
    const drawing = open();
    const changed: string[][] = [];
    drawing.onChange((change) => changed.push(Object.keys(change.shapes)));
    drawing.select(["eyeL"]);
    drawing.update([{ id: "eyeL", hidden: true }]);
    expect(changed.flat().sort()).toEqual(["l1", "l2"]);
    expect(drawing.duplicate(["eyeL"])).not.toContain("eyeL");
    expect(drawing.remove(["eyeL"])).toEqual(["l1", "l2"]);
  });
});

describe("drawing.group", () => {
  it("puts the shapes in a new group, right below the topmost, in the order they have", () => {
    const drawing = open(["a", "x", "b", "y", "c", "z"].map((id) => line(id)));
    drawing.select(["x"]);
    const [id, changes] = counted(drawing, () => drawing.group(["c", "a", "b"]));
    expect(id).toEqual(expect.any(String));
    expect(changes).toBe(1);
    expect(order(drawing)).toBe("x y a b c z");
    expect(groupsIn(drawing)).toEqual({ x: "", y: "", a: id, b: id, c: id, z: "" });
    expect(drawing.selection.ids).toEqual(["x"]);
    drawing.undo();
    expect(order(drawing)).toBe("a x b y c z");
    expect(new Set(Object.values(groupsIn(drawing)))).toEqual(new Set([""]));
  });

  it("puts shapes that share their z in order", () => {
    const drawing = open(["a", "b", "c", "d"].map((id) => line(id, "", { z: "V" })));
    drawing.group(["a", "c"]);
    expect(order(drawing)).toBe("b a c d");
  });

  it("keeps the groups given whole inside the new one", () => {
    const drawing = open();
    const id = drawing.group(["body", "tree"]);
    expect(groupsIn(drawing)).toEqual({
      l1: `${id}/body/eyeL`,
      l2: `${id}/body/eyeL`,
      r1: `${id}/body/eyeR`,
      r2: `${id}/body/eyeR`,
      m: `${id}/body`,
      tree: id,
    });
  });

  it("takes a part of a group out of it", () => {
    const drawing = open();
    const id = drawing.group(["l1", "tree"]);
    expect(groupsIn(drawing)).toMatchObject({ l1: id, tree: id, l2: "body/eyeL", m: "body" });
  });

  it("makes the group inside the one that has all the shapes", () => {
    const drawing = open();
    const id = drawing.group(["eyeL", "eyeR"]);
    expect(groupsIn(drawing)).toMatchObject({
      l1: `body/${id}/eyeL`,
      r1: `body/${id}/eyeR`,
      m: "body",
      tree: "",
    });
  });

  it("writes nothing for one whole group, and returns its id", () => {
    const drawing = open();
    for (const ids of [["body"], ["l1", "l2", "r1", "r2", "m"], ["body", "eyeL"]]) {
      expect(counted(drawing, () => drawing.group(ids))).toEqual(["body", 0]);
    }
    expect(drawing.group(["eyeL"])).toBe("eyeL");
  });

  it("writes nothing for fewer than two shapes, and returns null", () => {
    const drawing = open();
    for (const ids of [[], ["tree"], ["tree", "tree"], ["none"]]) {
      expect(counted(drawing, () => drawing.group(ids))).toEqual([null, 0]);
    }
  });

  it("is refused past 32 levels, and writes nothing", () => {
    const deep = Array.from({ length: 32 }, (_, i) => `g${i}`).join("/");
    const drawing = open([line("a", deep), line("b", deep), line("c")]);
    const before = drawing.shapes;
    expect(() => drawing.group(["a", "b", "c"])).toThrow(validationError());
    expect(drawing.shapes).toBe(before);
  });
});

describe("drawing.ungroup", () => {
  it("undoes the outermost group only, in one step", () => {
    const drawing = open();
    drawing.select(["tree"]);
    expect(counted(drawing, () => drawing.ungroup(["body"]))).toEqual([["body"], 1]);
    const loose = { l1: "eyeL", l2: "eyeL", r1: "eyeR", r2: "eyeR", m: "", tree: "" };
    expect(groupsIn(drawing)).toEqual(loose);
    expect(drawing.selection.ids).toEqual(["tree"]);
    expect(drawing.ungroup(["l1", "l2", "r1", "r2"])).toEqual(["eyeL", "eyeR"]);
    drawing.undo();
    expect(groupsIn(drawing)).toEqual(loose);
    drawing.undo();
    expect(groupsIn(drawing).l1).toBe("body/eyeL");
  });

  it("undoes a group inside another, and leaves the outer one", () => {
    const drawing = open();
    expect(drawing.ungroup(["eyeL"])).toEqual(["eyeL"]);
    expect(groupsIn(drawing)).toMatchObject({ l1: "body", r1: "body/eyeR", m: "body" });
  });

  it("undoes levels with the same shapes together", () => {
    const drawing = open();
    drawing.remove(["m", "eyeL"]);
    expect(drawing.ungroup(["r1", "r2"])).toEqual(["body", "eyeR"]);
    expect(groupsIn(drawing)).toEqual({ r1: "", r2: "", tree: "" });
  });

  it("leaves a group given in part, a group with one shape left, and a plain shape", () => {
    const drawing = open();
    drawing.remove(["r1"]);
    for (const ids of [["l1"], ["r2"], ["eyeR"], ["tree"], []]) {
      expect(counted(drawing, () => drawing.ungroup(ids))).toEqual([[], 0]);
    }
    expect(groupsIn(drawing).r2).toBe("body/eyeR");
  });
});

describe("drawing.duplicate of a group", () => {
  it("makes a new group of a whole one and of those inside it, and leaves the original", () => {
    const drawing = open();
    const originals = drawing.getByIds(["body"]);
    drawing.select(["tree"]);
    const [ids, changes] = counted(drawing, () => drawing.duplicate(["body"]));
    expect(changes).toBe(1);
    const [l1, l2, r1, r2, m] = groupsOf(drawing, ids);
    expect(m).toHaveLength(1);
    expect([l1?.[0], l2?.[0], r1?.[0], r2?.[0]]).toEqual(Array(4).fill(m?.[0]));
    expect(l1).toEqual(l2);
    expect(r1).toEqual(r2);
    const made = new Set([l1, r1, m].flat());
    expect(made.size).toBe(3);
    for (const id of ["body", "eyeL", "eyeR", ...ids]) expect(made).not.toContain(id);
    expect(drawing.getByIds(["body"])).toEqual(originals);
    expect(drawing.selection.ids).toEqual(["tree"]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(6);
  });

  it("keeps the copy of a part of a group in that group", () => {
    const drawing = open();
    const eye = groupsOf(drawing, drawing.duplicate(["eyeL"]));
    expect(eye[0]).toEqual(["body", expect.any(String)]);
    expect(eye[0]?.[1]).not.toBe("eyeL");
    expect(eye[1]).toEqual(eye[0]);
    drawing.undo();
    expect(groupsOf(drawing, drawing.duplicate(["l1"]))).toEqual([["body", "eyeL"]]);
  });
});

describe("a group that loses its shapes", () => {
  it("counts as the one shape left, whose groups stay as they are", () => {
    const drawing = open([line("a", "g"), line("b", "g"), line("c")]);
    const before = drawing.getByIds(["a"])[0];
    drawing.remove(["b"]);
    expect(drawing.getByIds(["a"])[0]).toEqual(before);
    expect(drawing.toSVG()).not.toContain("<g>");
    expect(drawing.ungroup(["g"])).toEqual([]);
    expect(drawing.getByIds(["g"]).map((s) => s.id)).toEqual(["a"]);
  });

  it("is gone with the last one, and is back with undo", () => {
    const drawing = open();
    drawing.remove(["body"]);
    expect(drawing.select(["body"])).toBe(false);
    drawing.undo();
    expect(drawing.select(["body"])).toBe(true);
    expect(drawing.toSVG().match(/<g>/g)).toHaveLength(3);
  });
});

describe("the methods of groups", () => {
  it("do nothing after destroy", () => {
    const drawing = open();
    const before = JSON.stringify(drawing.toJSON());
    drawing.destroy();
    expect([
      drawing.group(["body", "tree"]),
      drawing.ungroup(["body"]),
      drawing.duplicate(["body"]),
      drawing.remove(["body"]),
      drawing.select(["body"]),
      drawing.update([{ id: "body", transformBy: RIGHT_40 }]),
    ]).toEqual([null, [], [], [], false, []]);
    expect(JSON.stringify(drawing.toJSON())).toBe(before);
  });

  it.each([
    ["a string", "body"],
    ["an id that is not a string", [1]],
    ["nothing", undefined],
  ])("throw a TypeError for %s, and write nothing", (_, ids) => {
    const drawing = open();
    const before = drawing.shapes;
    expect(() => drawing.group(ids as never)).toThrow(TypeError);
    expect(() => drawing.ungroup(ids as never)).toThrow(TypeError);
    expect(drawing.shapes).toBe(before);
  });
});

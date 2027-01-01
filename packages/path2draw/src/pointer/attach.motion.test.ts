import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { isValidationError } from "../../testing/validation-error.ts";
import { draw } from "./attach.ts";

const BOX = "M0 0H40V30H0Z";
const SPIN = { type: "rotate", turns: 1, duration: 4, repeat: "loop" } as const;

afterEach(() => vi.unstubAllGlobals());

function withMotion() {
  const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
  drawing.update([{ id: "a", d: BOX, style: { fillStyle: "#f00" }, motion: SPIN }]);
  return drawing;
}
const motionIn = (drawing: ReturnType<typeof withMotion>, id = "a") =>
  drawing.getByIds([id])[0]?.motion;

describe("drawing.update with a motion", () => {
  it("gives it to the shape, frozen, and keeps it when other properties change", () => {
    const drawing = withMotion();
    expect(motionIn(drawing)).toEqual(SPIN);
    expect(Object.isFrozen(motionIn(drawing))).toBe(true);
    drawing.update([{ id: "a", transform: [2, 0, 0, 2, 5, 5] }]);
    expect(motionIn(drawing)).toEqual(SPIN);
    drawing.destroy();
  });

  it("replaces the whole motion, and null takes it away, each in one undo step", () => {
    const drawing = withMotion();
    const move = { type: "move", x: 5, y: 0, duration: 1 } as const;
    drawing.update([{ id: "a", motion: move }]);
    expect(motionIn(drawing)).toEqual(move);
    drawing.update([{ id: "a", motion: null }]);
    expect(drawing.shapes[0]).not.toHaveProperty("motion");
    drawing.undo();
    expect(motionIn(drawing)).toEqual(move);
    drawing.undo();
    expect(motionIn(drawing)).toEqual(SPIN);
    drawing.redo();
    expect(motionIn(drawing)).toEqual(move);
    drawing.destroy();
  });

  it("writes nothing when the motion is the same, or when there is none to take away", () => {
    const drawing = withMotion();
    const before = drawing.shapes;
    drawing.update([{ id: "a", motion: { ...SPIN } }]);
    expect(drawing.shapes).toBe(before);
    drawing.update([{ id: "a", motion: null }]);
    const without = drawing.shapes;
    drawing.update([{ id: "a", motion: null }]);
    expect(drawing.shapes).toBe(without);
    drawing.destroy();
  });

  it("a wrong motion is a ValidationError with its place, and writes nothing", () => {
    const drawing = withMotion();
    const before = drawing.shapes;
    let error: unknown;
    try {
      drawing.update([{ id: "a", motion: { ...SPIN, duration: 0 } }]);
    } catch (thrown) {
      error = thrown;
    }
    expect(isValidationError(error) && error.issues.map((i) => i.path)).toEqual([
      "shape.motion.duration",
    ]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("a morph with bad path data is a ValidationError with its place, and writes nothing", () => {
    const drawing = withMotion();
    const before = drawing.shapes;
    let error: unknown;
    try {
      drawing.update([{ id: "a", motion: { type: "morph", d: "M0 0L5", duration: 1 } }]);
    } catch (thrown) {
      error = thrown;
    }
    expect(isValidationError(error) && error.issues[0]).toMatchObject({
      path: "motion.d",
      code: "invalid_path",
    });
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it.each([["spin"], [false], [0], [[]]])("a motion of %j is a TypeError", (motion) => {
    const drawing = withMotion();
    expect(() => drawing.update([{ id: "a", motion: motion as never }])).toThrow(TypeError);
    drawing.destroy();
  });

  it("is copied with the shape, and saved and opened again", () => {
    const drawing = withMotion();
    const [copy] = drawing.duplicate(["a"]);
    expect(motionIn(drawing, copy)).toEqual(SPIN);
    const saved = JSON.parse(JSON.stringify(drawing.toJSON()));
    drawing.destroy();
    expect(saved.schema).toBe(2);
    const opened = draw(fakeCanvas(), { data: saved });
    expect(motionIn(opened)).toEqual(SPIN);
    expect(JSON.parse(JSON.stringify(opened.toJSON()))).toEqual(saved);
    opened.destroy();
  });

  it("is not in the SVG, which is the drawing at rest", () => {
    const drawing = withMotion();
    const moving = drawing.toSVG();
    drawing.update([{ id: "a", motion: null }]);
    expect(moving).toBe(drawing.toSVG());
    drawing.destroy();
  });
});

const FADE = { type: "fade", to: "in", duration: 1 } as const;
const MOVE = { type: "move", x: 5, y: 0, duration: 1 } as const;

function withGroups(groups: Readonly<Record<string, string>>) {
  const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
  drawing.update(
    Object.entries(groups).map(([id, path]) => ({
      id,
      d: BOX,
      style: { fillStyle: "#f00" },
      groups: path.split("/").filter(Boolean),
    })),
  );
  return drawing;
}
const groupMotionsIn = (drawing: ReturnType<typeof withGroups>) =>
  Object.fromEntries(drawing.shapes.map(({ id, groupMotions }) => [id, groupMotions]));

describe("drawing.update with the motion of a group", () => {
  it("gives it to every shape of the group, frozen, the hidden and locked ones too", () => {
    const drawing = withGroups({ a: "g", b: "g/h", c: "g", d: "" });
    drawing.update([
      { id: "b", hidden: true },
      { id: "c", locked: true },
    ]);
    drawing.update([{ id: "g", motion: SPIN }]);
    expect(groupMotionsIn(drawing)).toEqual({
      a: { g: SPIN },
      b: { g: SPIN },
      c: { g: SPIN },
      d: undefined,
    });
    const { groupMotions } = drawing.shapes[0] ?? {};
    expect(Object.isFrozen(groupMotions) && Object.isFrozen(groupMotions?.g)).toBe(true);
    expect(drawing.shapes.every((shape) => !shape.motion)).toBe(true);
    drawing.destroy();
  });

  it("gives it, changes it and takes it away, each in one undo step", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    const steps = [undefined, { g: SPIN }, { g: FADE }, undefined];
    drawing.update([{ id: "g", motion: SPIN }]);
    drawing.update([{ id: "g", motion: FADE }]);
    drawing.update([{ id: "g", motion: null }]);
    expect(drawing.shapes[0]).not.toHaveProperty("groupMotions");
    for (const groupMotions of steps.toReversed()) {
      expect(groupMotionsIn(drawing)).toEqual({ a: groupMotions, b: groupMotions });
      drawing.undo();
    }
    expect(drawing.shapes).toEqual([]);
    drawing.destroy();
  });

  it("leaves the motions of the shapes and of the other groups", () => {
    const drawing = withGroups({ a: "g/h", b: "g/h", c: "g" });
    drawing.update([
      { id: "a", motion: FADE },
      { id: "h", motion: MOVE },
      { id: "g", motion: SPIN },
    ]);
    drawing.update([{ id: "g", motion: null }]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { h: MOVE }, b: { h: MOVE }, c: undefined });
    expect(drawing.getByIds(["a"])[0]?.motion).toEqual(FADE);
    drawing.destroy();
  });

  it("goes with another property of the item, and stays when only others change", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    drawing.update([{ id: "g", motion: SPIN, style: { fillStyle: "#00f" } }]);
    drawing.update([{ id: "g", locked: true, motion: undefined as never }]);
    for (const shape of drawing.shapes) {
      expect(shape).toMatchObject({
        groupMotions: { g: SPIN },
        style: { fillStyle: "#00f" },
        locked: true,
      });
    }
    drawing.destroy();
  });

  it("writes nothing when it is the same, or when there is none to take away", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    const without = drawing.shapes;
    drawing.update([{ id: "g", motion: null }]);
    expect(drawing.shapes).toBe(without);
    drawing.update([{ id: "g", motion: SPIN }]);
    const before = drawing.shapes;
    const { type, ...rest } = SPIN;
    drawing.update([{ id: "g", motion: { ...rest, type } }]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("is a ValidationError when it is wrong and a TypeError when it is no object, and writes nothing", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    const before = drawing.shapes;
    expect(() => drawing.update([{ id: "g", motion: { ...SPIN, duration: 0 } }])).toThrow(
      /groupMotions\.g\.duration/,
    );
    for (const motion of ["spin", false, 0, []]) {
      expect(() => drawing.update([{ id: "g", motion: motion as never }])).toThrow(TypeError);
    }
    expect(() => drawing.update([{ id: "g", groupMotions: { g: SPIN } }])).toThrow(/is a group/);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("can have the name of something every object has", () => {
    const drawing = withGroups({ a: "toString", b: "toString" });
    drawing.duplicate(["toString"]);
    expect(drawing.shapes.every((shape) => !shape.groupMotions)).toBe(true);
    drawing.update([{ id: "toString", motion: SPIN }]);
    expect(Object.keys(drawing.shapes[0]?.groupMotions ?? {})).toEqual(["toString"]);
    drawing.destroy();
  });
});

describe("groupMotions of a shape in drawing.update", () => {
  it("takes the shapes of another drawing as they are, and saves and opens them", () => {
    const drawing = withGroups({ a: "g/h", b: "g/h" });
    drawing.update([
      { id: "g", motion: SPIN },
      { id: "h", motion: FADE },
    ]);
    const other = draw(fakeCanvas());
    other.update(drawing.shapes);
    expect(other.shapes).toEqual(drawing.shapes);
    const data = JSON.parse(JSON.stringify(drawing.toJSON()));
    expect(data.schema).toBe(2);
    expect(draw(fakeCanvas(), { data }).shapes).toEqual(drawing.shapes);
    drawing.destroy();
  });

  it("loses the motion of a group the shape leaves", () => {
    const drawing = withGroups({ a: "g/h", b: "g/h" });
    drawing.update([
      { id: "g", motion: SPIN },
      { id: "h", motion: FADE },
    ]);
    drawing.update([{ id: "a", groups: ["h"] }]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { h: FADE }, b: { g: SPIN, h: FADE } });
    const [, b] = drawing.shapes;
    drawing.update([{ ...(b as NonNullable<typeof b>), groups: [] }]);
    expect(drawing.getByIds(["b"])[0]).not.toHaveProperty("groupMotions");
    drawing.destroy();
  });

  it("is a ValidationError for a group the shape is not in, and when it is empty", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    expect(() => drawing.update([{ id: "a", groupMotions: { x: SPIN } }])).toThrow(/groupMotions/);
    expect(() => drawing.update([{ id: "a", groupMotions: {} }])).toThrow(/groupMotions/);
    expect(() => drawing.update([{ id: "a", groupMotions: null as never }])).toThrow(TypeError);
    drawing.destroy();
  });
});

describe("the motion of a group when the groups change", () => {
  it("goes away with the group, not with the groups and shapes in it, and comes back with undo", () => {
    const drawing = withGroups({ a: "g/h", b: "g/h", c: "g" });
    drawing.update([
      { id: "a", motion: MOVE },
      { id: "g", motion: SPIN },
      { id: "h", motion: FADE },
    ]);
    const before = groupMotionsIn(drawing);
    drawing.ungroup(["g"]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { h: FADE }, b: { h: FADE }, c: undefined });
    expect(drawing.getByIds(["a"])[0]?.motion).toEqual(MOVE);
    drawing.undo();
    expect(groupMotionsIn(drawing)).toEqual(before);
    drawing.destroy();
  });

  it("stays in a group that is put whole in another", () => {
    const drawing = withGroups({ a: "g", b: "g", c: "" });
    drawing.update([{ id: "g", motion: SPIN }]);
    const around = drawing.group(["g", "c"]) as string;
    expect(drawing.getByIds(["a"])[0]?.groups).toEqual([around, "g"]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { g: SPIN }, b: { g: SPIN }, c: undefined });
    drawing.destroy();
  });

  it("stays in the group around a new one", () => {
    const drawing = withGroups({ a: "g", b: "g", c: "g" });
    drawing.update([{ id: "g", motion: SPIN }]);
    const inside = drawing.group(["a", "b"]) as string;
    expect(drawing.getByIds(["a"])[0]?.groups).toEqual(["g", inside]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { g: SPIN }, b: { g: SPIN }, c: { g: SPIN } });
    drawing.destroy();
  });

  it("is lost only by the shapes that leave for another group", () => {
    const drawing = withGroups({ a: "g", b: "g", c: "g", d: "" });
    drawing.update([{ id: "g", motion: SPIN }]);
    drawing.group(["c", "d"]);
    expect(groupMotionsIn(drawing)).toEqual({
      a: { g: SPIN },
      b: { g: SPIN },
      c: undefined,
      d: undefined,
    });
    drawing.destroy();
  });

  it("goes on under the new id when two groups of one id come to the same place", () => {
    const drawing = withGroups({ a: "x/h", b: "x/h", p: "x", c: "y/h", d: "y/h", q: "y" });
    drawing.update([{ id: "h", motion: SPIN }]);
    drawing.ungroup(["x", "y"]);
    const [left, right] = [drawing.getByIds(["a", "b"]), drawing.getByIds(["c", "d"])];
    const [one = "", other = ""] = [left, right].map(([shape]) => shape?.groups?.[0]);
    expect(one).not.toBe(other);
    for (const shape of left) expect(shape.groupMotions).toEqual({ [one]: SPIN });
    for (const shape of right) expect(shape.groupMotions).toEqual({ [other]: SPIN });
    drawing.destroy();
  });

  it("is that of the copy too: of a new group for a whole one, of the same group for a part", () => {
    const drawing = withGroups({ a: "g/h", b: "g/h", c: "g" });
    drawing.update([
      { id: "g", motion: SPIN },
      { id: "h", motion: FADE },
    ]);
    const [copy] = drawing.getByIds(drawing.duplicate(["g"]));
    const [g = "", h = ""] = copy?.groups ?? [];
    expect([g, h]).not.toContain("g");
    expect(copy?.groupMotions).toEqual({ [g]: SPIN, [h]: FADE });

    const [part] = drawing.getByIds(drawing.duplicate(["c"]));
    expect(part).toMatchObject({ groups: ["g"], groupMotions: { g: SPIN } });
    drawing.destroy();
  });

  it("stays with the last shape of the group, where it can be changed and taken away", () => {
    const drawing = withGroups({ a: "g", b: "g" });
    drawing.update([{ id: "g", motion: SPIN }]);
    drawing.remove(["b"]);
    drawing.update([{ id: "g", motion: FADE }]);
    expect(groupMotionsIn(drawing)).toEqual({ a: { g: FADE } });
    drawing.update([{ id: "g", motion: null }]);
    expect(groupMotionsIn(drawing)).toEqual({ a: undefined });
    drawing.destroy();
  });
});

describe("drawing.update with a filter", () => {
  const FILTER = [
    { type: "mosaic", duration: 1 },
    { type: "glitch", duration: 1 },
  ] as const;
  const filterIn = (drawing: ReturnType<typeof withMotion>) => drawing.getByIds(["a"])[0]?.filter;
  const withFilter = () => {
    const drawing = withMotion();
    drawing.update([{ id: "a", filter: FILTER }]);
    return drawing;
  };

  it("gives it to the shape, frozen, next to its motion, and keeps it", () => {
    const drawing = withFilter();
    drawing.update([{ id: "a", style: { fillStyle: "#00f" } }]);
    expect(filterIn(drawing)).toEqual(FILTER);
    expect(motionIn(drawing)).toEqual(SPIN);
    expect(Object.isFrozen(filterIn(drawing)) && Object.isFrozen(filterIn(drawing)?.[0])).toBe(
      true,
    );
    drawing.destroy();
  });

  it.each([[null], [[]]])("takes all away with %j, in one undo step", (none) => {
    const drawing = withFilter();
    drawing.update([{ id: "a", filter: none }]);
    expect(drawing.shapes[0]).not.toHaveProperty("filter");
    drawing.undo();
    expect(filterIn(drawing)).toEqual(FILTER);
    drawing.destroy();
  });

  it("writes nothing when the filters are the same", () => {
    const drawing = withFilter();
    const before = drawing.shapes;
    drawing.update([{ id: "a", filter: FILTER.map((one) => ({ ...one })) }]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("refuses what is no array, and a wrong filter", () => {
    const drawing = withFilter();
    const before = drawing.shapes;
    const update = (filter: unknown) => () => drawing.update([{ id: "a", filter } as never]);
    expect(update({ type: "glitch" })).toThrow(TypeError);
    expect(update([{ type: "glitch", duration: 0 }])).toThrow("duration");
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("gives a group a filter next to its motion, which its copy and no shape outside it has", () => {
    const drawing = withFilter();
    drawing.update([{ id: "b", d: BOX }]);
    const group = drawing.group(["a", "b"]) as string;
    drawing.update([{ id: group, motion: SPIN, filter: FILTER }]);
    const of = (id: string) => drawing.getByIds([id])[0];
    expect(of("b")).toMatchObject({
      groupMotions: { [group]: SPIN },
      groupFilters: { [group]: FILTER },
    });
    expect(of("b")).not.toHaveProperty("filter");
    expect(Object.isFrozen(of("b")?.groupFilters?.[group]?.[0])).toBe(true);

    drawing.update([{ id: group, motion: null }]);
    expect(of("a")).not.toHaveProperty("groupMotions");
    expect(of("a")?.groupFilters).toEqual({ [group]: FILTER });

    drawing.update([{ id: "a", groups: [] }]);
    expect(of("a")).not.toHaveProperty("groupFilters");
    expect(of("a")?.filter).toEqual(FILTER);

    drawing.update([{ id: group, filter: null }]);
    expect(of("b")).not.toHaveProperty("groupFilters");
    drawing.destroy();
  });

  it("keeps the filter of a group inside one that is undone, and loses that of the undone one", () => {
    const drawing = withFilter();
    drawing.update([
      { id: "b", d: BOX },
      { id: "c", d: BOX },
    ]);
    const inner = drawing.group(["a", "b"]) as string;
    const outer = drawing.group(["a", "b", "c"]) as string;
    drawing.update([
      { id: inner, filter: FILTER },
      { id: outer, filter: [FILTER[1]] },
    ]);
    drawing.ungroup(["a", "b", "c"]);
    expect(drawing.getByIds(["a"])[0]?.groupFilters).toEqual({ [inner]: FILTER });
    expect(drawing.getByIds(["c"])[0]).not.toHaveProperty("groupFilters");
    drawing.destroy();
  });
});

import { describe, expect, it } from "vitest";
import type { Drawing, ShapeData } from "../index.ts";
// colocation-ignore: frozen shapes are read through the internals of the drawing, which a fake has to have
import { internals } from "../pointer/internals.ts";
import {
  filterTargetOf,
  groupActionOf,
  motionTargetOf,
  selectionWithHiddenAndLocked,
  selectOuterGroup,
} from "./groups.ts";

const shape = (id: string, groups: string[], flags: Partial<ShapeData> = {}) =>
  ({ id, groups, ...flags }) as ShapeData;

function fakeDrawing(shapes: ShapeData[], selected: string[], frozen: string[] = []) {
  let ids = selected;
  const drawing = {
    shapes,
    get selection() {
      return { ids };
    },
    select(next: string[]) {
      ids = next.filter((id) => !frozen.includes(id));
      return true;
    },
  } as unknown as Drawing;
  internals.set(drawing, { frozenShapes: () => new Set(frozen) } as never);
  return drawing;
}

const eyesInFace = () => [
  shape("head", ["face"]),
  shape("left", ["face", "eyes"]),
  shape("right", ["face", "eyes"]),
];

describe("what can be done to the selection", () => {
  it("groups two parts, ungroups one group, and does neither for one shape", () => {
    expect(groupActionOf(fakeDrawing(eyesInFace(), ["head", "left"]))).toBe("group");
    expect(groupActionOf(fakeDrawing(eyesInFace(), ["left", "right"]))).toBe("ungroup");
    expect(groupActionOf(fakeDrawing(eyesInFace(), ["left"]))).toBeUndefined();
  });
});

describe("whose motion the details show", () => {
  const spin = { type: "rotate", turns: 1, duration: 1 } as const;
  const blink = { type: "blink", duration: 1 } as const;
  const targetOf = (shapes: ShapeData[], ...selected: string[]) =>
    motionTargetOf(fakeDrawing(shapes, selected));

  it("is that of one shape, or of the group that is selected whole", () => {
    const face = eyesInFace();
    expect(targetOf(face, "left")).toEqual({ id: "left", motion: undefined });
    expect(targetOf(face, "left", "right")).toEqual({ id: "eyes", motion: undefined });
    expect(targetOf(face, "head", "left", "right")).toEqual({ id: "face", motion: undefined });
  });

  it("is of none while nothing, or more than one part, is selected", () => {
    expect(targetOf(eyesInFace())).toBeUndefined();
    expect(targetOf(eyesInFace(), "head", "left")).toBeUndefined();
  });

  it("is, for a filter, the group that has one", () => {
    const filter = [{ type: "glitch", duration: 1 }] as const;
    const own = { groupMotions: { in: spin }, groupFilters: { out: filter } };
    const drawing = fakeDrawing([shape("a", ["out", "in"], own)], ["a"]);
    expect(filterTargetOf(drawing)).toEqual({ id: "out", filters: filter });
    expect(motionTargetOf(drawing)).toEqual({ id: "in", motion: spin });
    expect(filterTargetOf(fakeDrawing(eyesInFace(), ["left"]))).toEqual({
      id: "left",
      filters: [],
    });
  });

  it("is that of a group when its other shapes are hidden or locked", () => {
    const shapes = [
      shape("a", ["g"], { motion: blink }),
      shape("b", ["g"], { hidden: true, groupMotions: { g: spin } }),
      shape("c", ["g"], { locked: true }),
    ];
    expect(targetOf(shapes, "a")).toEqual({ id: "g", motion: spin });
    expect(targetOf(shapes.with(1, shape("b", ["g"], { hidden: true })), "a")).toEqual({
      id: "a",
      motion: blink,
    });
  });

  it("is that of the outermost group that moves, of groups with the same shapes", () => {
    const inBoth = (groupMotions?: ShapeData["groupMotions"]) =>
      ["a", "b"].map((id) => shape(id, ["out", "in"], groupMotions && { groupMotions }));
    expect(targetOf(inBoth(), "a", "b")?.id).toBe("out");
    expect(targetOf(inBoth({ in: spin }), "a", "b")).toEqual({ id: "in", motion: spin });
    expect(targetOf(inBoth({ in: spin, out: blink }), "a", "b")).toEqual({
      id: "out",
      motion: blink,
    });
  });
});

describe("the group around the selection", () => {
  it("is selected one level at a time, then there is none", () => {
    const drawing = fakeDrawing(eyesInFace(), ["left"]);
    expect(selectOuterGroup(drawing)).toBe(true);
    expect(drawing.selection.ids).toEqual(["left", "right"]);
    expect(selectOuterGroup(drawing)).toBe(true);
    expect(drawing.selection.ids).toEqual(["head", "left", "right"]);
    expect(selectOuterGroup(drawing)).toBe(false);
  });

  it("is not selected in part when someone else holds a shape of it", () => {
    const three = ["a", "b", "c"].map((id) => shape(id, ["g"]));
    const drawing = fakeDrawing(three, ["a"], ["b"]);
    expect(selectOuterGroup(drawing)).toBe(false);
    expect(drawing.selection.ids).toEqual(["a"]);
  });
});

describe("the hidden and locked shapes of the selected groups", () => {
  it("come along with a group that is selected whole", () => {
    const shapes = [shape("a", ["g"]), shape("b", ["g"], { hidden: true })];
    const ids = selectionWithHiddenAndLocked(fakeDrawing(shapes, ["a"])).map(({ id }) => id);
    expect(ids).toEqual(["a", "b"]);
  });
});

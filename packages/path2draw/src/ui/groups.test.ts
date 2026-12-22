import { describe, expect, it } from "vitest";
import type { Drawing, ShapeData } from "../index.ts";
// colocation-ignore: frozen shapes are read through the internals of the drawing, which a fake has to have
import { internals } from "../pointer/internals.ts";
import { groupActionOf, selectionWithHiddenAndLocked, selectOuterGroup } from "./groups.ts";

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

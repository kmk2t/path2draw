import { describe, expect, it } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
// colocation-ignore: the shapes are copied in a real drawing of draw
import type { Drawing } from "./attach.ts";
import { draw } from "./attach.ts";
import { duplicateShapes } from "./duplicate.ts";

const D = "M0 0L10 10";
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function open(...ids: string[]): Drawing {
  const drawing = draw(fakeCanvas());
  drawing.update(ids.map((id) => ({ id, d: D, style: { strokeStyle: "#123" } })));
  return drawing;
}

const order = (drawing: Drawing) => drawing.shapes.map((shape) => shape.id);
const only = (drawing: Drawing, ids: readonly string[]) => {
  const [shape, ...more] = drawing.getByIds(ids);
  if (!shape || more.length > 0) throw new Error(`${ids.length} ids, not one shape`);
  return shape;
};

describe("duplicateShapes", () => {
  it("adds a copy with a new id, 16 units to the right and down", () => {
    const drawing = open("a");
    const ids = duplicateShapes(drawing, ["a"]);
    expect(ids).not.toContain("a");
    expect(only(drawing, ids)).toMatchObject({
      d: D,
      style: { strokeStyle: "#123" },
      transform: [1, 0, 0, 1, 16, 16],
    });
    expect(only(drawing, ["a"]).transform).toBeUndefined();
  });

  it("moves the copy by the offset in the drawing, whatever the transform of the shape", () => {
    const drawing = open("a");
    drawing.update([{ id: "a", transform: [0, 2, -2, 0, 5, 6] }]);
    const ids = duplicateShapes(drawing, ["a"], { offset: { x: -3, y: 40 } });
    expect(only(drawing, ids).transform).toEqual([0, 2, -2, 0, 2, 46]);
  });

  it("puts the copies together just above the top one, in the order of the shapes", () => {
    const drawing = open("a", "b", "c", "d");
    const ids = duplicateShapes(drawing, ["c", "a"]);
    expect(ids).toHaveLength(2);
    expect(order(drawing)).toEqual(["a", "b", "c", ...ids, "d"]);
    const ofC = drawing.getByIds(ids)[1];
    expect(ofC?.z).toBe(drawing.shapes[4]?.z);
  });

  it("keeps the order between shapes that share their z", () => {
    const drawing = open();
    drawing.update(["a", "b", "c"].map((id) => ({ id, d: D, z: "V" })));
    const ids = duplicateShapes(drawing, ["a", "b"]);
    expect(order(drawing)).toEqual(["a", "b", ...ids, "c"]);
  });

  it("is one step of undo and one change", () => {
    const drawing = open("a", "b");
    let changes = 0;
    drawing.onChange(() => changes++);
    const ids = duplicateShapes(drawing, ["a", "b"]);
    expect(changes).toBe(1);
    drawing.undo();
    expect(order(drawing)).toEqual(["a", "b"]);
    drawing.redo();
    expect(order(drawing)).toEqual(["a", "b", ...ids]);
  });

  it("copies a text and an image, and what is hidden or locked", () => {
    const drawing = open();
    const text = { value: "cat", size: 40, family: "sans-serif" } as const;
    const image = { src: PIXEL, width: 20, height: 10 };
    drawing.update([
      { id: "t", d: "M0 0H70V48H0Z", text, style: { fillStyle: "#111" }, hidden: true },
      { id: "p", d: "M0 0H20V10H0Z", image, locked: true },
    ]);
    const copies = drawing.getByIds(duplicateShapes(drawing, ["t", "p"]));
    expect(copies[0]).toMatchObject({ text, style: { fillStyle: "#111" }, hidden: true });
    expect(copies[1]).toMatchObject({ image, locked: true });
  });

  it("leaves the selection as it is", () => {
    const drawing = open("a");
    drawing.select(["a"]);
    duplicateShapes(drawing, ["a"]);
    expect(drawing.selection.ids).toEqual(["a"]);
  });

  it("skips an id that is not in the drawing, and takes one given twice once", () => {
    const drawing = open("a");
    expect(duplicateShapes(drawing, ["a", "nobody", "a"])).toHaveLength(1);
    const before = drawing.toJSON();
    expect(duplicateShapes(drawing, ["nobody"])).toEqual([]);
    expect(duplicateShapes(drawing, [])).toEqual([]);
    expect(drawing.toJSON()).toEqual(before);
  });

  it.each([
    ["no drawing", [null, ["a"]]],
    ["a string of ids", ["drawing", "a"]],
    ["an id that is not a string", ["drawing", [1]]],
    ["an offset that is a number", ["drawing", ["a"], { offset: 5 }]],
    ["an offset without y", ["drawing", ["a"], { offset: { x: 5 } }]],
  ])("throws a TypeError for %s, and writes nothing", (_, [first, ...rest]) => {
    const drawing = open("a");
    const args = [first && drawing, ...rest] as unknown as Parameters<typeof duplicateShapes>;
    expect(() => duplicateShapes(...args)).toThrow(TypeError);
    expect(order(drawing)).toEqual(["a"]);
  });

  it("throws a RangeError for an offset that is not finite", () => {
    const drawing = open("a");
    const offset = { x: Number.NaN, y: 0 };
    expect(() => duplicateShapes(drawing, ["a"], { offset })).toThrow(RangeError);
    expect(order(drawing)).toEqual(["a"]);
  });
});

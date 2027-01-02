import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import type { Drawing } from "./attach.ts";
import { draw } from "./attach.ts";

beforeEach(() => {
  vi.stubGlobal(
    "DOMPoint",
    class {
      readonly x: number;
      readonly y: number;
      constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const D = "M0 0L10 10";

function open(): Drawing {
  return draw(fakeCanvas());
}

function bottomToTop(drawing: Drawing): string[] {
  return [...drawing.shapes].sort((a, b) => (a.z < b.z ? -1 : 1)).map((shape) => shape.id);
}

describe("drawing.update with items that have no id", () => {
  it("adds one shape for one item, and returns its id", () => {
    const drawing = open();
    const ids = drawing.update([{ d: D, style: { strokeStyle: "#123" } }]);
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.shapes[0]).toMatchObject({ id: ids[0], d: D, style: { strokeStyle: "#123" } });
    drawing.destroy();
  });

  it("gives each new shape its own id, and puts the later ones on top", () => {
    const drawing = open();
    const ids = drawing.update([{ d: D }, { d: D }]);
    expect(new Set(ids).size).toBe(2);
    expect(bottomToTop(drawing)).toEqual(ids);
    drawing.destroy();
  });

  it("takes the other properties as an item with an id does", () => {
    const drawing = open();
    const [id] = drawing.update([
      { d: D, hidden: true, locked: true, transform: [1, 0, 0, 1, 5, 6] },
    ]);
    expect(drawing.getByIds([id as string])[0]).toMatchObject({
      hidden: true,
      locked: true,
      transform: [1, 0, 0, 1, 5, 6],
    });
    drawing.destroy();
  });

  it("takes a function for d", () => {
    const drawing = open();
    const [id] = drawing.update([{ d: (path) => path.rect(0, 0, 5, 5) }]);
    expect(drawing.getByIds([id as string])).toHaveLength(1);
    drawing.destroy();
  });

  it("mixes with items that have an id, as one undo step and one onChange", () => {
    const drawing = open();
    drawing.update([{ id: "a", d: D, style: { strokeStyle: "#111" } }]);
    const before = JSON.stringify(drawing.toJSON());
    const changes = vi.fn();
    drawing.onChange(changes);
    const ids = drawing.update([
      { id: "a", style: { strokeStyle: "#222" } },
      { d: "M1 1L2 2" },
      { id: "b", d: "M3 3L4 4" },
    ]);
    expect(ids[0]).toBe("a");
    expect(ids[1]).not.toBe("a");
    expect(ids[2]).toBe("b");
    expect(drawing.shapes).toHaveLength(3);
    expect(changes).toHaveBeenCalledTimes(1);
    drawing.undo();
    expect(JSON.stringify(drawing.toJSON())).toBe(before);
    expect(drawing.shapes).toHaveLength(1);
    drawing.destroy();
  });

  it("brings the same shapes back with redo after undo", () => {
    const drawing = open();
    const ids = drawing.update([{ d: D }, { d: D }]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(0);
    drawing.redo();
    expect(bottomToTop(drawing)).toEqual(ids);
    drawing.destroy();
  });

  it("returns the ids in the order of the items, for an id given and an id made", () => {
    const drawing = open();
    const ids = drawing.update([{ id: "x", d: D }, { d: D }, { id: "y", d: D }, { d: D }]);
    expect(ids).toHaveLength(4);
    expect(ids[0]).toBe("x");
    expect(ids[2]).toBe("y");
    expect(new Set(ids).size).toBe(4);
    drawing.destroy();
  });

  it("throws a TypeError and writes nothing for an item without an id and without d", () => {
    const drawing = open();
    drawing.update([{ id: "a", d: D }]);
    const before = JSON.stringify(drawing.toJSON());
    const changes = vi.fn();
    drawing.onChange(changes);
    expect(() => drawing.update([{ d: D }, { style: { strokeStyle: "#f00" } } as never])).toThrow(
      TypeError,
    );
    expect(JSON.stringify(drawing.toJSON())).toBe(before);
    expect(changes).not.toHaveBeenCalled();
    drawing.destroy();
  });

  it("still throws a TypeError for an id that is not a string", () => {
    const drawing = open();
    expect(() => drawing.update([{ id: 1, d: D } as never])).toThrow(TypeError);
    expect(drawing.shapes).toHaveLength(0);
    drawing.destroy();
  });

  it("returns the ids of the items also when nothing changes for the ones with an id", () => {
    const drawing = open();
    drawing.update([{ id: "a", d: D }]);
    expect(drawing.update([{ id: "a", d: D }])).toEqual(["a"]);
    expect(drawing.update([])).toEqual([]);
    const ids = drawing.update([{ id: "a", d: D }, { d: D }]);
    expect(ids[0]).toBe("a");
    expect(ids).toHaveLength(2);
    expect(drawing.shapes).toHaveLength(2);
    drawing.destroy();
  });

  it("can place a new shape with z above or below a shape", () => {
    const drawing = open();
    drawing.update([
      { id: "a", d: D },
      { id: "b", d: D },
    ]);
    const [id] = drawing.update([{ d: D, z: { below: "b" } }]);
    expect(bottomToTop(drawing)).toEqual(["a", id, "b"]);
    drawing.destroy();
  });

  it("returns an empty array for a destroyed drawing", () => {
    const drawing = open();
    drawing.destroy();
    expect(drawing.update([{ d: D }])).toEqual([]);
  });
});

it("takes a property of the style away with undefined, and keeps the others", () => {
  const drawing = draw(fakeCanvas());
  const style = { fillStyle: "red", strokeStyle: "blue" };
  drawing.update([{ id: "a", d: "M0 0L9 9", style }]);
  drawing.update([{ id: "a", style: { fillStyle: undefined, lineWidth: 3 } }]);
  expect(drawing.shapes[0]?.style).toStrictEqual({ strokeStyle: "blue", lineWidth: 3 });
});

import { describe, expect, it } from "vitest";
import { asSeen, morphPairsIn, unseenIds, withOtherForms } from "./morph-pairs.ts";
import type { PathShape, ShapeMotion } from "./types.ts";

const MORPH: ShapeMotion = { type: "morph", duration: 1 };
const shape = (id: string, z: string, more: Partial<PathShape> = {}): PathShape => ({
  type: "path",
  id,
  z,
  d: "M0 0H9V9Z",
  style: { fillStyle: "#f00" },
  groups: ["g"],
  groupMotions: { g: MORPH },
  ...more,
});
const shapesOf = (...all: PathShape[]) => Object.fromEntries(all.map((one) => [one.id, one]));
const PAIR = shapesOf(shape("top", "b"), shape("under", "a"));
const text = { value: "a", size: 9, family: "serif" } as const;

describe("the morph of a group", () => {
  it("is of its two shapes, the lower one first, and worked out once", () => {
    const [pair, ...more] = morphPairsIn(PAIR);
    expect([pair?.lower.id, pair?.upper.id, pair?.path]).toEqual(["under", "top", "g"]);
    expect(more).toEqual([]);
    expect(morphPairsIn(PAIR)).toBe(morphPairsIn(PAIR));
  });

  it.each([
    ["one shape", [shape("a", "a")]],
    ["three shapes", [shape("a", "a"), shape("b", "b"), shape("c", "c")]],
    ["a hidden shape", [shape("a", "a"), shape("b", "b", { hidden: true })]],
    ["a text", [shape("a", "a"), shape("b", "b", { text })]],
    [
      "another motion",
      ["a", "b"].map((id) =>
        shape(id, id, { groupMotions: { g: { type: "blink", duration: 1 } } }),
      ),
    ],
  ])("is none with %s: all of it is drawn", (_, all) => {
    const scene = { shapes: shapesOf(...all) };
    expect(asSeen(scene)).toBe(scene);
    expect(unseenIds(scene.shapes, []).size).toBe(0);
  });

  it("is once for two groups with the same shapes", () => {
    const both = { groups: ["o", "g"], groupMotions: { o: MORPH, g: MORPH } };
    const pairs = morphPairsIn(shapesOf(shape("a", "a", both), shape("b", "b", both)));
    expect(pairs.map(({ path }) => path)).toEqual(["o"]);
  });
});

describe("what is seen of a morph", () => {
  const seenWith = (...selected: string[]) => {
    const { shapes } = asSeen({ shapes: PAIR }, selected);
    return Object.fromEntries(
      Object.values(shapes).map(({ id, style }) => [id, style.globalAlpha ?? 1]),
    );
  };

  it("is the lower shape, and the one that is selected alone with the other one faint", () => {
    expect(seenWith()).toEqual({ under: 1 });
    expect(seenWith("under", "top")).toEqual({ under: 1 });
    expect(seenWith("top")).toEqual({ under: 0.25, top: 1 });
    expect(seenWith("under")).toEqual({ under: 1, top: 0.25 });
  });

  it("is the same object as long as the scene and the selection are", () => {
    const selected = ["top"];
    const [one, two] = [1, 2].map(() => asSeen({ shapes: PAIR }, selected).shapes);
    expect(one).toBe(two);
  });

  it("leaves the faint one and the one that is not there to no press", () => {
    expect([...unseenIds(PAIR, [])]).toEqual(["top"]);
    expect([...unseenIds(PAIR, ["top"])]).toEqual(["under"]);
  });

  it("goes as a whole when the one that is seen is erased", () => {
    expect([...withOtherForms(PAIR, ["under"])]).toEqual(["under", "top"]);
    expect([...withOtherForms(PAIR, ["top"])]).toEqual(["top"]);
  });
});

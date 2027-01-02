import { describe, expect, it } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { touchable } from "./hit.ts";

const line = (id: string, z: string, more: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id,
    z,
    d: "M0 0L10 10",
    style: { strokeStyle: "#000", lineWidth: 2 },
    ...more,
  }) as Shape;

describe("touchable", () => {
  it("refuses a hidden shape and a locked one", () => {
    expect(touchable(line("a", "a"))).toBe(true);
    expect(touchable(line("a", "a", { hidden: true }))).toBe(false);
    expect(touchable(line("a", "a", { locked: true }))).toBe(false);
  });
});

const isHit = (shape: Shape, x: number, y: number): boolean =>
  fakeStore().inModule.isHit(shape as never, x, y, 0);
const picked = (shapes: readonly Shape[], x: number, y: number, frozen: string[] = []) => {
  const { inModule } = fakeStore(shapes);
  inModule.freeze(frozen);
  return inModule.pick(x, y, 0, [])?.id;
};

describe("a press", () => {
  it("meets the topmost shape that is hit", () => {
    expect(picked([line("a", "a"), line("b", "b")], 5, 5)).toBe("b");
  });

  it("goes past hidden and locked shapes, and past those that someone else changes", () => {
    const over = [line("b", "b", { hidden: true }), line("c", "c", { locked: true })];
    expect(picked([line("a", "a"), ...over, line("d", "d")], 5, 5, ["d"])).toBe("a");
    expect(picked(over, 5, 5)).toBeUndefined();
  });
});

describe.each([
  ["a text", { text: { value: "Hello", size: 10, family: "sans-serif" } }],
  ["an image", { image: { src: "data:image/png;base64,AAAA", width: 40, height: 12 } }],
])("%s", (_name, more) => {
  const box = (transform?: Shape["transform"]): Shape =>
    ({
      type: "path",
      id: "t",
      z: "t",
      d: "M0 0H40V12H0Z",
      style: "text" in more ? { fillStyle: "#123" } : {},
      ...more,
      ...(transform && { transform }),
    }) as Shape;

  it("is hit anywhere in the box of its d, and not outside", () => {
    for (const [x, y] of [
      [20, 6],
      [39, 11],
    ] as const) {
      expect(isHit(box(), x, y)).toBe(true);
    }
    expect(isHit(box(), 50, 6)).toBe(false);
    expect(isHit(box(), 20, -5)).toBe(false);
  });

  it("is hit where its transform puts the box", () => {
    const moved = box([2, 0, 0, 2, 100, 100]);
    expect(isHit(moved, 20, 6)).toBe(false);
    expect(isHit(moved, 140, 110)).toBe(true);
    expect(picked([moved], 140, 110)).toBe("t");
  });
});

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

  it.each([["spin"], [false], [0], [[]]])("a motion of %j is a TypeError", (motion) => {
    const drawing = withMotion();
    expect(() => drawing.update([{ id: "a", motion: motion as never }])).toThrow(TypeError);
    drawing.destroy();
  });

  it("is not for a group: a TypeError", () => {
    const drawing = withMotion();
    drawing.update([{ id: "b", d: BOX, style: { fillStyle: "#00f" } }]);
    const group = drawing.group(["a", "b"]) as string;
    expect(() => drawing.update([{ id: group, motion: SPIN }])).toThrow(/motion: .* is a group/);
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

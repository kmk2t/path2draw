import { describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { isValidationError } from "../../testing/validation-error.ts";
import { draw } from "./attach.ts";

const BOX = "M0 0H40V12H0Z";
const HELLO = { value: "Hello", size: 10, family: "sans-serif" } as const;

function withText() {
  const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
  drawing.update([{ id: "t", d: BOX, style: { fillStyle: "#123" }, text: HELLO }]);
  return drawing;
}

describe("drawing.update with text", () => {
  it("adds a text shape: its ShapeData has the text, frozen, and the box as d", () => {
    const drawing = withText();
    const [shape] = drawing.shapes;
    expect(shape).toEqual({
      id: "t",
      z: expect.any(String),
      d: BOX,
      style: { fillStyle: "#123" },
      text: HELLO,
    });
    expect(Object.isFrozen(shape?.text)).toBe(true);
    drawing.destroy();
  });

  it("keeps the text when other properties change", () => {
    const drawing = withText();
    drawing.update([{ id: "t", style: { fillStyle: "#f00" }, transform: [2, 0, 0, 2, 5, 5] }]);
    expect(drawing.getByIds(["t"])[0]?.text).toEqual(HELLO);
    drawing.destroy();
  });

  it("replaces the whole text, in one undo step that undo() takes back", () => {
    const drawing = withText();
    const next = { value: "Bye\nnow", size: 20, family: "monospace" } as const;
    drawing.update([{ id: "t", d: "M0 0H60V48H0Z", text: next }]);
    expect(drawing.getByIds(["t"])[0]).toMatchObject({ d: "M0 0H60V48H0Z", text: next });
    drawing.undo();
    expect(drawing.getByIds(["t"])[0]).toMatchObject({ d: BOX, text: HELLO });
    drawing.destroy();
  });

  it("writes nothing when the text is the same", () => {
    const drawing = withText();
    const before = drawing.shapes;
    drawing.update([{ id: "t", text: { ...HELLO } }]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("does not keep the object it was given", () => {
    const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
    const text = { value: "a", size: 10, family: "serif" as const };
    drawing.update([{ id: "t", d: BOX, style: { fillStyle: "#123" }, text }]);
    text.value = "changed";
    expect(drawing.getByIds(["t"])[0]?.text?.value).toBe("a");
    drawing.destroy();
  });

  it("a wrong text is a ValidationError with its place, and writes nothing", () => {
    const drawing = withText();
    const before = drawing.shapes;
    let error: unknown;
    try {
      drawing.update([{ id: "t", text: { ...HELLO, family: "cursive" as never } }]);
    } catch (thrown) {
      error = thrown;
    }
    expect(isValidationError(error) && error.issues.map((i) => i.path)).toEqual([
      "shape.text.family",
    ]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("a text that is not an object is a TypeError", () => {
    const drawing = withText();
    expect(() => drawing.update([{ id: "t", text: "Hello" as never }])).toThrow(TypeError);
    drawing.destroy();
  });

  it("is selected with its box as the bounds of the selection, after its transform", () => {
    vi.stubGlobal(
      "DOMRectReadOnly",
      class {
        constructor(...[x, y, width, height]: number[]) {
          Object.assign(this, { x, y, width, height });
        }
      },
    );
    const drawing = withText();
    drawing.update([{ id: "t", transform: [2, 0, 0, 2, 10, 20] }]);
    expect(drawing.select(["t"])).toBe(true);
    expect(drawing.selection.shapes[0]?.text).toEqual(HELLO);
    expect({ ...drawing.selection.bounds }).toEqual({ x: 10, y: 20, width: 80, height: 24 });
    drawing.destroy();
    vi.unstubAllGlobals();
  });

  it("toSVG writes it as a <text>", () => {
    const drawing = withText();
    expect(drawing.toSVG()).toContain('<tspan x="0" y="9.5">Hello</tspan>');
    drawing.destroy();
  });
});

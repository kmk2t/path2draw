import { describe, expect, it } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import sample from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { draw } from "./attach.ts";

describe("toJSON", () => {
  it("writes schema 2 for a new drawing", () => {
    const drawing = draw(fakeCanvas(), { width: 40, height: 30 });
    expect(drawing.toJSON()).toEqual({ schema: 2, width: 40, height: 30, shapes: {} });
    drawing.destroy();
  });

  it("writes schema 2 for a drawing loaded from schema 1, and that is read again", () => {
    const drawing = draw(fakeCanvas(), { data: sample });
    const saved = JSON.parse(JSON.stringify(drawing.toJSON()));
    drawing.destroy();
    expect(saved.schema).toBe(2);
    const again = draw(fakeCanvas(), { data: saved });
    expect(again.toJSON()).toEqual(saved);
    again.destroy();
  });

  it("writes a text shape, and opens it again unchanged", () => {
    const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
    drawing.update([
      {
        id: "t",
        d: "M0 0H40V12H0Z",
        style: { fillStyle: "#123" },
        text: { value: "Hi\nthere", size: 10, family: "serif" },
      },
    ]);
    const saved = JSON.parse(JSON.stringify(drawing.toJSON()));
    drawing.destroy();
    expect(saved.shapes.t).toEqual({
      type: "path",
      id: "t",
      z: expect.any(String),
      d: "M0 0H40V12H0Z",
      style: { fillStyle: "#123" },
      text: { value: "Hi\nthere", size: 10, family: "serif" },
    });
    const again = draw(fakeCanvas(), { data: saved });
    expect(again.toJSON()).toEqual(saved);
    again.destroy();
  });

  it("does not load schema 3", () => {
    expect(() => draw(fakeCanvas(), { data: { ...sample, schema: 3 } })).toThrow(
      /schema 3 is newer/,
    );
  });
});

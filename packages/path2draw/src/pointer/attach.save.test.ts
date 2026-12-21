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

  it("does not load schema 3", () => {
    expect(() => draw(fakeCanvas(), { data: { ...sample, schema: 3 } })).toThrow(
      /schema 3 is newer/,
    );
  });
});

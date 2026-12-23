import { describe, expect, it } from "vitest";
import { fakeStore } from "../../testing/fake-store.ts";
import { sample, toolOn } from "../../testing/tool.ts";
import { type TextToolOptions, textTool } from "./text.ts";

describe("textTool", () => {
  it("throws for options out of range, naming the option", () => {
    expect(() => textTool({ size: 0 })).toThrow(RangeError);
    expect(() => textTool({ size: Number.NaN })).toThrow("textTool: size");
    expect(() => textTool({ fillStyle: 3 as unknown as string })).toThrow("textTool: fillStyle");
    expect(() => textTool({ family: "cursive" as TextToolOptions["family"] })).toThrow(
      new TypeError("textTool: family must be one of sans-serif, serif, monospace"),
    );
    expect(() => textTool({ sizeByDrag: 1 as unknown as boolean })).toThrow(
      new TypeError("textTool: sizeByDrag must be a boolean"),
    );
    expect(() => textTool({ label: 1 as unknown as string })).toThrow(TypeError);
    expect(() => textTool({ label: 1 as unknown as string })).toThrow("textTool: label");
    expect(() =>
      textTool({ size: 12, family: "serif", fillStyle: "#f00", label: "Label" }),
    ).not.toThrow();
  });

  it("does nothing without a canvas to put the field on, as in a test without the DOM", () => {
    const store = fakeStore([], { width: 400, height: 400 });
    const { press, drafts } = toolOn(textTool(), store);
    expect(press(sample(100, 100))).toBeNull();
    expect(drafts).toEqual([]);
    expect(store.getScene().shapes).toEqual({});
  });
});

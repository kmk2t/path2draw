import { describe, expect, it } from "vitest";
import { sample } from "../../testing/tool.ts";
import { pressedText, tracedText } from "./traced-text.ts";

const USUAL = 20;
const traced = (
  from: [number, number],
  to: [number, number],
  { pointerType = "mouse", unitsPerCssPx = 1 } = {},
) =>
  tracedText(
    sample(...from, { pointerType }),
    sample(...to, { pointerType }),
    USUAL,
    unitsPerCssPx,
  );

describe("tracedText", () => {
  it("is a line as high as the drag, with its top left at the top left of the drag, in all four directions", () => {
    const line = { x: 100, top: 200, size: 50, width: 80 };
    expect(traced([100, 200], [180, 260])).toEqual(line);
    expect(traced([180, 260], [100, 200])).toEqual(line);
    expect(traced([180, 200], [100, 260])).toEqual(line);
    expect(traced([100, 260], [180, 200])).toEqual(line);
  });

  it("is no drag while a mouse moves less than 4px and a finger less than 8px, at any zoom", () => {
    expect(traced([0, 0], [2, 3])).toBeNull();
    expect(traced([0, 0], [0, 7], { pointerType: "touch" })).toBeNull();
    expect(traced([0, 0], [8, 0], { pointerType: "touch" })).not.toBeNull();
    expect(traced([0, 0], [0, 3], { unitsPerCssPx: 0.25 })).not.toBeNull();
    expect(traced([0, 0], [0, 15], { unitsPerCssPx: 4 })).toBeNull();
  });

  it("is a line of the usual size at the height of the press for a flat drag", () => {
    expect(traced([100, 200], [300, 211])).toEqual({ x: 100, top: 188, size: USUAL, width: 200 });
    expect(traced([300, 200], [100, 189])).toEqual({ x: 100, top: 188, size: USUAL, width: 200 });
    expect(traced([100, 200], [300, 212])?.size).toBe(10);
  });

  it("keeps a size over 0 in a drawing of tiny units", () => {
    expect(traced([0, 0], [0, 0.03], { unitsPerCssPx: 0.001 })?.size).toBe(0.025);
  });
});

describe("pressedText", () => {
  it("has the middle of its line where the canvas was pressed", () => {
    expect(pressedText({ x: 10, y: 100 }, 20)).toEqual({ x: 10, top: 88, size: 20 });
  });
});

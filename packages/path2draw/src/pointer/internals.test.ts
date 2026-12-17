import { describe, expect, it } from "vitest";
import type { Drawing } from "../publicInterface.ts";
import { freezeShapes, frozenShapes, internals, onFreeze } from "./internals.ts";

describe("freezeShapes, frozenShapes and onFreeze", () => {
  it("go through the internals of the drawing", () => {
    const drawing = {} as unknown as Drawing;
    const frozen = new Set(["a", "b"]);
    const got: (readonly string[])[] = [];
    const listeners: (() => void)[] = [];
    let stopped = 0;
    internals.set(drawing, {
      writeShapes: () => true,
      onWrite: () => () => {},
      freezeShapes: (ids) => got.push([...ids]),
      frozenShapes: () => frozen,
      onFreeze(listener) {
        listeners.push(listener);
        return () => {
          stopped++;
        };
      },
    });

    freezeShapes(drawing, ["a", "b"]);
    expect(got).toEqual([["a", "b"]]);
    expect(frozenShapes(drawing)).toBe(frozen);

    const listener = () => {};
    const stop = onFreeze(drawing, listener);
    expect(listeners).toEqual([listener]);
    stop();
    expect(stopped).toBe(1);
  });

  it.each([
    ["a drawing without internals", {} as unknown as Drawing],
    ["no drawing", undefined],
  ])("do nothing for %s", (_, drawing) => {
    if (drawing) expect(() => freezeShapes(drawing, ["a"])).not.toThrow();
    expect(frozenShapes(drawing).size).toBe(0);
    if (drawing) {
      const stop = onFreeze(drawing, () => {});
      expect(() => stop()).not.toThrow();
    }
  });
});

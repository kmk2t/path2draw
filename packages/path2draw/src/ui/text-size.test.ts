import { describe, expect, it } from "vitest";
import { nextSize, sizeInWords } from "./text-size.ts";

describe("nextSize", () => {
  it("goes through round sizes, and back through the same ones", () => {
    const up = [10];
    while (up.length < 14) up.push(nextSize(up.at(-1) as number, 1));
    expect(up).toEqual([10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 100]);
    const down = [100];
    while (down.length < 14) down.push(nextSize(down.at(-1) as number, -1));
    expect(down).toEqual([...up].reverse());
  });

  it("goes from a size between them to the next one that looks different", () => {
    expect(nextSize(50, 1)).toBe(56);
    expect(nextSize(50, -1)).toBe(40);
    expect(nextSize(63.4, 1)).toBe(80);
    expect(nextSize(1.25, 1)).toBe(1.4);
  });

  it("stays within 1 and 10000, and leaves a size beyond them to the way back", () => {
    expect(nextSize(1.1, -1)).toBe(1);
    expect(nextSize(1, -1)).toBe(1);
    expect(nextSize(0.4, -1)).toBe(0.4);
    expect(nextSize(0.4, 1)).toBe(1);
    expect(nextSize(8000, 1)).toBe(10_000);
    expect(nextSize(10_000, 1)).toBe(10_000);
    expect(nextSize(20_000, 1)).toBe(20_000);
    expect(nextSize(20_000, -1)).toBe(10_000);
  });
});

describe("sizeInWords", () => {
  it("is a whole number from 10, and has one decimal below", () => {
    expect([sizeInWords(63.42), sizeInWords(20), sizeInWords(1.25), sizeInWords(4)]).toEqual([
      "63",
      "20",
      "1.3",
      "4",
    ]);
  });
});

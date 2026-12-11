import { describe, expect, it } from "vitest";
import { newShapeId } from "./id.ts";

describe("newShapeId", () => {
  it("has a form that passes validation, and creating 100,000 produces no collisions", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100_000; i++) seen.add(newShapeId());
    expect(seen.size).toBe(100_000);
    const forbidden = ["__proto__", "constructor", "prototype"];
    const invalid = [...seen].filter(
      (id) => !/^[A-Za-z0-9_-]{1,64}$/.test(id) || forbidden.includes(id),
    );
    expect(invalid).toEqual([]);
  });
});

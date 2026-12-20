import { describe, expect, it } from "vitest";
import * as agent from "./agent.ts";

describe("path2draw/agent", () => {
  it("exports registerDrawingTools, and no other value", () => {
    expect(Object.keys(agent)).toEqual(["registerDrawingTools"]);
    expect(agent.registerDrawingTools.name).toBe("registerDrawingTools");
  });
});

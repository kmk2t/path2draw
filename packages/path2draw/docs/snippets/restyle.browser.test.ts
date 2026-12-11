import { describe, expect, it } from "vitest";
import { around, frames, isDark, isWhite, page, red } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("restyle: the circle ends red with a thick dark outline (the width after two restyles, the fill back after the undo)", async () => {
    page();
    await import("./restyle.ts");
    await frames();
    const center = [400, 300] as const;
    const insideOutline = [400 + 100 + 8, 300] as const;
    const outsideOutline = [400 + 100 + 20, 300] as const;
    expect(around(...center).every(red)).toBe(true);
    expect(isDark(...insideOutline)).toBe(true);
    expect(isWhite(...outsideOutline)).toBe(true);
  });
});

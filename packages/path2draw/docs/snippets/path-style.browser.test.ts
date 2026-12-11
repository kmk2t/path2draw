import { describe, expect, it } from "vitest";
import { around, frames, isDark, isWhite, page, red } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("path-style: styles kept in typed variables are drawn", async () => {
    page();
    await import("./path-style.ts");
    await frames();
    const onDashedLine = [200, 100] as const;
    const inFilledTriangle = [200, 300] as const;
    const awayFromBoth = [500, 300] as const;
    expect(isDark(...onDashedLine)).toBe(true);
    expect(around(...inFilledTriangle).some(red)).toBe(true);
    expect(isWhite(...awayFromBoth)).toBe(true);
  });
});

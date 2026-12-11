import { describe, expect, it } from "vitest";
import { drag, fire, frames, isDark, isWhite, page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("save: the first visit starts blank and saves; the next visit starts from what was saved", async () => {
    page();
    await import("./save.ts");
    await frames();
    expect(isWhite(200, 150)).toBe(true);
    expect(localStorage.getItem("drawing")).toBeNull();

    fire("pointerdown", 100, 150);
    fire("pointermove", 200, 150);
    expect(localStorage.getItem("drawing")).toBeNull();
    fire("pointermove", 300, 150);
    fire("pointerup", 300, 150);
    await frames();
    const saved = localStorage.getItem("drawing") ?? "";
    expect(Object.keys(JSON.parse(saved).shapes)).toHaveLength(1);

    page();
    await import("./save.ts?second-visit");
    await frames();
    expect(isDark(200, 150)).toBe(true);
    expect(localStorage.getItem("drawing")).toBe(saved);

    await drag([
      [100, 300],
      [300, 300],
    ]);
    expect(isDark(200, 300)).toBe(true);
    const savedAgain = localStorage.getItem("drawing") ?? "";
    expect(Object.keys(JSON.parse(savedAgain).shapes)).toHaveLength(2);
    expect(JSON.parse(savedAgain).shapes).toMatchObject(JSON.parse(saved).shapes);
  });
});

import { describe, expect, it } from "vitest";
import {
  around,
  drag,
  isDark,
  isWhite,
  page,
  QUICK_START_PAGE,
  red,
} from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("color-and-width: a changed color and width apply to the next stroke, not to the old ones", async () => {
    page(
      `${QUICK_START_PAGE}<input type="color" id="color" value="#111111" /><input type="range" id="width" min="1" max="40" value="4" />`,
    );
    const color = document.querySelector("#color") as HTMLInputElement;
    const width = document.querySelector("#width") as HTMLInputElement;
    await import("./color-and-width.ts");
    const besideThinLineInsideWideLine = 12;
    await drag([
      [100, 100],
      [300, 100],
    ]);
    expect(isDark(200, 100)).toBe(true);
    expect(isWhite(200, 100 + besideThinLineInsideWideLine)).toBe(true);

    color.value = "#cc3333";
    color.dispatchEvent(new Event("input"));
    width.value = "40";
    width.dispatchEvent(new Event("input"));
    await drag([
      [100, 300],
      [300, 300],
    ]);
    expect(around(200, 300).every(red)).toBe(true);
    expect(around(200, 300 + besideThinLineInsideWideLine).every(red)).toBe(true);
    expect(isDark(200, 100)).toBe(true);
    expect(around(200, 100).some(red)).toBe(false);
  });
});

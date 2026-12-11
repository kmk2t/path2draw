import { describe, expect, it } from "vitest";
import {
  button,
  drag,
  frames,
  isDark,
  isWhite,
  page,
  QUICK_START_PAGE,
} from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("zoom: a line drawn zoomed in is where the pointer was, and fit shows it smaller in its place", async () => {
    page(`${QUICK_START_PAGE}<button id="zoom-in">+</button><button id="fit">Fit</button>`);
    await import("./zoom.ts");
    button("zoom-in").click();
    button("zoom-in").click(); // 1.5625, around the middle: the view starts at (144, 108)
    await drag([
      [100, 100],
      [300, 100],
    ]);
    expect(isDark(200, 100)).toBe(true);
    button("fit").click();
    await frames();
    expect(isWhite(200, 100)).toBe(true);
    expect(isDark(144 + 200 / 1.5625, 108 + 100 / 1.5625)).toBe(true);
  });
});

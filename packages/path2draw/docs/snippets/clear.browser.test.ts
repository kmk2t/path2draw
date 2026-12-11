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

describe("recipes", () => {
  it("clear: the button and the hint follow whether the drawing is empty", async () => {
    page(`${QUICK_START_PAGE}<p id="hint">Draw here</p>`);
    const hint = document.querySelector("#hint") as HTMLElement;
    await import("./clear.ts");
    await frames();
    expect([button("clear").disabled, hint.hidden]).toEqual([true, false]);

    await drag([
      [100, 150],
      [300, 150],
    ]);
    expect(isDark(200, 150)).toBe(true);
    expect([button("clear").disabled, hint.hidden]).toEqual([false, true]);

    button("clear").click();
    await frames();
    expect(isWhite(200, 150)).toBe(true);
    expect([button("clear").disabled, hint.hidden]).toEqual([true, false]);
  });
});

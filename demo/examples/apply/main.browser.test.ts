import { describe, expect, it } from "vitest";
import {
  $,
  button,
  drag,
  frames,
  isDark,
  isWhite,
  openPage,
  uncaptured,
} from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page with two copies in step", () => {
  it("shows a line drawn on either canvas on both, and each Undo takes back only its own line", async () => {
    openPage(html);
    const yours = $<HTMLCanvasElement>("#board");
    const copy = uncaptured($<HTMLCanvasElement>("#copy"));
    await import("./main.ts");
    await frames();
    const both = (y: number) => [isDark(yours, 400, y), isDark(copy, 400, y)];

    await drag(yours, [
      [100, 150],
      [700, 150],
    ]);
    expect(both(150)).toEqual([true, true]);
    expect($("#status").textContent).toBe("Sent to the other copy: 1 shape to write.");

    await drag(copy, [
      [100, 400],
      [700, 400],
    ]);
    expect(both(400)).toEqual([true, true]);
    expect($("#status").textContent).toBe("Sent to yours: 1 shape to write.");

    button("undo").click();
    await frames();
    expect($("#status").textContent).toBe("Sent to the other copy: 1 shape to remove.");
    expect([isWhite(yours, 400, 150), isWhite(copy, 400, 150)]).toEqual([true, true]);
    expect(both(400)).toEqual([true, true]);
    expect(button("undo").disabled).toBe(true);
    expect(button("copy-undo").disabled).toBe(false);

    button("tool-eraser").click();
    expect(button("tool-eraser").getAttribute("aria-pressed")).toBe("true");
    expect(button("tool-pen").getAttribute("aria-pressed")).toBe("false");
    await drag(yours, [
      [400, 380],
      [400, 420],
    ]);
    expect([isWhite(yours, 400, 400), isWhite(copy, 400, 400)]).toEqual([true, true]);
  });
});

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
import quickStartHtml from "./quick-start.html?raw";

const squash = (html: string) => html.replace(/\s+/g, " ").replace(/> </g, "><").trim();

describe("README examples", () => {
  it("quick-start: draw with the pen, undo, redo, erase, undo; clear is one undo step", async () => {
    page(quickStartHtml);
    await import("./quick-start.ts");
    await frames();
    expect(isWhite(200, 150)).toBe(true);
    expect(quickStartHtml).not.toContain("disabled");
    expect([button("undo").disabled, button("redo").disabled]).toEqual([true, true]);

    const stroke = [
      [100, 150],
      [200, 150],
      [300, 150],
    ] as const;
    await drag(stroke);
    expect(isDark(200, 150)).toBe(true);
    expect(button("undo").disabled).toBe(false);

    button("undo").click();
    await frames();
    expect(isWhite(200, 150)).toBe(true);
    expect(button("undo").disabled).toBe(true);
    expect(button("redo").disabled).toBe(false);

    button("redo").click();
    await frames();
    expect(isDark(200, 150)).toBe(true);

    button("eraser").click();
    await drag([
      [190, 140],
      [210, 160],
    ]);
    expect(isWhite(200, 150)).toBe(true);
    button("undo").click();
    await frames();
    expect(isDark(200, 150)).toBe(true);

    button("pen").click();
    await drag([
      [100, 300],
      [300, 300],
    ]);
    expect(isDark(200, 300)).toBe(true);

    expect(button("clear").disabled).toBe(false);
    button("clear").click();
    await frames();
    expect([isWhite(200, 150), isWhite(200, 300)]).toEqual([true, true]);
    expect(button("clear").disabled).toBe(true);
    button("undo").click();
    await frames();
    expect([isDark(200, 150), isDark(200, 300)]).toEqual([true, true]);
  });

  it("quick-start: the page is a whole document that loads main.ts as a module", () => {
    const parsed = new DOMParser().parseFromString(quickStartHtml, "text/html");
    expect(quickStartHtml.startsWith("<!doctype html>")).toBe(true);
    const script = parsed.querySelector("script");
    expect([script?.type, script?.getAttribute("src")]).toEqual(["module", "./main.ts"]);
    expect(parsed.querySelector("canvas#board")?.getAttribute("style")).toContain("aspect-ratio");
  });

  it("quick-start: the other examples run in this page, without its script", () => {
    const { body } = new DOMParser().parseFromString(quickStartHtml, "text/html");
    body.querySelector("script")?.remove();
    expect(squash(body.innerHTML)).toBe(squash(QUICK_START_PAGE));
  });
});

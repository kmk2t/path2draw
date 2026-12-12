import { describe, expect, it } from "vitest";
import { $, drag, frames, isDark, isWhite, key, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page history", () => {
  it("undoes and redoes with the keys, and leaves them to a text field", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await drag(canvas, [
      [100, 150],
      [300, 150],
    ]);
    expect(isDark(canvas, 200, 150)).toBe(true);

    expect(key({ key: "z", ctrlKey: true }).defaultPrevented).toBe(true);
    await frames();
    expect(isWhite(canvas, 200, 150)).toBe(true);

    key({ key: "Z", ctrlKey: true, shiftKey: true });
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);

    key({ key: "z", metaKey: true });
    await frames();
    expect(isWhite(canvas, 200, 150)).toBe(true);

    key({ key: "y", ctrlKey: true });
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);

    expect(key({ key: "z" }).defaultPrevented).toBe(false);
    expect(key({ key: "z", ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(key({ key: "z", ctrlKey: true }, $("#title")).defaultPrevented).toBe(false);
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);
  });
});

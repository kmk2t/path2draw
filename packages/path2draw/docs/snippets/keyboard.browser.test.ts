import { describe, expect, it } from "vitest";
import {
  drag,
  frames,
  isDark,
  isWhite,
  key,
  page,
  QUICK_START_PAGE,
} from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("keyboard: Ctrl/Cmd+Z undoes, Shift or Ctrl+Y redoes, and a text field keeps its own undo", async () => {
    page(`${QUICK_START_PAGE}<input id="name" />`);
    await import("./keyboard.ts");
    await drag([
      [100, 150],
      [300, 150],
    ]);
    expect(isDark(200, 150)).toBe(true);

    expect(key({ key: "z", ctrlKey: true }).defaultPrevented).toBe(true);
    await frames();
    expect(isWhite(200, 150)).toBe(true);

    key({ key: "Z", ctrlKey: true, shiftKey: true });
    await frames();
    expect(isDark(200, 150)).toBe(true);

    key({ key: "z", metaKey: true });
    await frames();
    expect(isWhite(200, 150)).toBe(true);

    key({ key: "y", ctrlKey: true });
    await frames();
    expect(isDark(200, 150)).toBe(true);

    const withoutCtrlOrCmd = key({ key: "z" });
    expect(withoutCtrlOrCmd.defaultPrevented).toBe(false);
    const inField = key({ key: "z", ctrlKey: true }, document.querySelector("#name") as Element);
    expect(inField.defaultPrevented).toBe(false);
    await frames();
    expect(isDark(200, 150)).toBe(true);
  });
});

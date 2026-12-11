import { describe, expect, it } from "vitest";
import {
  around,
  blue,
  fire,
  frames,
  isDark,
  isWhite,
  key,
  page,
  QUICK_START_PAGE,
} from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("delete-selected: Delete and Backspace remove the selected shape only, Escape clears the selection, and a text field keeps its keys", async () => {
    page(`${QUICK_START_PAGE}<input id="name" />`);
    await import("./delete-selected.ts");
    await frames();
    const onRectangle = [200, 250] as const;
    const onLine = [575, 275] as const;
    const press = async (x: number, y: number) => {
      fire("pointerdown", x, y);
      fire("pointerup", x, y);
      await frames();
    };
    const rectangleIsThere = () => around(...onRectangle).some(blue);
    const lineIsThere = () => isDark(...onLine);
    expect([rectangleIsThere(), lineIsThere()]).toEqual([true, true]);

    const withNothingSelected = key({ key: "Delete" });
    await frames();
    expect(withNothingSelected.defaultPrevented).toBe(false);
    expect([rectangleIsThere(), lineIsThere()]).toEqual([true, true]);

    await press(...onRectangle);
    expect(key({ key: "Delete" }).defaultPrevented).toBe(true);
    await frames();
    expect(isWhite(...onRectangle)).toBe(true);
    expect(lineIsThere()).toBe(true);

    await press(...onLine);
    key({ key: "Escape" });
    key({ key: "Delete" });
    await frames();
    const lineAfterEscapeThenDelete = lineIsThere();
    expect(lineAfterEscapeThenDelete).toBe(true);

    await press(...onLine);
    const inField = key({ key: "Backspace" }, document.querySelector("#name") as Element);
    await frames();
    expect(inField.defaultPrevented).toBe(false);
    expect(lineIsThere()).toBe(true);

    key({ key: "Backspace" });
    await frames();
    expect(isWhite(...onLine)).toBe(true);
  });
});

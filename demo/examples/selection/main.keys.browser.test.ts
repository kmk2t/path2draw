import { describe, expect, it } from "vitest";
import { $, around, button, frames, isWhite, key } from "../../testing/page.ts";
import { blue, CIRCLE, green, openSelectionPage, RECTANGLE } from "../../testing/selection-page.ts";
import html from "./index.html?raw";

describe("the page selection: deleting", () => {
  it("deletes the selected shape only with Delete or Backspace, and Escape clears the selection", async () => {
    const { canvas, press } = await openSelectionPage(html, () => import("./main.ts"));
    const { inside } = RECTANGLE;
    const rectangleIsThere = () => around(canvas, ...inside).some(blue);
    const circleIsThere = () => around(canvas, ...CIRCLE).some(green);
    expect([rectangleIsThere(), circleIsThere()]).toEqual([true, true]);

    const withNothingSelected = key({ key: "Delete" });
    await frames();
    expect(withNothingSelected.defaultPrevented).toBe(false);
    expect([rectangleIsThere(), circleIsThere()]).toEqual([true, true]);

    await press(...inside);
    expect(key({ key: "Delete" }).defaultPrevented).toBe(true);
    await frames();
    expect(isWhite(canvas, ...inside)).toBe(true);
    expect(circleIsThere()).toBe(true);
    expect(button("delete").disabled).toBe(true);

    await press(...CIRCLE);
    key({ key: "Escape" });
    key({ key: "Delete" });
    await frames();
    expect(circleIsThere()).toBe(true);

    await press(...CIRCLE);
    key({ key: "Backspace" });
    await frames();
    expect(isWhite(canvas, ...CIRCLE)).toBe(true);
  });

  it("leaves the keys to a field the user types in, and the Delete button deletes with Undo to give the shape back", async () => {
    const { canvas, press } = await openSelectionPage(html, () => import("./main.ts?second-visit"));
    expect(button("delete").disabled).toBe(true);
    await press(...CIRCLE);
    const inField = key({ key: "Backspace" }, $("#color"));
    await frames();
    expect(inField.defaultPrevented).toBe(false);
    expect(around(canvas, ...CIRCLE).some(green)).toBe(true);

    button("delete").click();
    await frames();
    expect(isWhite(canvas, ...CIRCLE)).toBe(true);
    expect(around(canvas, ...RECTANGLE.inside).some(blue)).toBe(true);
    button("undo").click();
    await frames();
    expect(around(canvas, ...CIRCLE).some(green)).toBe(true);
  });
});

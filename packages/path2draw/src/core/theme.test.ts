import { describe, expect, it } from "vitest";
import { themeOf } from "./theme.ts";

describe("themeOf", () => {
  it.each([
    [undefined, "light"],
    ["#fff", "light"],
    ["#fff3bf", "light"],
    ["white", "light"],
    ["#15171a", "dark"],
    ["rgb(0, 0, 0)", "dark"],
    ["Navy", "dark"],
    ["color(display-p3 0 0 0)", "light"],
  ])("of the background %s is %s", (background, theme) => {
    expect(themeOf(background)).toBe(theme);
  });
});

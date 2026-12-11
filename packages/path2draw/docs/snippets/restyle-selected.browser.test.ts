import { describe, expect, it } from "vitest";
import {
  around,
  blue,
  fire,
  frames,
  page,
  QUICK_START_PAGE,
  red,
} from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("restyle-selected: the color input recolors the pressed shape only, and the picker shows the color of the pressed shape", async () => {
    page(`${QUICK_START_PAGE}<input type="color" id="color" value="#3366cc" />`);
    const color = document.querySelector("#color") as HTMLInputElement;
    await import("./restyle-selected.ts");
    await frames();
    const inRectangle = [200, 175] as const;
    const inCircle = [550, 400] as const;
    const recolor = async (value: string) => {
      color.value = value;
      color.dispatchEvent(new Event("input"));
      await frames();
    };
    const press = async (x: number, y: number) => {
      fire("pointerdown", x, y);
      fire("pointerup", x, y);
      await frames();
    };
    expect(around(...inRectangle).some(blue)).toBe(true);

    await recolor("#cc3333");
    expect(around(...inRectangle).some(blue)).toBe(true);
    expect(around(...inCircle).some(red)).toBe(false);

    await press(...inRectangle);
    await recolor("#cc3333");
    expect(around(...inRectangle).every(red)).toBe(true);
    expect(around(...inCircle).some(red)).toBe(false);

    await press(...inCircle);
    expect(color.value).toBe("#33aa66");
    await recolor("#cc3333");
    expect(around(...inCircle).every(red)).toBe(true);
    expect(around(...inRectangle).every(red)).toBe(true);
  });
});

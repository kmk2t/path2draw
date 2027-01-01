import { describe, expect, it } from "vitest";
import { $, around, button, drag, frames, openPage } from "../../testing/page.ts";
import { absoluteD } from "../../testing/path-d.ts";
import html from "./index.html?raw";

const blue = ([r, , b]: readonly number[]) => (b as number) - (r as number) > 60;
const orange = ([r, g, b]: readonly number[]) =>
  (r as number) > 200 && (g as number) > 100 && (b as number) < 80;

describe("the page edit", () => {
  it("shows the handles of the selected triangle, a drag moves a corner, and a press on the line selects the line", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    const field = $<HTMLTextAreaElement>("#d");
    const handleRadius = (5 * 800) / canvas.clientWidth;
    const ringOf = (x: number, y: number) => around(canvas, x, y - handleRadius);
    const triangleCorner = [700, 150] as const;
    const movedTo = [740, 100] as const;
    const lineCorner = [300, 150] as const;
    expect(field.value).toBe("M550 150L700 150L625 280Z");
    expect(ringOf(...triangleCorner).some(blue)).toBe(true);
    expect(ringOf(...lineCorner).some(blue)).toBe(false);
    expect(around(canvas, 625, 200).every(orange)).toBe(true);

    await drag(canvas, [triangleCorner, movedTo]);
    expect(ringOf(...movedTo).some(blue)).toBe(true);
    expect(ringOf(...triangleCorner).some(blue)).toBe(false);
    expect(around(canvas, 710, 115).every(orange)).toBe(true);
    expect(absoluteD(field.value)).toBe("M550 150L740 100L625 280Z");

    await drag(canvas, [lineCorner, lineCorner]);
    expect(ringOf(...lineCorner).some(blue)).toBe(true);
    expect(ringOf(...movedTo).some(blue)).toBe(false);
    expect(field.value).toBe("M100 300L300 150L500 300");
  });

  it("the field shows the path data of the pressed shape, a good one reshapes it, a wrong one says why and changes nothing", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    await frames();
    const field = $<HTMLTextAreaElement>("#d");
    const status = $("#status");
    const inRect = [200, 460] as const;
    const apply = async (d: string) => {
      field.value = d;
      button("apply").click();
      await frames();
    };

    await drag(canvas, [inRect, inRect]);
    expect(field.value).toBe("M100 400L300 400L300 520L100 520Z");
    expect(around(canvas, 200, 545).some(blue)).toBe(false);

    await apply("M100 400L300 400L300 560L100 560Z");
    expect(status.textContent).toBe("");
    expect(field.value).toBe("M100 400L300 400L300 560L100 560Z");
    expect(around(canvas, 200, 545).some(blue)).toBe(true);

    await apply("M 0 0 L x");
    expect(status.textContent).not.toBe("");
    expect(around(canvas, 200, 545).some(blue)).toBe(true);

    await drag(canvas, [
      [600, 540],
      [600, 540],
    ]);
    expect(field.value).toBe("");
    button("apply").click();
    expect(status.textContent).toBe("");
  });
});
// 時間を測るための一時的な行

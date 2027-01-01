import { describe, expect, it } from "vitest";
import { $, openPage, pixel } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import { until } from "../../testing/wait.ts";
import html from "./index.html?raw";

const move = (id: string, value: string) => {
  const slider = $<HTMLInputElement>(`#${id}`);
  slider.value = value;
  slider.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("the page effects", () => {
  it("shows the effects, and the sliders change the canvas and the SVG beside it", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    const besideTheCard = () => pixel(canvas, 354 / 800, 150 / 600)[0] as number;
    const sky = () => {
      const [red = 0, , blue = 0] = pixel(canvas, 250 / 800, 335 / 600);
      return blue - red;
    };
    const svg = () => decodeURIComponent($<HTMLImageElement>("#svg").src);
    await until(() => besideTheCard() < 230 && sky() !== 0);
    expect(besideTheCard()).toBeLessThan(230);
    expect(svg()).toContain("<filter");
    expect(await axeViolations(document.body)).toEqual([]);

    move("shadow", "0");
    await until(() => besideTheCard() > 250);
    expect(besideTheCard()).toBeGreaterThan(250);
    expect(svg()).not.toContain("<feFlood");

    move("sepia", "0");
    await until(() => sky() > 60);
    expect(sky()).toBeGreaterThan(60);
    move("grayscale", "1");
    await until(() => Math.abs(sky()) < 5);
    expect(Math.abs(sky())).toBeLessThan(5);
  });
});
// 時間を測るための一時的な行

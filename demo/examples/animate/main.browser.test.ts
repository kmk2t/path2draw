import { describe, expect, it, vi } from "vitest";
import { $, button, drag, nextObjectUrl, openPage, pixel } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import { until } from "../../testing/wait.ts";
import html from "./index.html?raw";

describe("the page animate", () => {
  it("plays and stops the canvas and the SVG beside it, and saves the SVG that moves", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    const svg = () => decodeURIComponent($<HTMLImageElement>("#svg").src);
    await until(() => redAt(canvas, 80));
    expect(svg()).not.toContain("@keyframes");
    expect(button("play").textContent).toBe("Play");
    expect(await axeViolations(document.body)).toEqual([]);

    button("play").click();
    expect(button("play").textContent).toBe("Stop");
    expect(svg().match(/@keyframes/g)).toHaveLength(5);
    await until(() => !redAt(canvas, 80));
    await drag(canvas, [
      [100, 250],
      [220, 250],
    ]);
    expect(svg().match(/@keyframes/g)).toHaveLength(5);
    expect(await axeViolations(document.body)).toEqual([]);

    button("play").click();
    expect(button("play").textContent).toBe("Play");
    await until(() => redAt(canvas, 80));
    expect(svg()).not.toContain("@keyframes");

    await drag(canvas, [
      [100, 250],
      [150, 280],
      [220, 250],
    ]);
    const saved = nextObjectUrl();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    button("save").click();
    const file = await (await fetch(await saved)).text();
    expect(file.match(/@keyframes/g)).toHaveLength(6);
  });
});

function redAt(canvas: HTMLCanvasElement, x: number): boolean {
  const [red, green] = pixel(canvas, x / 800, 460 / 600);
  return red > 200 && green < 80;
}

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
    expect(svg()).not.toContain("<animate");
    expect(button("play").textContent).toBe("Play");
    expect(await axeViolations(document.body)).toEqual([]);

    button("play").click();
    expect(button("play").textContent).toBe("Stop");
    expect(moved(svg())).toHaveLength(6);
    await until(() => !redAt(canvas, 80));
    await drag(canvas, [
      [100, 250],
      [220, 250],
    ]);
    expect(moved(svg())).toHaveLength(6);
    expect(svg()).toContain('<filter id="p2d-glitch-title"');
    expect(svg()).toContain('<filter id="p2d-mosaic-heart"');
    expect(await axeViolations(document.body)).toEqual([]);

    button("play").click();
    expect(button("play").textContent).toBe("Play");
    await until(() => redAt(canvas, 80));
    expect(svg()).not.toContain("<animate");

    await drag(canvas, [
      [100, 250],
      [150, 280],
      [220, 250],
    ]);
    const saved = nextObjectUrl();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    button("save").click();
    const file = await (await fetch(await saved)).text();
    expect(moved(file)).toHaveLength(7);
    // Drawn from left to right, so the line in the mask starts at its left end
    const [, x] = /<mask id="p2d-line-[^>]*><g[^>]*><path d="M([\d.]+)/.exec(file) ?? [];
    expect(Number(x)).toBeCloseTo(100, 0);
  });
});

/** What moves the shapes, without what their filters do */
const moved = (svg: string) =>
  svg.replace(/<filter.*?<\/filter>/g, "").match(/<animate(?! attributeName="filter")/g);

function redAt(canvas: HTMLCanvasElement, x: number): boolean {
  const [red, green] = pixel(canvas, x / 800, 460 / 600);
  return red > 200 && green < 80;
}
// 時間を測るための一時的な行

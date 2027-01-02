import { expect, it, vi } from "vitest";
import { $, button, drag, openPage } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import { until } from "../../testing/wait.ts";
import html from "./index.html?raw";

const svg = (id: string) =>
  decodeURIComponent($<HTMLAnchorElement>(`#${id} a`).href).replace(/^[^,]*,/, "");
const pictureShapes = (id: string) => new Set(svg(id).match(/p2d-line-picture-\d+/g)).size;

it("makes four headings that move from the words and the drawing, and the HTML for them", async () => {
  const canvas = openPage(html) as HTMLCanvasElement;
  await import("./main.ts");

  for (const [id, width] of [
    ["wide-light", 800],
    ["wide-dark", 800],
    ["narrow-light", 340],
    ["narrow-dark", 340],
  ] as const) {
    expect(svg(id)).toContain(`width="${width}" height="60"`);
    expect(svg(id)).toContain(">Examples</tspan>");
    expect(svg(id)).toContain('font-weight="600"');
    expect(svg(id)).toContain("prefers-reduced-motion");
    expect(pictureShapes(id)).toBe(3);
    const image = $<HTMLImageElement>(`#${id} img`);
    await until(() => image.naturalWidth === width);
    expect($<HTMLAnchorElement>(`#${id} a`).download).toBe(`heading-${id}.svg`);
    expect($("#code").textContent).toContain(`media/heading-${id}.svg`);
  }
  expect(svg("wide-light")).not.toBe(svg("wide-dark"));
  expect(await axeViolations(document.body)).toEqual([]);

  const words = $<HTMLInputElement>("#words");
  words.value = "Q & <A>";
  words.dispatchEvent(new Event("input"));
  expect(svg("narrow-dark")).toContain(">Q &amp; &lt;A&gt;</tspan>");
  expect($("#code").textContent).toContain('alt="Q &#38; &#60;A&#62;"');
  expect($("#code").textContent).toContain('<h2 id="q--a">');

  await drag(canvas, [
    [100, 100],
    [300, 200],
  ]);
  await until(() => pictureShapes("wide-light") === 4);
  button("undo").click();
  await until(() => pictureShapes("wide-light") === 3);
  button("clear").click();
  await until(() => !svg("wide-light").includes("<animate"));

  const copied = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  button("copy").click();
  await until(() => $("#status").textContent === "Copied");
  expect(copied).toHaveBeenCalledWith($("#code").textContent);
});

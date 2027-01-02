import { expect, it, vi } from "vitest";
import { $, button, drag, openPage } from "../testing/page.ts";
import { axeViolations } from "../testing/ui.ts";
import { until } from "../testing/wait.ts";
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
    expect($<HTMLAnchorElement>(`#${id} a`).download).toBe(`heading-examples-${id}.svg`);
    expect($("#code").textContent).toContain(`media/heading-examples-${id}.svg`);
  }
  expect(svg("wide-light")).not.toBe(svg("wide-dark"));
  expect(await axeViolations(document.body)).toEqual([]);

  const words = $<HTMLInputElement>("#words");
  words.value = "Q & <A>";
  words.dispatchEvent(new Event("input"));
  expect(svg("narrow-dark")).toContain(">Q &amp; &lt;A&gt;</tspan>");
  expect($("#code").textContent).toContain('alt="Q &#38; &#60;A&#62;"');
  expect($("#code").textContent).toContain('<h2 id="q--a">');
  expect($("#code").textContent).toContain("media/heading-q-a-wide-light.svg");
  words.value = "使い方";
  words.dispatchEvent(new Event("input"));
  expect($("#code").textContent).toContain('<h2 id="使い方">');
  expect($("#code").textContent).toContain("media/heading-wide-light.svg");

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

it("plays the picture in four ways, and ends each of them", async () => {
  openPage(html);
  await import("./main.ts?ways" as "./main.ts");
  const seen = new Set<string>();
  for (const way of ["drive", "roll", "hop", "stay"]) {
    $<HTMLInputElement>(`[name="play"][value="${way}"]`).click();
    const made = svg("wide-light");
    seen.add(made);
    expect(made.includes('type="rotate"')).toBe(way === "roll");
  }
  expect(seen.size).toBe(4);
});

it("takes the color of the pen, and leaves the link to the page out when it is not wanted", async () => {
  const canvas = openPage(html) as HTMLCanvasElement;
  await import("./main.ts?pen" as "./main.ts");
  $<HTMLInputElement>('[name="color"][value="#2f9e44"]').click();
  await drag(canvas, [
    [100, 100],
    [300, 200],
  ]);
  await until(() => svg("wide-light").includes("#2f9e44"));

  const link = "https://kmk2t.github.io/path2draw/readme/";
  expect($("#code").textContent).toContain(link);
  button("credit").click();
  expect($("#code").textContent).not.toContain(link);
});

it("saves the four images as one zip", async () => {
  openPage(html);
  await import("./main.ts?zip" as "./main.ts");
  const saved = vi.spyOn(URL, "createObjectURL");
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  button("save").click();
  expect(names).toEqual(["heading.zip"]);
  const text = await new Response(saved.mock.calls[0]?.[0] as Blob).text();
  for (const id of ["wide-light", "wide-dark", "narrow-light", "narrow-dark"]) {
    expect(text).toContain(`media/heading-examples-${id}.svg`);
    expect(text).toContain(svg(id));
  }
});

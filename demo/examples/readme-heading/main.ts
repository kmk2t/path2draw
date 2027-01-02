import { draw, penTool } from "path2draw";
import { headingSVG } from "./heading.ts";

const $ = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const words = $<HTMLInputElement>("#words");
const code = $<HTMLElement>("#code");
const status = $("#status");

const WIDTHS = { wide: 800, narrow: 340 };
const THEMES = ["light", "dark"] as const;

const line = {
  strokeStyle: "#1f2328",
  lineWidth: 12,
  lineCap: "round",
  lineJoin: "round",
} as const;
const drawing = draw($<HTMLCanvasElement>("#board"), {
  width: 800,
  height: 480,
  background: "#ffffff",
  tool: penTool(line),
});

drawing.update([
  {
    id: "body",
    d: "M142 300C138 270 140 246 148 236C166 222 214 222 246 214C270 180 290 146 318 126C356 112 446 110 484 124C508 146 524 182 540 212C586 214 640 222 656 240C664 258 662 282 658 300C560 304 300 296 142 300Z",
    style: { ...line, fillStyle: "#4dabf7" },
  },
  {
    id: "windows",
    d: "M282 212C296 188 312 166 330 154C348 150 368 150 386 150C388 170 386 192 386 212C352 214 316 210 282 212ZM418 212C416 190 418 170 418 150C438 150 456 150 470 156C484 172 494 192 502 212C474 214 446 210 418 212Z",
    style: { ...line, fillStyle: "#ffffff" },
  },
  {
    id: "wheels",
    d: "M310 302C308 332 284 352 254 350C224 348 204 326 206 298C210 270 230 252 260 254C290 256 310 274 310 302ZM602 302C600 332 576 352 546 350C516 348 496 326 498 298C502 270 522 252 552 254C582 256 602 274 602 302Z",
    style: { ...line, fillStyle: "#ffd43b" },
  },
]);

const nameOf = (size: string, theme: string) => `heading-${size}-${theme}.svg`;
const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** The one GitHub gives a heading in words: links to it need it */
const idOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replaceAll(" ", "-");

/** What to paste into the README, with the four files in the folder `media` */
const markup = (text: string) => `<h2 id="${idOf(text)}"><picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="media/${nameOf("narrow", "dark")}">
  <source media="(max-width: 767px)" srcset="media/${nameOf("narrow", "light")}">
  <source media="(prefers-color-scheme: dark)" srcset="media/${nameOf("wide", "dark")}">
  <img src="media/${nameOf("wide", "light")}" alt="${escaped(text)}">
</picture></h2>`;

function show() {
  const text = words.value.trim() || "Heading";
  for (const [size, width] of Object.entries(WIDTHS)) {
    for (const theme of THEMES) {
      const svg = headingSVG({ text, picture: drawing.shapes, width, theme });
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      const figure = $(`#${size}-${theme}`);
      Object.assign(figure.querySelector("img")!, { src: url, alt: text });
      Object.assign(figure.querySelector("a")!, { href: url, download: nameOf(size, theme) });
    }
  }
  code.textContent = markup(text);
  status.textContent = "";
}
show();

words.addEventListener("input", show);
drawing.onChange(({ shapes }) => {
  if (!drawing.active && Object.keys(shapes).length > 0) show();
});
$("#undo").addEventListener("click", () => drawing.undo());
$("#clear").addEventListener("click", () => drawing.remove(drawing.shapes.map(({ id }) => id)));
$("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(code.textContent ?? "");
    status.textContent = "Copied";
  } catch {
    status.textContent = "Could not copy: select the text and copy it";
  }
});

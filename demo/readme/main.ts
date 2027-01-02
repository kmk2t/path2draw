import { draw, penTool } from "path2draw";
import { headingSVG, type Play } from "./heading.ts";
import { zip } from "./zip.ts";

const $ = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const words = $<HTMLInputElement>("#words");
const credit = $<HTMLInputElement>("#credit");
const code = $<HTMLElement>("#code");
const status = $("#status");
// The same width at which the README changes to the image for phones
const phone = matchMedia("(max-width: 767px)");
const undo = $<HTMLButtonElement>("#undo");
const clear = $<HTMLButtonElement>("#clear");

const PAGE = "https://kmk2t.github.io/path2draw/readme/";
const WIDTHS = { wide: 800, narrow: 340 };
const THEMES = ["light", "dark"] as const;
// Nobody who tries the page should wait as long as a reader of the README
const QUIET_HERE = 0.4;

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

const chosen = (name: string) => $<HTMLInputElement>(`input[name="${name}"]:checked`).value;
const wordsNow = () => words.value.trim() || "Heading";
const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** The one GitHub gives a heading in words: links to it need it */
const idOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replaceAll(" ", "-");

/** Each heading has files of its own, so that a README can have several */
function nameOf(text: string, size: string, theme: string): string {
  const name = idOf(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${["heading", name, size, theme].filter(Boolean).join("-")}.svg`;
}

/** What to paste into the README, with the four files in the folder `media` */
const markup = (text: string) => `<h2 id="${idOf(text)}"><picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="media/${nameOf(text, "narrow", "dark")}">
  <source media="(max-width: 767px)" srcset="media/${nameOf(text, "narrow", "light")}">
  <source media="(prefers-color-scheme: dark)" srcset="media/${nameOf(text, "wide", "dark")}">
  <img src="media/${nameOf(text, "wide", "light")}" alt="${escaped(text)}">
</picture></h2>${credit.checked ? `\n\n<sub><a href="${PAGE}">Heading drawn with path2draw</a></sub>` : ""}`;

const svgOf = (size: keyof typeof WIDTHS, theme: (typeof THEMES)[number], quiet?: number) =>
  headingSVG({
    text: wordsNow(),
    picture: drawing.shapes,
    play: chosen("play") as Play,
    width: WIDTHS[size],
    theme,
    ...(quiet !== undefined && { quiet }),
  });
const urlOf = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function show() {
  const text = wordsNow();
  for (const theme of THEMES) {
    const src = urlOf(svgOf(phone.matches ? "narrow" : "wide", theme, QUIET_HERE));
    Object.assign($(`#preview-${theme}`), { src, alt: text });
    for (const size of ["wide", "narrow"] as const) {
      const figure = $(`#${size}-${theme}`);
      const url = urlOf(svgOf(size, theme));
      Object.assign(figure.querySelector("img")!, { src: url, alt: text });
      Object.assign(figure.querySelector("a")!, {
        href: url,
        download: nameOf(text, size, theme),
      });
    }
  }
  code.textContent = markup(text);
  status.textContent = "";
  undo.disabled = !drawing.canUndo;
  clear.disabled = drawing.shapes.length === 0;
}
show();

words.addEventListener("input", show);
phone.addEventListener("change", show);
credit.addEventListener("change", show);
for (const input of document.querySelectorAll('input[name="play"]')) {
  input.addEventListener("change", show);
}
for (const input of document.querySelectorAll('input[name="color"]')) {
  input.addEventListener("change", () => {
    drawing.tool = penTool({ ...line, strokeStyle: chosen("color") });
  });
}
drawing.onChange(() => {
  if (!drawing.active) show();
});
undo.addEventListener("click", () => drawing.undo());
clear.addEventListener("click", () => drawing.remove(drawing.shapes.map(({ id }) => id)));

$("#save").addEventListener("click", () => {
  const files = [...document.querySelectorAll<HTMLAnchorElement>("figure a[download]")];
  const url = URL.createObjectURL(
    zip(
      Object.fromEntries(
        files.map(({ download, href }) => [
          `media/${download}`,
          decodeURIComponent(href.slice(href.indexOf(",") + 1)),
        ]),
      ),
    ),
  );
  Object.assign(document.createElement("a"), { href: url, download: "heading.zip" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});
$("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(code.textContent ?? "");
    status.textContent = "Copied";
  } catch {
    status.textContent = "Could not copy: select the text and copy it";
  }
});

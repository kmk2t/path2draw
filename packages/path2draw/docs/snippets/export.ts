import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const output = document.querySelector<HTMLPreElement>("#svg")!;
const link = document.querySelector<HTMLAnchorElement>("#download")!;

const drawing = draw(canvas, { width: 800, height: 600 });

// SVG text. It does not need a DOM, so it is the same on any page.
const svg: string = drawing.toSVG();
output.textContent = svg;

// An image Blob: PNG unless you say otherwise. `scale` multiplies the size in pixels.
const png: Blob = await drawing.toBlob();
const jpeg: Blob = await drawing.toBlob({ type: "image/jpeg", quality: 0.9, scale: 2 });

link.href = URL.createObjectURL(png);
link.dataset.jpegSize = String(jpeg.size);

import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const pngButton = document.querySelector<HTMLButtonElement>("#png")!;
const svgButton = document.querySelector<HTMLButtonElement>("#svg")!;
const copyButton = document.querySelector<HTMLButtonElement>("#copy")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

pngButton.addEventListener("click", async () => {
  download(await drawing.toBlob(), "drawing.png");
});

svgButton.addEventListener("click", () => {
  download(new Blob([drawing.toSVG()], { type: "image/svg+xml" }), "drawing.svg");
});

copyButton.addEventListener("click", async () => {
  // Give the clipboard the promise, not the finished Blob, so that `write` is called
  // inside the click. Some browsers refuse a write that starts after an `await`.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": drawing.toBlob() })]);
});

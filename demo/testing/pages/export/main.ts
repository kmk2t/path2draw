import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const output = document.querySelector<HTMLPreElement>("#svg")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
});
drawing.update([
  {
    id: "curve",
    d: "M100 450C250 150 400 600 700 200",
    style: { strokeStyle: "#1c7ed6", lineWidth: 8, lineCap: "round" },
  },
]);

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// toBlob gives a PNG unless you say otherwise. `scale` multiplies the size in pixels.
button("png").addEventListener("click", async () => {
  download(await drawing.toBlob({ scale: 2 }), "drawing.png");
});

// toSVG gives text, and needs no DOM.
button("svg-file").addEventListener("click", () => {
  download(new Blob([drawing.toSVG()], { type: "image/svg+xml" }), "drawing.svg");
});

button("copy").addEventListener("click", async () => {
  // Give the clipboard the promise, not the finished Blob, so that `write` is called
  // inside the click. Some browsers refuse a write that starts after an `await`.
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": drawing.toBlob() })]);
    status.textContent = "Copied.";
  } catch {
    status.textContent = "The browser did not let the page copy the image.";
  }
});

button("undo").addEventListener("click", () => drawing.undo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  output.textContent = drawing.toSVG();
};
sync();
drawing.onChange((change) => {
  if (!drawing.active && Object.keys(change.shapes).length > 0) sync();
});

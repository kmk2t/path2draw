import { mountDrawingApp } from "path2draw/ui";

const form = document.querySelector<HTMLFormElement>("#form")!;
const sendButton = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
const status = document.querySelector<HTMLElement>("#status")!;
const sent = document.querySelector<HTMLImageElement>("#sent")!;

// Black ink of one width, a pen and an eraser: no palette, no list of shapes, no download.
const app = mountDrawingApp(document.querySelector("#signature")!, {
  width: 600,
  height: 200,
  tools: ["pen", "eraser"],
  colors: false,
  lineWidths: false,
  lineWidth: 3,
  layers: false,
  export: false,
});

// This page sends nothing. Yours would: await fetch("/signature", { method: "POST", body: png })
const send = (_png: Blob) => new Promise((done) => setTimeout(done, 800));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (app.drawing.shapes.length === 0) {
    status.textContent = "Sign first.";
    return;
  }
  app.disabled = true; // no drawing and no buttons while it is sent
  sendButton.disabled = true;
  status.textContent = "Sending…";
  const png = await app.drawing.toBlob();
  await send(png);
  status.textContent = `Sent: ${png.size} bytes of PNG.`;
  sent.src = URL.createObjectURL(png);
  sent.hidden = false;
  app.disabled = false;
  sendButton.disabled = false;
});

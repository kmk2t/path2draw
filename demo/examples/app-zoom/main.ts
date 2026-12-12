import { mountDrawingApp } from "path2draw/ui";

const container = document.querySelector<HTMLElement>("#app")!;
const noZoom = document.querySelector<HTMLInputElement>("#no-zoom")!;

// zoom: false leaves out the zoom bar, the keys + - 0 and the gestures. The default is true.
let app = mountDrawingApp(container, { zoom: !noZoom.checked });

noZoom.addEventListener("change", () => {
  app.destroy();
  app = mountDrawingApp(container, { zoom: !noZoom.checked });
});

import type { DrawingData } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";
import tall from "./sample/doodle-tall.json";
import wide from "./sample/doodle-wide.json";
import "./style.css";

const KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI = "path2draw-demo";

function hasSavedDrawing(): boolean {
  try {
    return localStorage.getItem(KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI) !== null;
  } catch {
    return false;
  }
}

const SNIPPET = 'import { mountDrawingApp } from "path2draw/ui";\n\nmountDrawingApp(el);\n';
const snippet = document.querySelector<HTMLButtonElement>(".snippet");
const copied = document.querySelector<HTMLElement>(".copied");
if (!snippet || !copied) throw new Error("demo: missing snippet or copied element");
snippet.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(SNIPPET);
    snippet.toggleAttribute("data-copied", true);
    copied.textContent = "Copied";
  } catch {
    copied.textContent = "Could not copy";
  }
});

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("demo: missing #app element");

mountDrawingApp(app, {
  storageKey: KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI,
  shortcuts: "window",
  // A JSON import widens `"path"` to `string`; `draw` checks the data, so the cast is safe
  data: hasSavedDrawing()
    ? undefined
    : ((app.clientWidth >= app.clientHeight ? wide : tall) as DrawingData),
});

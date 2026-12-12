import { mountDrawingApp } from "path2draw/ui";

const status = document.querySelector<HTMLElement>("#status")!;

mountDrawingApp(document.querySelector("#app")!, {
  storageKey: "path2draw-example-app", // keeps the drawing in localStorage for the next visit
  onChange: (data) => {
    // after every change: a stroke, Undo, Clear
    status.textContent = `Changed: ${JSON.stringify(data).length} characters of JSON.`;
  },
});

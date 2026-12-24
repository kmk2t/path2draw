import { mountDrawingApp } from "path2draw/ui";

// shortcuts: true (the default) hears the keys while the focus is in the app, "window" on the whole page, false none.
const app = mountDrawingApp(document.querySelector("#app")!, {
  width: 800,
  height: 600,
  shortcuts: "window",
});

// Something to undo, move and delete.
app.drawing.update([
  {
    id: "box",
    d: "M120 200H420V340H120Z",
    style: { strokeStyle: "#1c7ed6", fillStyle: "#a5d8ff", lineWidth: 5 },
  },
]);

import { mountDrawingApp } from "path2draw/ui";

// The list of shapes is on by default. layers: false leaves it out.
const app = mountDrawingApp(document.querySelector("#app")!, { width: 800, height: 600 });

// A shape you add from code is a row too: the first one added is the bottom row.
const { drawing } = app;
drawing.update([
  {
    id: "curve",
    d: "M80 80C140 40 220 40 280 80",
    style: { strokeStyle: "#e03131", lineWidth: 12, lineCap: "round" },
  },
  {
    id: "box",
    d: "M120 200H420V340H120Z",
    style: { strokeStyle: "#1c7ed6", fillStyle: "#a5d8ff", lineWidth: 5 },
  },
  {
    id: "line",
    d: "M500 120L700 280",
    style: { strokeStyle: "#2f9e44", lineWidth: 8, lineCap: "round" },
  },
]);

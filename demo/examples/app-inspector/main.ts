import { mountDrawingApp } from "path2draw/ui";

// inspector: false leaves the details out (the list of shapes stays).
const app = mountDrawingApp(document.querySelector("#app")!, { width: 800, height: 600 });

const { drawing } = app;
drawing.add("M80 80C140 40 220 40 280 80", {
  strokeStyle: "#e03131",
  lineWidth: 12,
  lineCap: "round",
});
const box = drawing.add("M120 200H420V340H120Z", {
  strokeStyle: "#1c7ed6",
  fillStyle: "#a5d8ff",
  lineWidth: 5,
});

// The details are those of the selected shape: select one from code, or press its row.
drawing.select(box);

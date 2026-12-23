import { imageShape } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";

// inspector: false leaves the details out (the list of shapes stays).
const app = mountDrawingApp(document.querySelector("#app")!, { width: 800, height: 600 });

const { drawing } = app;

function samplePicture(): HTMLCanvasElement {
  const picture = Object.assign(document.createElement("canvas"), { width: 300, height: 200 });
  const ctx = picture.getContext("2d")!;
  ctx.fillStyle = "#74c0fc";
  ctx.fillRect(0, 0, 300, 200);
  ctx.fillStyle = "#ffd43b";
  ctx.beginPath();
  ctx.arc(225, 55, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#40c057";
  ctx.beginPath();
  ctx.ellipse(150, 220, 210, 90, 0, 0, Math.PI * 2);
  ctx.fill();
  return picture;
}

const picture = await imageShape(samplePicture(), drawing);
drawing.update([
  {
    ...picture,
    id: "picture",
    transform: [1, 0, 0, 1, 460, 60],
    style: { shadowColor: "#00000066", shadowBlur: 12, shadowOffsetY: 6 },
  },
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
]);

// The details are those of the selected shape: select one from code by its id, or press its row.
drawing.select(["box"]);

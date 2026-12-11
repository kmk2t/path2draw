import { draw, type PathStyle } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

const dashed: PathStyle = { strokeStyle: "#111", lineWidth: 4, lineCap: "round", lineDash: [8, 8] };
const filled = { fillStyle: "#c33", fillRule: "evenodd" } satisfies PathStyle;

drawing.add("M100 100L700 100", dashed);
drawing.add("M100 200L300 200L200 400Z", filled);

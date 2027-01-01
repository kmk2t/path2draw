import { draw, penTool } from "path2draw";
import { animate, toAnimatedSVG } from "path2draw/animate";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const svg = document.querySelector<HTMLImageElement>("#svg")!;
const playButton = document.querySelector<HTMLButtonElement>("#play")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#e7f5ff",
  tool: penTool({ strokeStyle: "#7048e8", lineWidth: 8 }),
});

const rays = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4;
  const [x, y] = [Math.cos(angle), Math.sin(angle)];
  return `M${650 + 70 * x} ${130 + 70 * y}L${650 + 100 * x} ${130 + 100 * y}`;
}).join("");

drawing.update([
  { id: "road", d: "M0 480H800V600H0Z", style: { fillStyle: "#495057" } },
  {
    id: "sun",
    d: `M700 130A50 50 0 1 1 600 130A50 50 0 1 1 700 130Z${rays}`,
    style: { fillStyle: "#ffd43b", strokeStyle: "#f59f00", lineWidth: 10, lineCap: "round" },
    motion: { type: "rotate", turns: 1, duration: 6, repeat: "loop" },
  },
  {
    id: "title",
    d: "M0 0H300V77H0Z",
    text: { value: "Hello!", size: 64, family: "sans-serif" },
    style: { fillStyle: "#1864ab" },
    transform: [1, 0, 0, 1, 60, 60],
    motion: { type: "draw", duration: 1.5, delay: 0.5 },
    filter: [{ type: "glitch", amount: 10, duration: 2, delay: 2, repeat: "loop" }],
  },
  {
    id: "car",
    d: "M60 500V440Q60 425 75 425H105L130 380H210L240 425H265Q280 425 280 440V500ZM90 500A25 25 0 1 0 140 500ZM200 500A25 25 0 1 0 250 500Z",
    style: {
      fillStyle: "#e03131",
      shadowColor: "rgba(0, 0, 0, 0.4)",
      shadowBlur: 10,
      shadowOffsetY: 8,
    },
    motion: { type: "move", x: 460, y: 0, duration: 2.5, repeat: "alternate" },
  },
  {
    id: "star",
    d: "M420 60L432 94L468 95L440 117L450 152L420 131L390 152L400 117L372 95L408 94Z",
    style: { fillStyle: "#f08c00" },
    motion: { type: "blink", duration: 1.6, repeat: "loop" },
  },
  {
    id: "heart",
    d: "M400 330C360 295 330 275 330 245C330 205 385 200 400 240C415 200 470 205 470 245C470 275 440 295 400 330Z",
    style: { fillStyle: "#e64980" },
    motion: { type: "scale", scale: 1.3, duration: 0.6, repeat: "alternate" },
    filter: [{ type: "mosaic", amount: 32, to: "in", duration: 2 }],
  },
]);

const player = animate(drawing);

function showSVG() {
  // An SVG that moves cannot be stopped in an <img>, so this one moves only while the canvas does.
  const source = player.playing ? toAnimatedSVG(drawing) : drawing.toSVG();
  svg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}
showSVG();

playButton.addEventListener("click", () => {
  if (player.playing) player.stop();
  else player.play();
  playButton.textContent = player.playing ? "Stop" : "Play";
  showSVG();
});

drawing.onChange(() => {
  const drawn = drawing.shapes.filter((shape) => !shape.motion && shape.id !== "road");
  drawing.update(
    drawn.map(({ id }) => ({ id, motion: { type: "draw", duration: 1.6, repeat: "loop" } })),
  );
  showSVG();
});

document.querySelector("#save")!.addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([toAnimatedSVG(drawing)], { type: "image/svg+xml" }));
  Object.assign(document.createElement("a"), { href: url, download: "moving.svg" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

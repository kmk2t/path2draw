import { draw, imageShape, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const svg = document.querySelector<HTMLImageElement>("#svg")!;
const value = (id: string) => Number(document.querySelector<HTMLInputElement>(`#${id}`)!.value);

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool(),
});

function samplePicture(): HTMLCanvasElement {
  const picture = Object.assign(document.createElement("canvas"), { width: 600, height: 400 });
  const ctx = picture.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, 0, 400);
  sky.addColorStop(0, "#74c0fc");
  sky.addColorStop(1, "#d0ebff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 600, 400);
  ctx.fillStyle = "#ffd43b";
  ctx.beginPath();
  ctx.arc(450, 110, 55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#40c057";
  ctx.beginPath();
  ctx.ellipse(300, 440, 420, 180, 0, 0, Math.PI * 2);
  ctx.fill();
  return picture;
}

// A shadow is a color, a softness and an offset, all in drawing units.
const shadow = () => ({
  shadowColor: "rgba(0, 0, 0, 0.45)",
  shadowBlur: value("shadow"),
  shadowOffsetX: value("shadow") / 2,
  shadowOffsetY: value("shadow") / 2,
});
// These belong to the image, not to the style: its src stays as it is, so they can always be undone.
const colors = () => ({
  grayscale: value("grayscale"),
  sepia: value("sepia"),
  brightness: value("brightness"),
  contrast: value("contrast"),
});

const picture = await imageShape(samplePicture(), drawing);
drawing.update([
  {
    id: "card",
    d: "M70 60H350V250H70Z",
    style: { fillStyle: "#fff3bf", strokeStyle: "#f08c00", lineWidth: 6, ...shadow() },
  },
  {
    id: "words",
    d: "M0 0H200V67H0Z",
    text: { value: "Shadow", size: 56, family: "sans-serif" },
    transform: [1, 0, 0, 1, 115, 115],
    style: { fillStyle: "#e8590c", ...shadow() },
  },
  {
    id: "soft",
    d: "M560 60A95 95 0 1 1 559.9 60Z",
    style: { fillStyle: "#7048e8", blur: value("blur") },
  },
  {
    ...picture,
    id: "picture",
    transform: [0.45, 0, 0, 0.45, 220, 320],
    image: { ...picture.image!, ...colors() },
    style: shadow(),
  },
]);

function apply() {
  drawing.update(
    drawing.shapes.map(({ id, image }) => ({
      id,
      style: id === "soft" ? { blur: value("blur") } : shadow(),
      ...(image && { image: { ...image, ...colors() } }),
    })),
  );
}
document.querySelector(".controls")!.addEventListener("input", apply);

const showSVG = () => {
  svg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing.toSVG())}`;
};
showSVG();
drawing.onChange(showSVG);

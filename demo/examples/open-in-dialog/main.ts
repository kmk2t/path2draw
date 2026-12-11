import type { DrawingData } from "path2draw";
import { openDrawingAppDialog } from "path2draw/ui";

const fullButton = document.querySelector<HTMLButtonElement>("#full")!;
const smallButton = document.querySelector<HTMLButtonElement>("#small")!;
const preview = document.querySelector<HTMLImageElement>("#preview")!;
const empty = document.querySelector<HTMLElement>("#empty")!;

let lastDoneDrawing: DrawingData | undefined;

async function draw(size: "full" | "small", anchor?: HTMLElement) {
  const result = await openDrawingAppDialog({ data: lastDoneDrawing, size, anchor });
  if (!result) return;
  lastDoneDrawing = result.data;
  URL.revokeObjectURL(preview.src);
  preview.src = URL.createObjectURL(result.png);
  preview.hidden = false;
  empty.hidden = true;
}

fullButton.addEventListener("click", () => draw("full"));
smallButton.addEventListener("click", () => draw("small", smallButton));

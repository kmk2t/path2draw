import type { DrawingData } from "path2draw";
import { openDrawingAppDialog } from "path2draw/ui";

const preview = document.querySelector<HTMLImageElement>("#preview")!;
let last: DrawingData | undefined; // the drawing of the last Done, to go on from

document.querySelector("#draw")!.addEventListener("click", async () => {
  const result = await openDrawingAppDialog({ data: last });
  if (!result) return; // Cancel, Escape
  last = result.data;
  preview.src = URL.createObjectURL(result.png);
});

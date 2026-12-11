import { openDrawingAppDialog } from "path2draw/ui";

const button = document.querySelector<HTMLButtonElement>("#sign")!;
button.addEventListener("click", async () => {
  const result = await openDrawingAppDialog({ size: "small", anchor: button });
  if (result && !result.empty) await fetch("/sign", { method: "POST", body: result.png });
});

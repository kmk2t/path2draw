import { mountDrawingApp } from "path2draw/ui";

const preview = document.querySelector<HTMLImageElement>("#preview")!;

mountDrawingApp(document.querySelector("#app")!, {
  data: await (await fetch("/drawing")).json(), // start from the saved drawing
  onChange: (data) => fetch("/drawing", { method: "PUT", body: JSON.stringify(data) }),
  onExport: ({ blob, fileName }) => {
    preview.src = URL.createObjectURL(blob);
    preview.alt = fileName;
  },
});

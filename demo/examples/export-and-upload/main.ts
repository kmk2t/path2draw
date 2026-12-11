import { mountDrawingApp } from "path2draw/ui";

const status = document.querySelector<HTMLElement>("#status")!;
const files = document.querySelector<HTMLElement>("#files")!;

// This page uploads nothing. Yours would: await fetch("/upload", { method: "POST", body: blob })
const upload = (_blob: Blob) => new Promise((done) => setTimeout(done, 500));

mountDrawingApp(document.querySelector("#app")!, {
  // Called instead of the download. The buttons wait while the promise is pending.
  onExport: async ({ blob, fileName, format }) => {
    status.textContent = `Uploading ${fileName}…`;
    await upload(blob);
    status.textContent = `Uploaded ${fileName} (${format}, ${blob.size} bytes).`;

    const item = document.createElement("li");
    const image = document.createElement("img");
    image.src = URL.createObjectURL(blob);
    image.alt = fileName;
    item.append(image, `${fileName} · ${blob.size} bytes`);
    files.prepend(item);
  },
});

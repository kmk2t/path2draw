# Export: PNG, SVG, clipboard, upload

A drawing comes out as a PNG (or another image format of the browser) or as SVG text. Neither can be loaded back: to edit later, [save the drawing](saving.md) too.

```ts
import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function savePng() {
  download(await drawing.toBlob({ scale: 2 }), "drawing.png"); // twice the pixels
}

export function saveSvg() {
  download(new Blob([drawing.toSVG()], { type: "image/svg+xml" }), "drawing.svg");
}

// Give the clipboard the promise, not the finished Blob, so that `write` is called inside
// the click. Some browsers refuse a write that starts after an `await`.
export function copy() {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": drawing.toBlob() })]);
}
```

## Upload from the drawing app

The app has a Save menu. With `onExport`, **Save as PNG image** and **Save as SVG** give you the file instead of downloading it:

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, {
  export: ["png", "svg"], // what the menu has
  fileName: "sketch",
  onExport: async ({ blob, fileName }) => {
    const response = await fetch(`/upload/${fileName}`, { method: "POST", body: blob });
    if (!response.ok) throw new Error("upload failed"); // the app says that it could not save
  },
});
```

The panel of **Save as SVG** lets the person choose the motion, the colors and the background of the file. `onExport` gets the file with those choices.

## An SVG for a dark page

`toSVG` and [`toAnimatedSVG`](reference/path2draw-animate.md#toanimatedsvg) write the colors as they were drawn. `theme` changes them for the page the SVG is for, and `background: false` leaves the background out:

```ts
import { draw } from "path2draw";
import { toAnimatedSVG } from "path2draw/animate";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });

const dark = drawing.toSVG({ theme: "dark" }); // black lines are white, a white background is dark
const both = drawing.toSVG({ theme: "auto", background: false }); // follows prefers-color-scheme
const again = toAnimatedSVG(drawing, { theme: "auto", loop: true }); // starts again at its end
```

- Black, white and the grays change places. Another color stays, unless it could hardly be seen on the new background. So a black line on a yellow shape becomes white on yellow: look at the result.
- With `"auto"`, the browser of the person who sees the SVG decides. If it does not do that for an SVG in an `<img>`, the colors are as drawn. To decide on the page, save one file for each theme and show them with `<picture>` and `media="(prefers-color-scheme: dark)"`.

## Keep in mind

- While the promise of `onExport` is pending, the button is disabled. **Copy image** and **Share…** do not call it.
- Copying needs a page on `https:` or `localhost`, and can be refused: catch the rejection and say so.
- A very large image is made smaller to fit what browsers can draw (see [`toBlob`](reference/path2draw.md#drawingtoblob)); SVG has no such limit.
- [`toSVG`](reference/path2draw.md#drawingtosvg) needs a browser, as `draw` does. On a server, keep the drawing (`drawing.toJSON()`) instead. Treat SVG that came from someone else as any file from a stranger before you put it into a page.

A working page that exports and sends an image: [sign-and-send](https://kmk2t.github.io/path2draw/examples/sign-and-send/).

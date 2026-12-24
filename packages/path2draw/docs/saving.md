# Saving and restoring

A drawing is saved as plain data ([`DrawingData`](reference/path2draw.md#drawingdata)): its size, its background and its shapes. Use it to go on with a drawing later. To hand out a picture instead, see [Export](export.md).

## In the browser only

One option keeps the drawing of the app in `localStorage`, and loads it next time:

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

## On your server

`onChange` gets what `drawing.toJSON()` returns after every change, and `data` takes it back:

```ts
import type { DrawingData } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";

const response = await fetch("/drawing");
const saved = response.ok ? ((await response.json()) as DrawingData) : undefined;

mountDrawingApp(document.querySelector("#app")!, {
  data: saved,
  onChange: (data) => {
    void fetch("/drawing", { method: "PUT", body: JSON.stringify(data) });
  },
});
```

With `draw`, save `JSON.stringify(drawing)` when a change ends, and pass the parsed value as `data`.

## Keep in mind

- Data that is not a saved drawing makes the app and `draw` throw: see [Errors](errors.md#saved-drawings).
- A browser keeps about 5 MB of `localStorage` for an origin, and one photo in a drawing can take about 1 MB. For larger drawings, save on a server.
- The undo history is not in the data.
- To check the data on your server, call [`readDrawing`](reference/path2draw.md#readdrawing), or use the JSON Schema: see [The format of a saved drawing](format.md).
- What one version saves, every later version reads. If your own code reads the data, see [Receiving drawings](receiving-drawings.md).
- The exact rules of [`storageKey`](reference/path2draw-ui.md#drawingappoptions) (when it saves, what an empty drawing does) are in the reference.

A working page that starts from saved data: [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/).

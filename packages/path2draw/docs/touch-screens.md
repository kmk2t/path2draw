# Phones and tablets

Drawing with a finger or a pen works as it is: [`draw`](reference/path2draw.md#draw) sets `touch-action: none` on the canvas, stops its context menu, follows one pointer and sizes the bitmap for the pixel ratio of the screen. The page around the canvas is yours, and these are the settings it usually needs.

```css
/* A drag that reaches the edge of the page does not pull it (no pull-to-refresh, no bounce). */
html,
body {
  overscroll-behavior: none;
}
/* A long press selects no text and opens no callout on the canvas or on the buttons. */
canvas,
.tools {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
```

A finger covers more than a mouse, so let the eraser reach farther for touch:

```ts
import { draw, eraserTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
drawing.tool = eraserTool({ radius: (event) => (event.pointerType === "touch" ? 24 : 8) });
```

## Keep in mind

- `draw` takes care of one pointer. To zoom and scroll with two fingers on your own canvas, add [`zoomGestures`](reference/path2draw.md#zoomgestures); the app of `path2draw/ui` has it.

A working page to try on a phone: [eraser](https://kmk2t.github.io/path2draw/examples/eraser/).

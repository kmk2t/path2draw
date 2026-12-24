# Phones and tablets

Drawing with a finger or a pen works as it is: [`draw`](reference/path2draw.md#draw) sets `touch-action: none` on the canvas, stops its context menu, follows one pointer and sizes the bitmap for the pixel ratio of the screen. The page around the canvas is yours, and these are the settings it usually needs.

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

```css
/* A drag that reaches the edge of the page does not pull it (no pull-to-refresh, no bounce). */
html,
body {
  overscroll-behavior: none;
}
/* The canvas follows the width of the screen and keeps the ratio of the drawing (800 × 600). */
canvas {
  display: block;
  width: 100%;
  max-width: 800px;
  aspect-ratio: 4 / 3;
}
/* A long press selects no text and opens no callout on the canvas or on the buttons. */
canvas,
.tools {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
/* Large enough for a finger. Two quick taps are two taps, not a double-tap zoom. */
.tools button {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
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
- Test on a real device: a desktop browser that imitates a phone does not show the bounce or the long press.

A working page to try on a phone: [eraser](https://kmk2t.github.io/path2draw/examples/eraser/).

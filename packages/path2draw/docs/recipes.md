# Recipes

Short examples of what a drawing page usually needs after [the first example](../../../README.md#just-drawing-with-your-own-ui). Each one is a whole script. Unless it says otherwise, the page is [the page with five buttons](api.md#history): a canvas with the id `board`.

The examples are the files in [`docs/snippets/`](snippets). The tests type-check them and run them in Chromium and WebKit.

A whole page for one use, such as annotating an image or React, is in [the examples](https://kmk2t.github.io/path2draw/examples/) ([source](../../../demo/examples)).

- [Change the color and the width](#change-the-color-and-the-width)
- [Change the color of the selected shape](#change-the-color-of-the-selected-shape)
- [Edit the path data of the selected shape](#edit-the-path-data-of-the-selected-shape)
- [Delete the selected shape with the keyboard](#delete-the-selected-shape-with-the-keyboard)
- [Clear everything, and know when the drawing is empty](#clear-everything-and-know-when-the-drawing-is-empty)
- [Undo and redo from the keyboard](#undo-and-redo-from-the-keyboard)
- [Download a PNG or an SVG, or copy the picture](#download-a-png-or-an-svg-or-copy-the-picture)
- [Show the eraser as a circle](#show-the-eraser-as-a-circle)
- [Highlight the selected shape](#highlight-the-selected-shape)
- [Phones and tablets](#phones-and-tablets)
- [Strokes that follow the pen pressure](#strokes-that-follow-the-pen-pressure)
- [Accessibility](#accessibility)

## Change the color and the width

Set `drawing.color` and `drawing.lineWidth`. `penTool()`, `lineTool()`, `polylineTool()` and `shapeTool()` draw with them, so the tool stays as it is. Here the page has `<input type="color" id="color">` and `<input type="range" id="width" min="1" max="40">`:

```ts example=color-and-width
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const width = document.querySelector<HTMLInputElement>("#width")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
  color: color.value,
  lineWidth: Number(width.value),
});

color.addEventListener("input", () => {
  drawing.color = color.value;
});
width.addEventListener("input", () => {
  drawing.lineWidth = Number(width.value);
});
```

The new color and width apply to the next line. The lines already drawn keep theirs (to change one, see the next recipe). A tool made with its own `strokeStyle` or `lineWidth`, such as `penTool({ strokeStyle: "#111" })`, keeps that one.

## Change the color of the selected shape

To change a shape that is already drawn, give its `Path2D` to `drawing.update(path, { style })`. `moveTool` tells you which shape was pressed with `onSelect`, so a color input can recolor it. Here the page has `<input type="color" id="color" value="#3366cc">`:

```ts example=restyle-selected
import { draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
let selected: Path2D | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool({
    onSelect(path) {
      selected = path; // the Path2D that was pressed, or null
      // Show the color of the pressed shape in the picker
      if (path) color.value = drawing.get(path)?.style.fillStyle ?? color.value;
    },
  }),
});

color.addEventListener("input", () => {
  // One undo step for each change of the color. Nothing is selected: nothing changes
  if (selected) drawing.update(selected, { style: { fillStyle: color.value } });
});

drawing.add("M100 100L300 100L300 250L100 250Z", { fillStyle: "#3366cc" });
drawing.add((path) => path.arc(550, 400, 80, 0, Math.PI * 2), { fillStyle: "#33aa66" });
```

`update` with a `style` keeps the shape's place in the stack and its `Path2D`, so the selection is still valid after it, and `drawing.undo()` brings the old color back. For a line, use `strokeStyle` and `lineWidth` instead of `fillStyle`. The other properties of the shape stay as they are.

With `editTool`, read `drawing.selected` at the moment of the change instead of keeping the `Path2D` from `onSelect`: a shape gets a new `Path2D` when one of its points is edited, and `drawing.selected` is always the current one. The next recipe does that.

## Edit the path data of the selected shape

`drawing.get(path)?.d` is the SVG path data of a shape as the canvas shows it now, with a move or a resize in the numbers. `drawing.update(path, { shape: d })` writes new path data as one undo step: the shape keeps its place, style and flags, and gets a new `Path2D`. Here the page has `<textarea id="d">`, `<p id="error">` and `<button id="apply">`, and a shape is selected with `moveTool`:

```ts example=edit-path-data
import { draw, isValidationError, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const field = document.querySelector<HTMLTextAreaElement>("#d")!;
const message = document.querySelector<HTMLElement>("#error")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool(),
});
drawing.add("M100 100L300 100L300 250Z", { fillStyle: "#3366cc" });

// "select" fires when another shape is selected, and when new geometry gives the shape a new Path2D.
drawing.addEventListener("select", () => {
  const path = drawing.selected;
  field.value = (path && drawing.get(path)?.d) ?? "";
  message.textContent = "";
});

document.querySelector("#apply")!.addEventListener("click", () => {
  const path = drawing.selected;
  if (!path) return;
  try {
    drawing.update(path, { shape: field.value });
    message.textContent = "";
  } catch (error) {
    if (!isValidationError(error)) throw error;
    message.textContent = error.issues[0]?.message ?? "Not path data";
  }
});
```

Wrong path data throws an error that `isValidationError` recognizes. Its message says where and why, and nothing is written, so the canvas stays as it was. `get` and `update` give `undefined` for a shape that is not in the drawing. A line of points saved by an earlier version becomes a path when it gets new path data: its pressure is gone (a line drawn with the pen is a path of curves already).

## Delete the selected shape with the keyboard

`moveTool` and `editTool` select the shape that is pressed, and `drawing.selected` is its `Path2D`, or `null`. Delete and Backspace give it to `drawing.remove`, and Escape clears the selection with `drawing.select(null)`:

```ts example=delete-selected
import { draw, editTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: editTool(), // selects the shape that is pressed; moveTool does too
});

// Leave the keys alone while the user types in a field: there they edit the text.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target)) return;
  // Read drawing.selected when the key is pressed: it is the Path2D the shape has now.
  const selected = drawing.selected;
  if (event.key === "Escape") {
    drawing.select(null); // the frame and the handles go; nothing is written
  } else if ((event.key === "Delete" || event.key === "Backspace") && selected) {
    event.preventDefault();
    drawing.remove(selected); // one undo step; drawing.selected is null now
  }
});

drawing.add("M100 100L300 100L300 250L100 250Z", { strokeStyle: "#36c", lineWidth: 6 });
drawing.add("M450 150L700 400", { strokeStyle: "#111", lineWidth: 6 });
```

- `remove` is one undo step. `undo()` brings the shape back, and it is selected again.
- `drawing.selected` stays right after `editTool` moved, added or removed a point of the shape, which gives the shape a new `Path2D`. A `Path2D` you kept from before that is not in the drawing any more, and `remove` returns `false` for it.
- A phone has no Delete key. Offer a button that does the same, or let the user take the eraser.

## Clear everything, and know when the drawing is empty

`drawing.clear()` removes every shape as one undo step, so one `undo()` brings them all back. `drawing.paths.length === 0` says that the drawing is empty. Here the page has a `<button id="clear">` and a hint, `<p id="hint">Draw here</p>`:

```ts example=clear
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const clearButton = document.querySelector<HTMLButtonElement>("#clear")!;
const hint = document.querySelector<HTMLElement>("#hint")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

clearButton.addEventListener("click", () => drawing.clear()); // one undo step

drawing.watch(() => {
  const empty = drawing.paths.length === 0;
  clearButton.disabled = empty; // nothing to clear
  hint.hidden = !empty; // "Draw here", until the first stroke
});
```

`watch` runs the function once at the start and again after every change, so the button and the hint are right from the first moment, also when the drawing starts from [saved data](api.md#saved-data).

## Undo and redo from the keyboard

Ctrl+Z (Cmd+Z on a Mac) undoes. With Shift, or as Ctrl+Y, it redoes.

```ts example=keyboard
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

// Leave the keys alone while the user types in a field: there they undo the typing.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  // Ctrl+Z or Cmd+Z: undo. With Shift, or Ctrl+Y: redo.
  if (key === "y" || event.shiftKey) drawing.redo();
  else drawing.undo();
});
```

`undo()` and `redo()` do nothing when there is nothing to undo or redo, so the handler needs no check of `canUndo`.

## Download a PNG or an SVG, or copy the picture

`toBlob()` gives the picture as a PNG `Blob`, and `toSVG()` gives it as SVG text. A link with a `download` attribute saves either as a file. Here the page has three buttons with the ids `png`, `svg` and `copy`:

```ts example=download
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const pngButton = document.querySelector<HTMLButtonElement>("#png")!;
const svgButton = document.querySelector<HTMLButtonElement>("#svg")!;
const copyButton = document.querySelector<HTMLButtonElement>("#copy")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

pngButton.addEventListener("click", async () => {
  download(await drawing.toBlob(), "drawing.png");
});

svgButton.addEventListener("click", () => {
  download(new Blob([drawing.toSVG()], { type: "image/svg+xml" }), "drawing.svg");
});

copyButton.addEventListener("click", async () => {
  // Give the clipboard the promise, not the finished Blob, so that `write` is called
  // inside the click. Some browsers refuse a write that starts after an `await`.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": drawing.toBlob() })]);
});
```

- `toBlob({ scale: 2 })` makes the image twice as large in pixels, and `toBlob({ type: "image/jpeg", quality: 0.9 })` makes a JPEG ([Export](api.md#export-and-save)).
- The background of the drawing is in the picture. A drawing without `background` has a transparent PNG.
- Copying needs a page served over HTTPS (or from `localhost`), and a browser with `ClipboardItem`: Chrome 76, Edge 79, Safari 13.1, Firefox 127.

## Show the eraser as a circle

`afterDraw` is called after every redraw with the context of the canvas, in drawing coordinates. Draw the cursor there. It is on the screen only: `toSVG`, `toBlob` and saved data do not have it.

```ts example=eraser-cursor
import { draw, eraserTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const radius = 12; // in drawing units, the same number for the tool and for the circle
let pointer: DOMPoint | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: eraserTool({ radius }),
  // Runs after every redraw. The context is in drawing coordinates.
  afterDraw(ctx) {
    if (!pointer) return;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 1;
    ctx.stroke();
  },
});

canvas.addEventListener("pointermove", (event) => {
  pointer = drawing.pointOf(event);
  drawing.redraw(); // the drawing did not change, so ask for the redraw
});
canvas.addEventListener("pointerleave", () => {
  pointer = null;
  drawing.redraw();
});

drawing.add("M100 300L700 300", { strokeStyle: "#111", lineWidth: 6 });
```

The radius of `eraserTool` is in drawing units, like the coordinates of `afterDraw`, so the circle shows what the eraser will touch. To let a finger erase with a larger circle, give `radius` a function of the press's `PointerEvent` ([Tools](api.md#tool-options)) and draw the circle with the same number.

The same circle fits `eraserTool({ part: true })`, which removes only the part of a line it touches: its `radius` has the same meaning, so add `part: true` and keep the rest.

## Highlight the selected shape

`moveTool` and `editTool` select the shape that is pressed and draw a dashed frame around it, so the selection shows without any code of yours. `moveTool({ frame: "#f60" })` gives the frame another color, and `editTool({ color })` does the same for its frame and handles.

To mark the selected shape your own way, turn the frame off with `moveTool({ frame: false })`. `drawing.selected` is the `Path2D` of the selected shape, or `null`, and the `"select"` event fires when it changes. `drawing.get(path)` says where that shape is now (`transform`) and how it is painted (`style`). With them, `afterDraw` can outline the selected shape, also while it is dragged. The example is in the API reference: [Using a `Path2D` on your own context](api.md#using-a-path2d-on-your-own-context).

`editTool` draws the frame and the handles of the selected shape itself ([Moving the points of a shape](api.md#moving-the-points-of-a-shape)).

## Phones and tablets

`draw` takes care of the canvas itself:

- It sets `touch-action: none` on the canvas, so a finger on the canvas draws and does not scroll or zoom the page. A double tap on the canvas does not zoom either, so `editTool` gets it and adds or removes a point ([Moving the points of a shape](api.md#moving-the-points-of-a-shape)).
- It stops the context menu on the canvas, which a long press would open in the middle of a stroke.
- It follows one pointer at a time (the first finger, or the pen) and captures it, so a stroke goes on when the finger leaves the canvas.
- It sizes the bitmap for the pixel ratio of the screen, so lines are sharp.

The rest of the page is yours. This page is the one of the quick start with the settings a touch screen needs; the comments say what each one is for:

```html example=mobile
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <!-- Lay the page out at the width of the device, not at a desktop width scaled down. -->
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>path2draw</title>
    <style>
      /* A drag that reaches the edge of the page does not pull it (no pull-to-refresh, no bounce). */
      html,
      body {
        overscroll-behavior: none;
      }
      /* The canvas follows the width of the screen and keeps the ratio of the drawing (800 × 600). */
      #board {
        display: block;
        width: 100%;
        max-width: 800px;
        aspect-ratio: 4 / 3;
        border: 1px solid #ccc;
      }
      /* A long press selects no text and opens no callout on the canvas or on the buttons. */
      #board,
      .tools {
        -webkit-user-select: none;
        user-select: none;
        -webkit-touch-callout: none;
      }
      /* Large enough for a finger. Two quick taps on Undo are two taps, not a double-tap zoom. */
      .tools button {
        min-width: 44px;
        min-height: 44px;
        touch-action: manipulation;
      }
    </style>
  </head>
  <body>
    <canvas id="board"></canvas>
    <p class="tools">
      <button type="button" id="pen">Pen</button>
      <button type="button" id="eraser">Eraser</button>
      <button type="button" id="undo">Undo</button>
      <button type="button" id="redo">Redo</button>
      <button type="button" id="clear">Clear</button>
    </p>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

- **Let the eraser be larger for a finger.** `eraserTool({ radius: (event) => (event.pointerType === "touch" ? 24 : 8) })` ([Tools](api.md#tool-options)).
- **Zooming the page.** These settings leave pinch-zoom outside the canvas alone, because people with low vision use it. If your page is a full-screen drawing surface that must never move, add `touch-action: none` to `html` too.
- **A palm on the screen.** The first touch becomes the stroke, also when it is a palm. `drawing.cancel()` drops the stroke in progress, if you want to offer a way out.
- **Try it on real devices.** The tests send touch and pen events in desktop browsers; they do not run on phones or tablets.

## Strokes that follow the pen pressure

`penTool` gives each stroke one width (with a pen, from the average pressure of the stroke). For ink that gets wider and thinner along the line, let [perfect-freehand](https://github.com/steveruizok/perfect-freehand) compute the outline of the stroke and add that outline as a filled shape, with a tool of your own built like the one in [Your own tool](api.md#your-own-tool). The example [Pen pressure](https://kmk2t.github.io/path2draw/examples/pen-pressure/) does this in one short script: [its source](../../../demo/examples/pen-pressure/main.ts).

- The stroke is an ordinary shape of the drawing. Undo, the eraser, `moveTool`, `toSVG` and saving all work on it.
- `size` and the other options of `getStroke` are in drawing units. See the perfect-freehand README for what they do.
- `perfect-freehand` is a package of its own (MIT, about 2 kB gzipped): `pnpm add perfect-freehand`.

## Accessibility

A canvas is a picture to a screen reader: what is drawn on it cannot be read. path2draw has no UI, so the accessible parts of the page are yours to build, with ordinary HTML:

- **Name the canvas.** Give it `role="img"` and an `aria-label` that says what it is.
- **Use real buttons.** `<button>` elements for the tools, undo and clear can be reached and pressed with the keyboard without more code.
- **Offer the keyboard shortcuts** for undo and redo ([above](#undo-and-redo-from-the-keyboard)).
- **Say in text what changed.** An element with `role="status"` is read out when its text changes.

```html example=accessibility
<canvas
  id="board"
  role="img"
  aria-label="Drawing area. Draw with a mouse, a pen or a finger."
  style="width: 400px; aspect-ratio: 4 / 3; border: 1px solid #ccc"
></canvas>
<p id="status" role="status"></p>
```

```ts example=accessibility
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

// Say in text what the canvas shows only as pixels. A screen reader reads the status when it changes.
drawing.watch(() => {
  if (drawing.active) return; // not while a stroke is being drawn
  const count = drawing.paths.length;
  status.textContent = count === 0 ? "The drawing is empty." : `Shapes in the drawing: ${count}.`;
});
```

Drawing itself needs a pointer: path2draw has no way to draw with the keyboard. If the picture carries meaning that a person must not miss, ask for a description in text next to it.

# API reference

`path2draw` has one function to start, `draw(canvas, options?)` ([the first example](../../../README.md#just-drawing-with-your-own-ui)). It returns the _drawing_, an object with everything below. The tools are functions too (`penTool()`). You do not need to import any type.

This page is the guide. The exact signature and the doc comment of every name are in [docs/reference/](reference/README.md) ([`path2draw`](reference/path2draw.md), [`/ui`](reference/path2draw-ui.md)), which is made from the source.

- [Tools](#tools): what a press and drag do, the color and the width, your own tool
- [History](#history): undo, redo, clear, and keeping buttons in step
- [Shapes](#shapes): `add`, `paths`, `remove`, styles, and what a `Path2D` promises
- [Selection](#selection): the selected shape, and marking it your own way
- [Export and save](#export-and-save): SVG, PNG, and saved data
- [Errors](#errors)
- [Lifecycle](#lifecycle): the options of `draw`, what it does to the canvas, `destroy`
- [Zoom](#zoom)
- [Browsers](#browsers) and [Size](#size)

## Tools

A tool decides what a press and drag on the canvas do. Assign one to `drawing.tool` (setting it cancels a drag in progress); `null` means the canvas only displays.

```ts example=tools
import {
  draw,
  editTool,
  eraserTool,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
} from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600 });

drawing.tool = penTool(); // every option has a default: drawing.color, drawing.lineWidth wide
drawing.tool = penTool({ strokeStyle: "#111", lineWidth: 4, minDistance: 1 });
drawing.tool = shapeTool({ strokeStyle: "#36c", lineWidth: 2, minSize: 4 });
drawing.tool = shapeTool({ shape: "roundRect", strokeStyle: "#36c", lineWidth: 2, minSize: 4 }); // Shift: a square
drawing.tool = shapeTool({ shape: "ellipse", strokeStyle: "#36c", lineWidth: 2, minSize: 4 }); // Shift: a circle
drawing.tool = lineTool({ strokeStyle: "#36c", lineWidth: 2, lineCap: "round", minLength: 4 });
drawing.tool = polylineTool({ strokeStyle: "#36c", lineWidth: 2 }); // a line of straight pieces, a point for each click
drawing.tool = eraserTool({ radius: (event) => (event.pointerType === "touch" ? 16 : 8) });
drawing.tool = eraserTool({ part: true, radius: 8 }); // erases the part of a line it touches, not all of it
drawing.tool = moveTool({
  tolerance: 6,
  onSelect: (path) => console.log(path ? "picked a Path2D" : "picked nothing"),
});
drawing.tool = editTool({ color: "#e11d48" }); // select a shape and move its points
drawing.tool = null; // display only: presses do nothing
```

| Tool                                | Does                                                                 |
| ----------------------------------- | -------------------------------------------------------------------- |
| `penTool()`                         | A freehand line with round ends                                      |
| `lineTool()`                        | A straight line from the press to the release                        |
| `polylineTool()`                    | A line of straight pieces: each release adds a point to the line     |
| `shapeTool()`                       | A rectangle with the press and the release as opposite corners       |
| `shapeTool({ shape: "roundRect" })` | A rectangle with round corners (20% of the short side), same box     |
| `shapeTool({ shape: "ellipse" })`   | An ellipse that fits that box, as two `A` arcs of `Path2D.ellipse`   |
| `eraserTool()`                      | Removes every shape it touches                                       |
| `eraserTool({ part: true })`        | Erases the part of a line it touches and leaves the rest             |
| `moveTool()`                        | Selects the pressed shape and moves it; its corner handles resize it |
| `editTool()`                        | Selects the pressed shape and shows its points as handles to drag    |

One drag of any tool is one undo step. Every option has a default, so each tool works with no options, and you pass only the ones you want to change (`penTool({ lineWidth: 6 })`). The value a tool function returns is opaque: you only assign it to `drawing.tool`.

### `polylineTool`

`polylineTool(options)` takes the options of `lineTool` (`strokeStyle`, `lineWidth`, `lineCap`, `minLength`) and draws one `path` of absolute `M x y L x y …` that grows by a point on each release; `lineTool` is unchanged and still draws one piece for a drag.

- The first press and release (or drag) draws a line from the press to the release. A press and release at one place is a dot (`M x y L x y`); the next point replaces its second point. A drag shorter than `minLength` that goes away and comes back writes nothing.
- Every release after that adds the released point, not the pressed one, to the end of the same line, as one undo step. While the pointer is down, the line from the last point to the pointer is shown. A point nearer than `minLength` to the last one is not added. Undo takes the last point away, and the line goes on from the point before.
- The line ends when you press twice (the second press within 350 ms of the last release and within 12 CSS pixels of the last point; 24 for a finger), with no point added, or when your code calls `drawing.finishTool()` (for example on Enter or Escape). It is closed with `Z` when you release within 12 pixels (24 for a finger) of its first point once it has three points (and filled with `drawing.fill` when set), and then it ends too. The next press starts a new line.
- The line is found again in the scene on every press, so a new line starts instead when the shape was removed, was moved (it has a `transform`), or has anything but `M` and `L` in `d`.
- `editTool` moves, adds and removes the points of such a line and bends its parts (see below), and `eraserTool({ part: true })` cuts it.

### The color and the width

`drawing.color`, `drawing.fill` and `drawing.lineWidth` are the line color, the fill color and the width of the next shape that `penTool`, `lineTool`, `polylineTool` and `shapeTool` draw. Set them from your color picker; there is no need to make the tool again.

| Member      | Type             | Default  | Meaning                                                                                                                               |
| ----------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `color`     | string           | `"#000"` | The color of the next line. A value that is not a string throws `TypeError`                                                           |
| `fill`      | string \| `null` | `null`   | The fill color of the next `shapeTool` shape or closed `polylineTool` polygon, or `null` for no fill. Invalid type throws `TypeError` |
| `lineWidth` | number           | `2`      | The width of the next line. Not a finite number over 0: `RangeError`                                                                  |

Shapes already drawn keep their color, fill and width; setting these is no undo step and fires no `"change"`. A tool made with its own `strokeStyle`, `fillStyle` or `lineWidth` uses that instead. To recolor a shape that is already there, use [`update`](#changing-how-a-shape-is-painted).

### Tool options

| Option        | Tools                      | Type             | Default             | Meaning                                                   |
| ------------- | -------------------------- | ---------------- | ------------------- | --------------------------------------------------------- |
| `strokeStyle` | pen, line, polyline, shape | string           | `drawing.color`     | The line color                                            |
| `fillStyle`   | shape                      | string \| `null` | `drawing.fill`      | The fill color, or `null` for no fill                     |
| `lineWidth`   | pen, line, polyline, shape | number           | `drawing.lineWidth` | The line width. For `penTool`, a pen's pressure scales it |
| `minDistance` | pen                        | number           | `0.75`              | A point closer than this to the last one is skipped       |
| `lineCap`     | line, polyline             | string           | `"round"`           | The ends: `"butt"`, `"round"` or `"square"`               |
| `minLength`   | line, polyline             | number           | `2`                 | A shorter line (or next polyline segment) is dropped      |
| `shape`       | shape                      | string           | `"rect"`            | `"rect"`, `"roundRect"` or `"ellipse"`                    |
| `minSize`     | shape                      | number           | `2`                 | A shape smaller in both width and height is dropped       |
| `part`        | eraser                     | boolean          | `false`             | `true` erases only the part of a line it touches          |
| `radius`      | eraser                     | number, function | `8`                 | The reach. A function gets the press's `PointerEvent`     |
| `tolerance`   | move, edit                 | number, function | `4`                 | How far from a shape a press still picks it               |
| `onSelect`    | move, edit                 | function         | none                | Called with the picked `Path2D`, or `null`                |
| `frame`       | move                       | string, `false`  | `"#2563eb"`         | The color of the dashed frame; `false` draws none         |
| `resize`      | move                       | boolean          | `true`              | `false` leaves out the corner handles                     |
| `color`       | edit                       | string           | `"#2563eb"`         | The color of the handles and the frame                    |

`shapeTool` draws the shape its `shape` option names: `"rect"` (the default), `"roundRect"` or `"ellipse"`. Hold Shift while you drag for a square or a circle (the longer side, in the direction of the drag). A rounded rectangle is one closed `path` of four lines and four `A` arcs, `M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z`: the same call as `Path2D.roundRect`, with corners 20% of the short side (shorter sides shrink the corners, as `roundRect` does). An ellipse also snaps a box that is almost square (the short side is at least 92% of the long side) to a circle. An ellipse is one closed `path` of two `A` arcs, `M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z`: the same call as `Path2D.ellipse`, with no approximation. `editTool` gives them the 8 handles of a rectangle (see below); `eraserTool({ part: true })` cuts their outline like any curve.

The sizes are in drawing units. With a pressure-sensitive pen, the width of a pen line follows the average pressure of the line.

While the pointer is down, a pen line is a list of points. When it lifts, the line is written once as a `path` of `M x y` and relative `c` curves, fitted to what was drawn within a quarter of the line width and one CSS pixel (at least half a pixel). It has no `points` and no `pressures` after that, only its `lineWidth`, and nothing converts it again. One `undo()` removes it. A tap is `M x y l0.01 0`, a dot.

### Moving the points of a shape

`editTool()` selects the shape you press, draws a dashed frame around it and shows its points as round handles. Drag a handle to move that point, drag the shape itself to move all of it, and press on nothing to clear the selection. Each drag is one undo step, written when the pointer is released. Double-click a handle to remove that point, or the line to add one.

```ts example=edit
import { draw, editTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: editTool(),
});

drawing.add("M100 300L300 150L500 300", { strokeStyle: "#111", lineWidth: 6 });
const triangle = drawing.add("M550 150L700 150L625 280Z", { fillStyle: "#f08c00" });

// The tool selects the shape that is pressed. Your code can select one too.
drawing.select(triangle);

// "select" fires when drawing.selected changes: the Path2D of the selected shape, or null.
drawing.addEventListener("select", () => {
  console.log(drawing.selected ? "a shape is selected" : "nothing is selected");
});
```

- **A pen line** drawn with this version is a path of curves (`M x y` and relative `c`), and each point where two curves meet is a handle. Drag one and the point moves with the two control points beside it, by the same amount. Only the two curves on either side of it change; every other number in `d` stays as it was, however many points you move, and nothing converts the line or thins out its points. A line of points saved by an earlier version (a `stroke`) stays a line of the same points: nothing converts it, thins out its points or smooths it again. Its handles are the points that keep its shape, 40 at most, chosen when you select it, and they stay the same points while the line keeps its number of points, however you drag them. Drag a handle and the points between the handles before and after it follow, less the farther they are along the line from it; those two handles and every point beyond them stay. A line of points at one place (a tap) has no handles. One `undo()` brings every point back.
- **A shape of curves or of straight lines** (a Bézier curve, a polygon or a line from `add`, a line from `polylineTool` or `lineTool`: `M`, `L`, `C`, `Q` and `Z`, but not a rectangle) has a handle on each point where its parts meet, like a pen line. An edit writes `d` again as `M x y` and relative `c`, `l`, `q` and `z` with two decimals (a `Q` that a drag changes becomes a `c`; the other `Q` parts stay `q`); a line saved as absolute `L` with 3 decimals becomes relative `l`, and no number of a part the drag did not touch moves by more than that rounding (0.005). In a closed shape whose last point is the first point, that point is one handle and both ends move. The side that `Z` draws back to the first point is a part too: it can be chosen, bent and given a point, and it stays closed.
- **Control points and bending (a pen line or a shape of curves or straight lines).** Press a point of the selected shape, with the mouse or a finger, and it is filled with the color; the parts on both sides of it are chosen, and their control points (up to 4) show as small filled circles joined to the point by thin lines, with the chosen parts drawn over in the color. Press the line of the selected shape and let go without moving, and the nearest part is chosen (the first press only selects the shape). Press on nothing, or on another shape, and the choice is gone.
  - Drag a control point to move it. If the point it belongs to is smooth (the control point on the other side points the opposite way, within 10°), that one turns to stay in line, and keeps its length; at a corner it stays.
  - Drag a chosen part to bend it: the spot you pressed follows the pointer, and the part's two control points move to make it so. A smooth point at either end turns the control point beside it to stay in line. A straight part (`l`) becomes a `c` when it is bent. Drag a line that is not chosen and the whole shape moves, as before.
  - When more than one fits in the grab range, the nearest control point or point is taken, a control point first at the same distance; the chosen part's line only when none is in range. Only the parts a drag touches change in `d`, and no point of the line moves when a control point is dragged. A straight part has no control points until it is bent; a rectangle has none and is not bent.
  - A line of points saved by an earlier version has no control points, but its parts (from a handle to the next) are chosen and bent the same way: the spot you pressed follows the pointer, the points of the part move by `sin(π·s/S) / sin(π·f/S)` of the drag (`s` is how far along the part a point is, `S` the length of the part, `f` the spot, kept between 1/6 and 5/6 of `S`), and the two handles at its ends stay.
- **A rectangle** (from `shapeTool`, or `M L L L Z` with its sides parallel to the axes) has 8 handles: one on each corner and one in the middle of each side. The opposite corner or side stays. Drag past it and the rectangle turns over. It stays a rectangle, at least 2 units wide and high. A side handle shows only on a side 44 pixels long or more.
- **An ellipse** (from `shapeTool({ shape: "ellipse" })`, or `M A A Z`: two arcs of the same radii, no rotation, from the left to the right of its box) **and a rounded rectangle** (from `shapeTool({ shape: "roundRect" })`, or `M L A L A L A L A Z`: four arcs of one radius, no rotation, sides parallel to the axes) have the same 8 handles as a rectangle, on the box around the shape, with the same rules: the opposite corner or side stays, a drag past it turns the shape over, at least 2 units wide and high, side handles only on a side 44 pixels long or more. The shape is written again from the new box, the same call as the tool makes (3 decimals): an ellipse stays an ellipse, and a rounded rectangle keeps the radius it had (smaller only when a side gets shorter than twice the radius). There are no handles on the arcs; a double click adds no point.
- **The radius of a rounded rectangle.** A rounded rectangle also has a radius handle: a diamond on the center of its top-left corner (at least 16 pixels in from the corner, so it is apart from the corner handle; at most in the middle of the box). It shows when both sides are 44 pixels long or more. Drag it toward the middle of the box for rounder corners, or out toward the corner for sharper ones: the radius changes by the drag along the diagonal (the average of the drag across and down), the four corners alike, and the box stays where it is. The radius is at most half the shorter side (the ends are then round) and at least 1 unit, so the shape stays a rounded rectangle and keeps its handle; it does not become a rectangle. One drag is one undo step. An ellipse, a rectangle and any other shape have no radius handle.
- **Any other shape with an arc** (an ellipse turned, a single arc, corners of different radii) has no handles. It has the frame, and you can move it.
- **Adding and removing points.** Double-click or double-tap the selected shape: on a handle, that point is removed; on the line, a point is added there, and you can drag it at once. This works on a pen line and any other shape of curves or straight lines with one part (one `M`) and on a line of points saved by an earlier version, not on a rectangle. The line is split where you pressed, so its shape does not change, and the new point is the chosen one (its control points show); removing a point joins the two parts beside it into one `c` that keeps the direction of the two outer control points and is fitted to the line that was there (two straight parts become one straight part), and at the end of an open line the part goes. No other part changes in `d`. An open line keeps at least 2 points and a closed shape 3. A line of points saved by an earlier version gets a new point at the nearest spot of the line it draws, between the two points there, and the new point is a handle (with the pressure of the point before it); on a handle, the points between the handles before and after it are removed, that handle with them, and their pressures too. An open line of points keeps at least 2 handles. The two presses count as a double click when they are at most 350 ms and 12 pixels apart (24 for touch).
- **The sizes are in CSS pixels**, the same however large the canvas is shown. A handle or a control point is grabbed within 12 pixels of its center, and a chosen part by its line (22 for touch). A control point is 3.5 pixels in radius. A shape starts to move after 4 pixels (8 for touch), so a tap only selects.
- **The shape gets a new `Path2D`** when one of its points moves, is added or is removed ([What a `Path2D` promises](#what-a-path2d-promises)). `drawing.selected` is always the current one, and `onSelect` is called again with it.

### Erasing a part of a line

`eraserTool({ part: true })` cuts a line where it touches it. It works on pen lines and on outlines made of straight lines, curves and arcs (`M`, `L`, `C`, `Q`, `A` and `Z`: a rectangle, a rounded rectangle or an ellipse from `shapeTool`, a polyline or a Bézier curve you added):

- A line erased in the middle becomes two shapes, each with a `Path2D` of its own. The first part keeps the place of the line in `paths`, and the others go just above it. A closed outline becomes an open line.
- A curve is cut where the circle of the eraser meets it, and what is left draws the same curve as before. A part with a curve is written as `M x y` and then relative `c`, `l` and `z` commands with two decimals (a `Q` becomes a `c`); a part of straight lines only is written as `M`, `L` and `Z`, as before.
- An arc is cut as cubic curves of the same arc (one for each eighth of a turn or less), so what is left of a rounded rectangle or an ellipse is written with `c`.
- A fill is never erased. A filled shape keeps its fill whole, without its line, and what is left of its outline goes just above it as shapes without a fill. A shape with only a fill is left as it is (`eraserTool` removes it).
- One drag is one undo step, and `undo()` brings back the one shape, with the `Path2D` it had.
- A pen line drawn with this version is cut like any curve. What is left of a line of points saved by an earlier version is saved as points about one unit apart, with its width and without the pressures. A dashed line starts its dashes again at each cut.

### Your own tool

A tool of your own is ordinary pointer code. Set `drawing.tool = null` so that no built-in tool reacts, listen to the canvas, show a draft with `drawing.preview`, and finish with `drawing.add`.

```ts example=custom-tool
import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

// Drag to draw a circle around the press point.
const style = { strokeStyle: "#111", lineWidth: 2 };
let start: DOMPoint | null = null;

const circleTo = (from: DOMPoint, event: PointerEvent) => (path: CanvasPath) => {
  const { x, y } = drawing.pointOf(event);
  path.arc(from.x, from.y, Math.hypot(x - from.x, y - from.y), 0, Math.PI * 2);
};

canvas.addEventListener("pointerdown", (event) => {
  start = drawing.pointOf(event);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (start) drawing.preview(circleTo(start, event), style); // shown, not yet in the drawing
});
canvas.addEventListener("pointerup", (event) => {
  if (!start) return;
  drawing.add(circleTo(start, event), style); // one undo step; clears the preview
  start = null;
});
```

`preview(shape, style?)` shows one shape on top without adding it: it is not in `paths`, is not an undo step and does not fire `"change"`. The next `preview`, `add`, `preview(null)` or `cancel()` replaces it.

## History

A page with a canvas and five buttons. Most recipes use this page: a canvas with the id `board`.

```html example=quick-start
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>path2draw</title>
  </head>
  <body>
    <canvas id="board" style="width: 400px; aspect-ratio: 4 / 3; border: 1px solid #ccc"></canvas>
    <p>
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

```ts example=quick-start
import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: "#111",
  lineWidth: 4,
  tool: penTool(),
});

button("pen").addEventListener("click", () => {
  drawing.tool = penTool();
});
button("eraser").addEventListener("click", () => {
  drawing.tool = eraserTool({ radius: 8 });
});
button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
button("clear").addEventListener("click", () => drawing.clear());

// Runs now and after every change: the buttons are disabled when they would do nothing.
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = drawing.paths.length === 0;
});
```

The script imports an ESM-only, browser-only package and is TypeScript, so run it with a bundler or a dev server such as [Vite](https://vite.dev) (`pnpm add -D vite && pnpm vite`, `npm i -D vite && npx vite`, or `bun add -d vite && bunx vite`) in the folder of the two files. To try it without a bundler, import `https://kmk2t.github.io/path2draw/path2draw.js` directly in a `<script type="module">` ([Install](install.md)).

| Member               | Meaning                                                                       |
| -------------------- | ----------------------------------------------------------------------------- |
| `undo()`, `redo()`   | Undo or redo one step. Nothing to undo or redo: nothing happens               |
| `canUndo`, `canRedo` | Whether there is a step to undo or redo                                       |
| `clear()`            | Removes every shape as one undo step. Nothing on an empty drawing             |
| `watch(listener)`    | Calls `listener` now and after every change. Returns a function that stops it |
| `"change"` event     | A plain `Event` after the drawing changed. Not for a preview                  |

- **One step.** One drag, `add`, `remove`, `clear`, `update` and `reorder` are each one undo step. 200 steps are kept; change it with the `historyLimit` option. Undo brings back what Clear removed.
- **`watch`** is the `"change"` event plus one call at the start, so the buttons are right from the first moment, with nothing to add to the HTML.
- **Redraws.** The canvas is redrawn at most once per animation frame, so right after `undo()` call `drawing.redraw()` if you read pixels at once.

## Shapes

The state of the drawing is the list of its `Path2D` objects, `drawing.paths`, bottom to top. A `Path2D` is also the handle you pass back to `remove` and the other methods. `add` takes SVG path data or a function that draws, and returns the `Path2D` it made.

```ts example=paths
import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

// Add a shape. The argument is SVG path data (a string) or a function that draws on a CanvasPath.
// A Path2D object is not accepted. What you get back is the Path2D that add created.
const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
  strokeStyle: "#c33",
  lineWidth: 3,
});

// Every shape is a Path2D, bottom to top.
drawing.paths; // [triangle, circle]

// A Path2D is the outline only. Ask the drawing how the shape is painted and where it is now.
drawing.get(circle)?.style; // { strokeStyle: "#c33", lineWidth: 3 }
drawing.get(circle)?.transform; // a DOMMatrix: the identity until the shape is moved

// Find and remove: the Path2D is the handle.
canvas.addEventListener("dblclick", (event) => {
  const { x, y } = drawing.pointOf(event); // a DOMPoint in drawing coordinates
  const hit = drawing.pathAt(x, y); // the topmost Path2D there, or undefined
  if (hit) drawing.remove(hit); // one undo step
});

drawing.remove(triangle); // true
drawing.remove(triangle); // false: it is not in the drawing any more
drawing.undo(); // the triangle is back

drawing.clear(); // removes every shape, as one undo step
drawing.undo(); // both are back, as the same Path2D objects
drawing.paths.includes(circle); // true
```

A method that takes a `Path2D` returns `false` or `undefined` for one that is not in the drawing, and does nothing. Two methods read and change a shape: `get(path)` gives everything the drawing has for it, and `update(path, changes)` changes any of it as one undo step.

| Member                     | Meaning                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `paths`                    | `readonly Path2D[]`, bottom to top                                                               |
| `add(shape, style?)`       | Adds a shape on top from SVG path data or a function that draws. Returns its new `Path2D`        |
| `remove(path)`             | Removes that shape                                                                               |
| `pathAt(x, y, tolerance?)` | The topmost `Path2D` at a point in drawing coordinates, or `undefined`                           |
| `pointOf(event)`           | A `DOMPoint` in drawing coordinates for `{ clientX, clientY }` (a mouse, pointer or touch event) |
| `get(path)`                | `{ d, style, transform, bounds, hidden, locked }` of that shape, as copies                       |
| `update(path, changes)`    | Changes `style`, `transform`, `hidden`, `locked` or `shape`. Returns its `Path2D`                |
| `reorder(path, index)`     | Moves that shape to `index` in `paths`; `0` is the bottom                                        |
| `preview(shape, style?)`   | Shows one shape without adding it; `preview(null)` clears it                                     |

- **The shape.** `shape` is SVG path data (a string with absolute or relative commands) or a function that draws on a `CanvasPath`, the path methods that `Path2D` and a canvas context share (`moveTo`, `lineTo`, `arc`, `bezierCurveTo`, …). A `Path2D` object is not a shape: `add` throws `TypeError` for anything that is not a string or a function.
- **The style** has the property names of `CanvasRenderingContext2D`: `fillStyle`, `fillRule`, `strokeStyle`, `lineWidth`, `lineCap`, `lineJoin`, `miterLimit`, `lineDash`, `lineDashOffset`, `globalAlpha`. A shape with neither `fillStyle` nor `strokeStyle` draws nothing and cannot be hit.
- **`pathAt`** uses the platform's `isPointInPath` and `isPointInStroke`, with each shape's own style and transform. A line is hit within half its `lineWidth` plus `tolerance` (default `4`); a filled shape inside it.
- **`get(path)`** gives `d` (the SVG path data of the shape as the canvas shows it, with 2 decimals at most), `style` (a copy of how it is painted, a `PathStyle`), `transform` (where it is now: a new `DOMMatrix`, the identity until it is moved), `bounds` (the bounding box of the shape as the canvas shows it, in drawing units, with `transform` applied: a new `DOMRectReadOnly`, or `null` if the shape has no drawing commands; it follows the curve itself and leaves out the width of the line, so a vertical line has a `width` of 0), and `hidden` and `locked`.
- **`update(path, changes)`** changes what `changes` names, as one undo step, and returns the `Path2D` the shape has now. `style` is laid over the shape's style (`undefined` removes a property). `transform` moves and resizes: a `DOMMatrix` or `{ a, d, e, f }` with `a === d > 0`; anything else throws `RangeError`, and the line width scales with the shape. `hidden` and `locked` hide and lock. `shape` (as for `add`) gives new geometry and a new `Path2D`: it keeps the place, the style and the flags, a move or a resize is cleared (the scale goes into `lineWidth`), and a line of points (saved by an earlier version) becomes a path.
- **Hidden and locked.** A hidden shape is not drawn or exported; a locked one is drawn. Neither is picked by `pathAt`, touched by a tool or selected. Both stay in `paths` and in saved data.

### What a `Path2D` promises

A shape keeps its `Path2D` for as long as its geometry is the same: moving it, resizing it or changing its style keeps it, and `undo()` and `redo()` bring a shape back with the `Path2D` it had. When the geometry changes (`editTool` moves a point, `update` with a `shape`), the old `Path2D` leaves `drawing.paths` and a new one enters. `drawing.paths` is the same array object until the drawing changes. A line that a tool is still drawing is not in `paths` until the drag ends.

### Changing how a shape is painted

`drawing.update(path, { style })` changes the color or the width of a shape that is already there. `style` is laid over the style the shape has: the properties it names are replaced, the others stay. To recolor the shape the user picked, see [the recipe](recipes.md#change-the-color-of-the-selected-shape).

```ts example=restyle
import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

const circle = drawing.add((path) => path.arc(400, 300, 100, 0, Math.PI * 2), {
  fillStyle: "#36c",
  strokeStyle: "#111",
  lineWidth: 4,
});

// update lays the style you give over the style the shape has; its other properties stay.
drawing.update(circle, { style: { fillStyle: "#c33", lineWidth: 12 } }); // circle, the same Path2D
drawing.get(circle)?.style; // { fillStyle: "#c33", strokeStyle: "#111", lineWidth: 12 }

// To build the new value from the old one, read it with get.
const { lineWidth = 1 } = drawing.get(circle)?.style ?? {};
drawing.update(circle, { style: { lineWidth: lineWidth + 8 } }); // 20 now

// undefined takes a property away: the circle is not filled any more.
drawing.update(circle, { style: { fillStyle: undefined } });
drawing.undo(); // each update is one undo step: the fill is back

// The shape did not change, so it is the same Path2D, in the same place in paths.
drawing.paths[0] === circle; // true
```

A style the shape already has does nothing: no undo step, no `"change"`. A style that `add` would reject throws the same error and changes nothing. On a pen line, a `lineWidth` you give replaces the width that the pressure made.

### A style in a variable

A style written straight into `add(shape, { … })` needs no type. A style kept in a variable does: TypeScript widens `lineCap: "round"` to `string`, and `add` rejects it. Give the variable the type `PathStyle`, or check the literal with `satisfies`:

```ts example=path-style
import { draw, type PathStyle } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

const dashed: PathStyle = { strokeStyle: "#111", lineWidth: 4, lineCap: "round", lineDash: [8, 8] };
const filled = { fillStyle: "#c33", fillRule: "evenodd" } satisfies PathStyle;

drawing.add("M100 100L700 100", dashed);
drawing.add("M100 200L300 200L200 400Z", filled);
```

## Selection

The selection belongs to the drawing, not to the tool. `moveTool` and `editTool` select the shape that is pressed, and your code can select one with `drawing.select(path)`. The selection stays when you change the tool.

| Member           | Meaning                                                                            |
| ---------------- | ---------------------------------------------------------------------------------- |
| `selected`       | The `Path2D` the selected shape has now, or `null`                                 |
| `select(path)`   | Selects that shape, or nothing with `null`. No undo step, no `"change"`            |
| `"select"` event | A plain `Event` after `selected` changed, also to a new `Path2D` of the same shape |

`selected` becomes `null` when the shape is removed, hidden or locked. `select` returns `false` for a shape that is not in the drawing, hidden or locked. `moveTool` and `editTool` draw a dashed frame around the selected shape; with another tool, or none, nothing marks it.

### Using a `Path2D` on your own context

A `Path2D` holds the outline of a shape as it was added. It does not change when the shape is moved, so ask the drawing for the rest: `drawing.get(path)` has `transform`, where the shape is now, and `style`, how it is painted. Apply the transform before you draw or hit-test the `Path2D`: `ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)`, then `ctx.stroke(path)`.

This outlines the selected shape in its own way, in place of the frame of `moveTool`. `afterDraw` runs after every redraw, so the outline follows the shape while it is dragged:

```ts example=selection
import { draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
let selected: Path2D | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool({ frame: false }), // selects the shape that is pressed; no frame of its own
  // Outline the selected shape. The context is in drawing coordinates.
  // afterDraw first runs inside draw, before `drawing` has its value, so it reads `selected`.
  afterDraw(ctx) {
    if (!selected) return;
    const shape = drawing.get(selected);
    if (!shape) return; // the shape is not in the drawing any more
    const m = shape.transform; // where the shape is now; it follows a drag
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.strokeStyle = "#f60";
    ctx.lineWidth = (shape.style.lineWidth ?? 0) + 8;
    ctx.stroke(selected);
  },
});

// drawing.selected is the Path2D of the selected shape, or null. "select" fires when it changes.
drawing.addEventListener("select", () => {
  selected = drawing.selected;
});

drawing.add("M100 100L300 100L300 250L100 250Z", { fillStyle: "#36c" });
drawing.add((path) => path.arc(550, 400, 80, 0, Math.PI * 2), {
  strokeStyle: "#111",
  lineWidth: 6,
});
```

## Export and save

```ts example=export
import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const output = document.querySelector<HTMLPreElement>("#svg")!;
const link = document.querySelector<HTMLAnchorElement>("#download")!;

const drawing = draw(canvas, { width: 800, height: 600 });

// SVG text. It does not need a DOM, so it is the same on any page.
const svg: string = drawing.toSVG();
output.textContent = svg;

// An image Blob: PNG unless you say otherwise. `scale` multiplies the size in pixels.
const png: Blob = await drawing.toBlob();
const jpeg: Blob = await drawing.toBlob({ type: "image/jpeg", quality: 0.9, scale: 2 });

link.href = URL.createObjectURL(png);
link.dataset.jpegSize = String(jpeg.size);
```

| Member             | Meaning                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `toSVG(options?)`  | The drawing as SVG text. `precision`: the decimals, 0 to 20 (default 6)                     |
| `toBlob(options?)` | The drawing as an image `Blob`: `type`, `quality`, `scale` and `beforeDraw`. PNG by default |
| `toJSON()`         | The drawing as plain data, to start from again with the `data` option                       |

`toBlob` follows `canvas.toBlob`; a type the browser cannot make gives a PNG. An SVG or an image cannot be loaded back into a drawing. To edit a drawing again later, save it as JSON.

### Saved data

`JSON.stringify(drawing)` gives the drawing as text (it calls `toJSON()`), and the `data` option starts a drawing from it. This keeps the drawing in `localStorage`:

```ts example=save
import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const saved = localStorage.getItem("drawing");

// Start from what the last visit saved. On the first visit, start blank.
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  data: saved === null ? undefined : JSON.parse(saved),
  tool: penTool({ strokeStyle: "#111", lineWidth: 4 }),
});

// Save after every change. JSON.stringify calls drawing.toJSON().
drawing.addEventListener("change", () => {
  if (drawing.active) return; // a stroke is still being drawn: it is saved when it ends
  localStorage.setItem("drawing", JSON.stringify(drawing));
});
```

- **What is in it.** The size, the background and every shape, each with its style, its place and its flags. Not in it: the undo history, a line still being drawn, and the preview. A loaded drawing starts with nothing to undo, and uses its own size and background, not `width`, `height` and `background`.
- **It is plain JSON** with a `schema` number, the number of the format (`1` for now). Keep it wherever text goes: `localStorage`, a file, a database.
- **Saved data stays readable.** What this version saves, every later version reads. When the format changes, `schema` goes up and the older numbers are still read. An older version is not promised to read data from a newer one.
- **Do not build or edit it yourself.** Get it from `toJSON()` and pass it back as `data`. Its type, `DrawingData`, names only `schema`; `JSON.parse(text) as DrawingData` is a safe cast, because `draw` checks the value.
- **Data you do not trust** can be passed in. `draw` checks all of it before it touches the canvas, and throws if something is wrong ([Errors](#errors)). Loading runs no code and puts no string of the data into the page. It does not limit the size, so limit the length of the text yourself where that matters.
- **Another drawing on the same canvas.** `data` is an option of `draw`: call `destroy()` and attach again.

## Errors

`add`, `preview`, `update` and `draw` throw `ValidationError` when path data, a style or saved `data` is invalid, and write nothing. Its `issues` are `readonly ValidationIssue[]`, each with `path`, `message`, optional machine-readable `code` (such as `"invalid_path"`, `"invalid_type"`, `"out_of_range"`, `"invalid_value"`, `"unknown_property"`), and 0-based `offset` for SVG path syntax errors. `isValidationError(error)` narrows `unknown` to `ValidationError` even across multiple copies of the package.

```ts example=errors
import { draw, isValidationError } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600 });

try {
  drawing.add("M 0 0 L x"); // not valid path data
} catch (error) {
  if (!isValidationError(error)) throw error;
  const [issue] = error.issues; // typed: readonly ValidationIssue[]
  console.log(issue?.path, issue?.code, issue?.offset, issue?.message); // "d", "invalid_path", 8, why
}
console.log(drawing.paths.length); // 0: nothing was written
```

| When                                                                                                                                                              | Throws                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Invalid path data or style                                                                                                                                        | `ValidationError`, and nothing is written  |
| `data` that is not a saved drawing                                                                                                                                | `ValidationError`, and nothing is attached |
| Wrong argument or option type (`add`, `preview`, `draw`, tool factories including `shapeTool({ shape })`, `zoomGestures`, setters like `drawing.fit`)             | `TypeError`                                |
| No `width` or `height`, no `data`, and a canvas with no CSS size                                                                                                  | `TypeError`                                |
| Numeric or length option out of range (`width`, `height`, `lineWidth`, `color`, `fill`, `historyLimit`, `maxPixelRatio`, `maxZoom`, `zoomGestures`, tool options) | `RangeError`                               |
| Non-number or non-finite numbers passed to `drawing.zoom`, `drawing.zoomAt`, or `drawing.panBy`                                                                   | `TypeError` (type) or `RangeError` (NaN/∞) |
| `update` with a `transform` that rotates, skews, flips or stretches                                                                                               | `RangeError`                               |

For `data`, the `path` of each issue says where the problem is: `"schema"`, `"shapes.<id>.style.lineWidth"`, or `""` for a value that is not an object at all. The canvas is as it was, so you can catch the error and attach a blank drawing instead.

## Lifecycle

### `draw(canvas, options?)`

| Option          | Type             | Default                 | Meaning                                                                       |
| --------------- | ---------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `width`         | number           | the canvas's CSS width  | The width of a blank drawing, in drawing units                                |
| `height`        | number           | the canvas's CSS height | The height of a blank drawing, in drawing units                               |
| `background`    | string           | none (transparent)      | A CSS color behind the shapes (up to 200 chars), also in `toSVG` and `toBlob` |
| `data`          | `DrawingData`    | none                    | A saved drawing to start from; its size and background win                    |
| `tool`          | `Tool`           | `null`                  | The tool for the next press                                                   |
| `color`         | string           | `"#000"`                | The first `drawing.color`                                                     |
| `fill`          | string \| `null` | `null`                  | The first `drawing.fill`                                                      |
| `lineWidth`     | number           | `2`                     | The first `drawing.lineWidth`                                                 |
| `zoom`          | `ZoomGestures`   | none                    | `zoomGestures()` to zoom and scroll by hand ([Zoom](#zoom))                   |
| `maxZoom`       | number           | `8`                     | The largest zoom allowed (≥ 1; defaults to `zoomGestures({ max })` if larger) |
| `fit`           | string or object | `"contain"`             | `"width"` or `{ width }` for a drawing that scrolls ([Zoom](#zoom))           |
| `historyLimit`  | number           | `200`                   | The undo steps kept (integer ≥ 0)                                             |
| `maxPixelRatio` | number           | `3`                     | The largest `devicePixelRatio` used for the bitmap (> 0)                      |
| `beforeDraw`    | function         | none                    | `(ctx) => …` before the shapes, in drawing coordinates                        |
| `afterDraw`     | function         | none                    | `(ctx) => …` after every redraw, in drawing coordinates                       |

### What it does to the canvas

- The canvas needs a CSS size. The bitmap is that size times `devicePixelRatio` (at most `maxPixelRatio`), and follows it when it changes. Give it the aspect ratio of the drawing; a different one stretches the drawing, with one `console.warn`. With `fit: "width"` any aspect ratio is fine.
- A `border` or `padding` is fine: the bitmap and the pointer follow the content box.
- A canvas with no CSS size gets the size it is shown at in `style.width` and `style.height`.
- It sets `touch-action: none` on the canvas, so a finger draws instead of scrolling.
- It follows one pointer at a time (for a mouse, the main button) and captures it for the drag.
- `destroy()` takes all of this back.

| Member            | Meaning                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `width`, `height` | The size of the drawing                                                                    |
| `active`          | `true` while a drag is in progress                                                         |
| `cancel()`        | Cancels the drag in progress. Nothing of it stays, also not in the history                 |
| `finishTool()`    | Ends the multi-step shape the current tool is building (`polylineTool`); returns `boolean` |
| `redraw()`        | Redraws now. Needed only when what `beforeDraw` or `afterDraw` reads changed               |
| `destroy()`       | Removes the listeners and observers. Do this before you drop the canvas                    |

## Zoom

`zoomGestures()` zooms and scrolls by hand, for the `zoom` option. A page that does not import it does not carry its code.

```ts example=zoom
import { draw, penTool, zoomGestures } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
  zoom: zoomGestures(),
});

document.querySelector("#zoom-in")!.addEventListener("click", () => {
  drawing.zoom *= 1.25;
});
document.querySelector("#fit")!.addEventListener("click", () => {
  drawing.zoom = 1;
});
```

| Input                             | What it does                                                           |
| --------------------------------- | ---------------------------------------------------------------------- |
| Ctrl or ⌘ + wheel, trackpad pinch | Zooms around the pointer                                               |
| Wheel, Shift + wheel              | Scrolls the view. When it shows all of the drawing, scrolls the page   |
| Space + drag, middle-button drag  | Scrolls the view, while the pointer is over the canvas or it has focus |
| Two fingers                       | Pinch to zoom, move to scroll                                          |
| Two fingers on the selected shape | Under `moveTool` or `editTool`: pinch to resize the shape              |

| Member or option        | Meaning                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `zoom`                  | From `1` (the drawing as it fits) to `maxZoom` (default `8`). Only the view: not saved/exported         |
| `maxZoom`               | Largest zoom allowed (option of `draw` and read-only on `Drawing`). Default `8`                         |
| `fit`                   | `"contain"` (the whole drawing), `"width"` (its width), or `{ width }` (a fixed width in drawing units) |
| `zoomAt(zoom, x, y)`    | Zooms so that the drawing point (`x`, `y`) stays in its place on the canvas                             |
| `panBy(dx, dy)`         | Scrolls the view by CSS pixels. It never goes outside the drawing                                       |
| `"zoom"` event          | After `zoom`, `fit` or the scrolled place changed                                                       |
| `max`                   | Of `zoomGestures`: the largest zoom of the gestures. Default `drawing.maxZoom`                          |
| `pinchResizesSelection` | Of `zoomGestures`: `false` makes two fingers always zoom. Default `true`                                |

A long drawing, such as a screenshot of a whole page, is a thin strip when all of it fits the canvas. With `fit: "width"`, zoom 1 is the width of the drawing across the canvas, at the same scale down, so the canvas can be the size of the screen and the drawing scrolls up and down (`panBy`, and the wheel and two fingers of `zoomGestures`). A drawing shorter than the canvas sits at the top, with nothing below it. `drawing.fit` changes it at any time: the shapes, the undo history and the zoom stay. For example `draw(canvas, { width: 1280, height: 5000, fit: "width", zoom: zoomGestures() })`, then `drawing.panBy(0, 400)` shows 400 CSS pixels further down.

With `fit: { width: 1000 }`, zoom 1 shows 1000 drawing units across the canvas, at the same scale vertically. The canvas can have any aspect ratio. A drawing that extends beyond the view scrolls on that axis. A smaller drawing sits at the left or top, with empty space beyond it. The width must be finite and greater than zero. `"width"` has the same effect as `{ width: drawing.width }`.

To draw on a picture, paint it in `beforeDraw`: it runs on every redraw after the background and before the shapes, with the same zoom and scroll as the shapes, so the picture and the lines stay together. `beforeDraw(ctx) { ctx.drawImage(picture, 0, 0, 800, 600) }` covers an 800 × 600 drawing. It is on the screen only, like `afterDraw`: `toJSON`, `toSVG` and `toBlob` have the lines only. To have the picture in the image too, pass the same function to `toBlob`: `drawing.toBlob({ beforeDraw })` calls it after the background and before the shapes, as the screen does, with the context in drawing units. The app does this for you with [`backgroundImage`](ui.md#draw-on-a-picture).

## Browsers

The tests run in current Chromium, Firefox and WebKit (through Playwright) on every change: all of them in Chromium, and the tests of pointer input, the size of the canvas and the UI (focus, keyboard, CSS, accessibility) in Firefox and WebKit too. The oldest versions with everything the library needs are **Chrome 98, Edge 98, Firefox 94 and Safari 15.4** (iOS 15.4), from MDN's compatibility data, not from tests on them. The package is ES2023 code, not transpiled for older browsers.

Where the browser has them, `PointerEvent.getCoalescedEvents()` gives a line every point between two frames (Safari from 18.2), and `OffscreenCanvas` is used for `toBlob` and hit testing. The tests send pen and touch events in desktop browsers, so try your page on the devices you support ([Phones and tablets](recipes.md#phones-and-tablets)).

path2draw needs a browser (`Path2D`, `PointerEvent`, `ResizeObserver`, `canvas`); it has no entry for a server. Importing `path2draw` or `path2draw/ui` at module top level does not touch browser globals, so SSR frameworks can import them safely as long as `draw`, `mountDrawingApp` and `openDrawingAppDialog` are only called on the client ([SSR framework guide](../../../demo/examples/react/README.md)).

## Size

`bun run size` bundles small pages with Vite, minified, and measures them. CI fails when a page that imports only `path2draw` has any code or CSS of `path2draw/ui`, and when the gzip of a page is over 100 kB; it warns over 30 kB (70 kB for a page of `path2draw/ui`).

<!-- generated:size-pages -->

| Page                                                   | Minified | Gzip  |
| ------------------------------------------------------ | -------- | ----- |
| `draw`, `penTool`, `eraserTool`                        | 55 kB    | 21 kB |
| All seven tools                                        | 74 kB    | 28 kB |
| `mountDrawingApp` of `path2draw/ui`, with its CSS      | 193 kB   | 65 kB |
| `openDrawingAppDialog` of `path2draw/ui`, with its CSS | 199 kB   | 66 kB |

<!-- /generated:size-pages -->

The numbers are made from the code by `bun run docs`. 1 kB is 1000 bytes. Each tool is a function of its own, so a page carries only the tools it imports:

<!-- generated:size-tools -->

| Tool           | Added to                                        | Gzip    |
| -------------- | ----------------------------------------------- | ------- |
| `lineTool`     | the pen and the eraser                          | +0.3 kB |
| `polylineTool` | the pen and the eraser                          | +0.7 kB |
| `zoomGestures` | the pen and the eraser                          | +1.6 kB |
| `editTool`     | the pen, the eraser, `moveTool` and `shapeTool` | +4.5 kB |

<!-- /generated:size-tools -->

A tool with an option that picks what it does carries all of it: `eraserTool` has the part eraser whether `part` is used or not, and `shapeTool` has its three shapes. The app picks its tools by name, so all nine are always in it.

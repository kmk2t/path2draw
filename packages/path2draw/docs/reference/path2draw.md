# `path2draw`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export.
Every shape is a standard `Path2D`.

`draw(canvas, options)` returns the drawing. `penTool`, `lineTool`, `polylineTool`,
`shapeTool`, `eraserTool`, `moveTool` and `editTool` make the tools you assign to
`drawing.tool`. No type has to be imported to use them. The whole drawing app is in
`path2draw/ui`.

```ts
import { … } from "path2draw";
```

| Functions | |
| --- | --- |
| [`draw`](#draw) | Makes `canvas` a drawing surface. |
| [`editTool`](#edittool) | Selects the shape that is pressed and shows its points as handles; drag a handle to move that point, or drag the shape to move all of it. |
| [`eraserTool`](#erasertool) | Removes every shape it touches (the whole shape, not a part of it), as one undo step when the pointer is released. |
| [`isValidationError`](#isvalidationerror) | `true` if `error` is a [`ValidationError`](#validationerror) thrown by `drawing.add`, `drawing.preview`, `drawing.update` or `draw` for invalid path data, an invalid style, or `data` that is not a saved drawing. |
| [`lineTool`](#linetool) | Adds a straight line from the press point to the release point. |
| [`moveTool`](#movetool) | Picks the topmost shape under the pointer and moves it. |
| [`penTool`](#pentool) | Draws a freehand line with round ends. |
| [`polylineTool`](#polylinetool) | Draws a line of straight pieces, one point at a time. |
| [`shapeTool`](#shapetool) | Adds a shape that fits the box with the press point and the release point as opposite corners. |
| [`zoomGestures`](#zoomgestures) | Zooming and scrolling by hand, for the `zoom` option of `draw`. |

| Types | |
| --- | --- |
| [`Drawing`](#drawing) | What `draw` returns. |
| [`DrawingData`](#drawingdata) | A saved drawing. |
| [`DrawOptions`](#drawoptions) | What `draw` takes besides the canvas. |
| [`EditToolOptions`](#edittooloptions) | What `editTool` takes. |
| [`EraserToolOptions`](#erasertooloptions) | What `eraserTool` takes. |
| [`LineToolOptions`](#linetooloptions) | What `lineTool` takes. |
| [`MoveToolOptions`](#movetooloptions) | What `moveTool` takes. |
| [`PathInfo`](#pathinfo) | What [`Drawing.get`](#drawingget) returns for a shape in the drawing. |
| [`PathStyle`](#pathstyle) | How a shape is painted. |
| [`PathUpdate`](#pathupdate) | What [`Drawing.update`](#drawingupdate) takes to change a shape. |
| [`PenToolOptions`](#pentooloptions) | What `penTool` takes. |
| [`ShapeInput`](#shapeinput) | SVG path data such as `"M0 0L10 10"`, or a function that draws on a `CanvasPath`. |
| [`ShapeToolOptions`](#shapetooloptions) | What `shapeTool` takes. |
| [`ToBlobOptions`](#tobloboptions) | What [`Drawing.toBlob`](#drawingtoblob) takes. |
| [`Tool`](#tool) | A tool for `drawing.tool`. |
| [`ToSVGOptions`](#tosvgoptions) | What [`Drawing.toSVG`](#drawingtosvg) takes. |
| [`ValidationError`](#validationerror) | Thrown by `drawing.add`, `drawing.preview`, `drawing.update` and `draw` when path data, a style or saved drawing data fails validation. |
| [`ValidationIssue`](#validationissue) | One problem found during validation. |
| [`ZoomGestures`](#zoomgestures) | Gestures that zoom and scroll the view, for the `zoom` option of `draw`. |
| [`ZoomGesturesOptions`](#zoomgesturesoptions) | What `zoomGestures` takes. |

## Functions

### `draw`

```ts
function draw(canvas: HTMLCanvasElement, options?: DrawOptions): Drawing;
```

**Examples:** [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Makes `canvas` a drawing surface: it shows the drawing and runs `options.tool` on pointer input.
The drawing starts blank, `width` × `height` drawing units (by default the canvas's CSS size
when it is attached), or from `options.data`, a drawing saved with `toJSON()` (it has its own
size and background, so `width`, `height` and `background` are not used then).
It sizes the canvas bitmap to the CSS size times the device pixel ratio (a canvas without a CSS
size is fixed at the size it is shown at when attached, until `destroy()`), warns once if the
shown aspect ratio differs from the drawing's, and redraws (at most once per frame) when the
drawing changes or a preview is set. The returned drawing fires a `"change"` event after each
change; a preview does not fire it.

**Throws:**

- `TypeError` if `width` or `height` is left out, there is no `data`, and the canvas
  has no CSS size (it is not in the document, or it is hidden), or if any option has the wrong type
- `RangeError` if `width`, `height`, `background`, `color`, `fill`, `lineWidth`,
  `historyLimit`, `maxPixelRatio` or `maxZoom` is out of range
- [`ValidationError`](#validationerror) if `data` is not a saved drawing. Its `issues` say what is wrong,
  and where. Nothing has been done to the canvas then
- `Error` if `canvas` already has an active drawing (call [`Drawing.destroy`](#drawingdestroy) first)

### `editTool`

```ts
function editTool(options?: EditToolOptions): Tool;
```

Selects the shape that is pressed and shows its points as handles; drag a handle to move that
point, or drag the shape to move all of it. Each drag is one undo step, written on release.

- A pen line and any other shape of curves or straight lines (a `path` of `M L C Q Z` that is not
 a rectangle): each point where two parts meet is a handle. Drag it and it moves with the
 control points beside it, by the same amount, and only the two parts next to it change; every
 other number in `d` stays as it was, within the rounding to two decimals (a `Q` that is
 touched becomes a `C`). It is written as `M` and relative `c`, `l`, `q` and `z` with two
 decimals. A closed shape whose last point is its first has one handle there, and both move;
 the side that `Z` closes is a part like the others. There is no conversion of the line,
 whatever the number of edits.
 Press a point and it is filled with the color, and the control points of the two parts beside
 it (up to 4) show as small filled circles joined to it by thin lines, with those parts drawn
 over in the color. Press the line of the selected shape and let go without moving, and the
 nearest part is chosen. A press on nothing or on another shape clears the choice. Drag a
 control point to move it; at a smooth point (the control point on the other side points the
 opposite way, within 10°) the other one turns to stay in line and keeps its length. Drag a
 chosen part to bend it, so that the spot you pressed follows the pointer (a `l` becomes a
 `c`), and a smooth point at either end turns the control point beside it. A drag on a line
 that is not chosen moves the whole shape. Only the parts a drag touches change in `d`.
- A pen stroke saved by an earlier version (points): it stays a stroke of the same points; no
 point is dropped and the line is not smoothed again. The points that keep its shape are the
 handles (40 at most), chosen when it is selected, and they stay the same handles while the
 stroke keeps its number of points. Drag a handle and the points between the handles before
 and after it move with it, less the farther they are along the line from it; those two
 handles and the points beyond them stay. A part between two handles is chosen as on a curve,
 and a drag on it bends it: the spot you pressed follows the pointer, the points of the part
 move by `sin(π·s/S) / sin(π·f/S)` (`s` along the part from its start, `S` its length, `f` the
 spot, kept within 1/6 and 5/6 of `S`), and its two handles stay. It has no control points.
 A stroke of one point, or of points all at one place (a tap), has no handles.
- A rectangle (`M L L L Z` with its sides parallel to the axes): 8 handles, the corners and the
 middles of the sides. The opposite corner or side stays, and a drag past it turns the
 rectangle over. It stays a rectangle, at least 2 units wide and high. The side handles show
 only on sides that are 44 CSS pixels long or more.
- An ellipse (`M A A Z`, two arcs of the same radii, no rotation) and a rounded rectangle
 (`M L A L A L A L A Z`, four arcs of the same radius, no rotation, sides parallel to the axes),
 as `shapeTool({ shape: "ellipse" })` and `shapeTool({ shape: "roundRect" })` write them: the same 8 handles as a rectangle, on the box
 around the shape, with the same rules (the opposite side stays, a drag past it turns the shape
 over, at least 2 units, side handles only on sides of 44 CSS pixels or more). The shape is
 written again from the new box in the same form: an ellipse stays an ellipse, and a rounded
 rectangle keeps the radius it had (smaller only when a side is shorter than twice the
 radius). There are no handles on the points of the arcs.
 A rounded rectangle also has a radius handle, a diamond on the center of its top-left corner
 (at least 16 CSS pixels in from the corner, at most in the middle of the box), when both its
 sides are 44 CSS pixels long or more. Drag it toward the middle of the box for rounder corners,
 or out for sharper ones: the radius changes by the drag along the diagonal (the average of the
 drag across and down), the four corners alike, and the box stays. The radius is at most half
 the shorter side and at least 1, so the shape stays a rounded rectangle.
- Any other shape with an arc in it (an ellipse turned, a single arc, corners of different radii)
 has no handles. It can be moved.

Two presses in a row, a double click or a double tap, add or remove a point of the selected
shape: on a handle they remove that point, and on the line between two handles they add one
there. This is for a pen line and any other shape of curves or straight lines with one part (one
`M`) and for a pen stroke saved by an earlier version, not for a rectangle. On a path, a point
added is where the line was pressed: the part is split there, so the shape does not change, and
the new point is chosen (its control points show). A point removed joins the two parts beside
it into one `c`, which keeps the direction of the two outer control points and is fitted to the
line that was there (two straight parts become one straight part); at the end of an open line
the part is removed, and no other part changes in `d`. An open line keeps 2 points at least and a
closed shape 3. A pen stroke gets a point at the nearest spot of the line it draws, between the
two points there, and that point is a handle (it has the pressure of the point before it); on
a handle, the points between the handles before and after it go, that handle with them, and
the pressures of those points too. The two presses count as one when they are within 350 ms
and 12 CSS pixels (24 for touch) of each other and the shape was selected before the first of
them. Each point added or removed is one undo step, written when the second press is released.

The selected shape has a dashed frame around it, as with `moveTool`. Moving a point gives the
shape a new `Path2D`; `drawing.selected` is the current one. A press on nothing clears the
selection. The handles are 5 CSS pixels in radius and are grabbed within 12 pixels (22 for
touch), whatever the size the canvas is shown at.

**Throws:** `TypeError` or `RangeError` if an option is invalid

### `eraserTool`

```ts
function eraserTool(options?: EraserToolOptions): Tool;
```

**Examples:** [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts))

Removes every shape it touches (the whole shape, not a part of it), as one undo step when the
pointer is released. Without options its radius is 8 drawing units.

With `part: true` it erases only the part of a line it touches: a line of straight segments,
curves or arcs is cut in two where it is touched (a pen line, a rounded rectangle and an
ellipse too), and the rest stays. A fill is never erased: a filled shape loses only the touched
part of its outline, and a shape with only a fill is left as it is.

**Throws:** `TypeError` or `RangeError` if `part` or `radius` is invalid

### `isValidationError`

```ts
function isValidationError(error: unknown): error is ValidationError;
```

`true` if `error` is a [`ValidationError`](#validationerror) thrown by `drawing.add`, `drawing.preview`,
`drawing.update` or `draw` for invalid path data, an invalid style, or `data` that is not a
saved drawing. It narrows the type so that `error.issues` (including `path`, `message`, `code`
and `offset`) can be read without a cast, even across multiple copies of the package.

### `lineTool`

```ts
function lineTool(options?: LineToolOptions): Tool;
```

Adds a straight line from the press point to the release point.
Without options it draws in `drawing.color` and `drawing.lineWidth`, read when each line
starts, with round ends.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `moveTool`

```ts
function moveTool(options?: MoveToolOptions): Tool;
```

**Examples:** [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Picks the topmost shape under the pointer and moves it. The move is one undo step, written on
release. The shape keeps its `Path2D`; the `transform` of `drawing.get` tells where it is now.
The picked shape is the selected one (`drawing.selected`), and has a dashed frame around it.

The selected shape has a square handle at each corner of its frame. Dragging one resizes the
shape with the opposite corner in place, keeping its proportions; the line width grows and
shrinks with it. It is one undo step, written on release, and the shape stays at least 4 CSS
pixels on screen. The handles are 8 CSS pixels and are grabbed within 12 (22 for touch); on a
shape smaller than 24 pixels they sit outside the frame, so that the shape can still be moved.

**Throws:** `TypeError` or `RangeError` if an option is invalid

### `penTool`

```ts
function penTool(options?: PenToolOptions): Tool;
```

**Examples:** [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Draws a freehand line with round ends. When the pointer is released, the line is written as a
`path` of relative `c` curves, fitted to what was drawn within a quarter of the line width and one
pixel. With a pressure-sensitive pen, the line width follows the average pressure of the line.
Without options it draws in `drawing.color` and `drawing.lineWidth`, read when each line starts.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth` or `minDistance` is invalid

### `polylineTool`

```ts
function polylineTool(options?: LineToolOptions): Tool;
```

Draws a line of straight pieces, one point at a time. The first release makes the line (a press
and release in the same place makes a dot); each release after it adds the released point to the
end of the same `path`, as one undo step. It takes the same options as `lineTool`.

The line ends when you press twice (within 350 ms) at its last point, when you release at its
first point (the line is closed with `Z`, once it has three points, and filled with `drawing.fill`
when set), or when [`Drawing.finishTool`](#drawingfinishtool) is called. The next press then starts a new line.
A new line also starts when the shape is gone, has been moved, or is not made of `M` and `L` any
more. The line is written as absolute `M x y L x y …` path data.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `shapeTool`

```ts
function shapeTool(options?: ShapeToolOptions): Tool;
```

Adds a shape that fits the box with the press point and the release point as opposite corners:
a rectangle (`shape: "rect"`, the default), a rectangle with rounded corners (`"roundRect"`) or
an ellipse (`"ellipse"`). Without other options it draws the outline in `drawing.color` and
`drawing.lineWidth`, and fills with `drawing.fill` when set, read when each shape starts. Hold
Shift for a square or a circle.

- A rounded rectangle is written as a closed path of four lines and four `A` arcs, the same
 call as `Path2D.roundRect`:
 `M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z`.
 The corners are 20% of the shorter side.
- An ellipse is written as a closed path of two `A` arcs, with no calculation of its own:
 `M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z`. A box that is almost square (the short side
 is at least 92% of the long side) also becomes a circle.

**Throws:**

- `TypeError` if `shape` is not one of the three, or if an option has the wrong type
- `RangeError` if `strokeStyle`, `fillStyle`, `lineWidth` or `minSize` is out of range

### `zoomGestures`

```ts
function zoomGestures(options?: ZoomGesturesOptions): ZoomGestures;
```

**Examples:** [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Zooming and scrolling by hand, for the `zoom` option of `draw`:
`draw(canvas, { zoom: zoomGestures() })`.

- Ctrl or ⌘ + wheel, and a pinch on a trackpad, zoom in and out around the pointer.
- While the view shows part of the drawing (zoomed in, or the drawing extends beyond the canvas
 with `fit: "width"` or `fit: { width }`), the wheel scrolls the view (Shift + wheel sideways).
 Otherwise the wheel scrolls the page as usual.
- Dragging with the middle button, or with Space held down, scrolls the view. Space is taken
 only while the pointer is over the canvas or the canvas has focus.
- Two fingers pinch to zoom and move to scroll. A line the first finger started is cancelled,
 so nothing of it stays. A pen draws as usual.
- Under `moveTool` or `editTool`, two fingers inside the frame of the selected shape resize
 the shape instead (see `pinchResizesSelection`).

Without them `drawing.zoom`, `zoomAt` and `panBy` still work, and the page has none of this code.

**Throws:**

- `TypeError` if `max` is not a number or `pinchResizesSelection` is not a boolean
- `RangeError` if `max` is not a finite number of at least 1

## Types

### `Drawing`

```ts
interface Drawing extends EventTarget { … }
```

What `draw` returns: the drawing on one canvas. Its state is `paths`, a list of
`Path2D`; the other members change it, read it, undo it and export it.
It is an `EventTarget` that fires `"change"` after each change.

#### `Drawing.active`

```ts
readonly active: boolean;
```

`true` while a drag is in progress

#### `Drawing.add`

```ts
add(shape: ShapeInput, style?: PathStyle): Path2D;
```

Adds a shape on top, as one undo step, and clears the preview.

| Parameter | |
| --- | --- |
| `shape` | What to draw: SVG path data, or a function that draws on the `CanvasPath` it is given (see [`ShapeInput`](#shapeinput)). A `Path2D` object cannot be passed in. |
| `style` | Canvas property names (`fillStyle`, `strokeStyle`, `lineWidth`, …). |

**Returns:** The `Path2D` that `add` creates for the shape. It is in `paths`, and it is the same
object that `remove` and `pathAt` use.

**Throws:**

- An error that `isValidationError` recognizes (its `name` is `"ValidationError"`), and
  writes nothing, if the path data or the style is invalid.
- `TypeError` if `shape` is neither a string nor a function

#### `Drawing.addEventListener`

```ts
addEventListener(type: "change", listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: "select", listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: "zoom", listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
```

`"change"` is a plain `Event`, fired after the drawing changed (a tool, `add`, `remove`,
`update`, `reorder`, `clear`, `undo`, `redo`). A preview does not fire it

`"select"` is a plain `Event`, fired after `selected` changed: another shape was selected, the
selection was cleared, the selected shape was removed, or it got another `Path2D` (its points
were edited, or `undo()` or `redo()` changed them back). Read `drawing.selected` in the listener

`"zoom"` is a plain `Event`, fired after `zoom`, `fit` or the scrolled place of the view changed

The `addEventListener` of `EventTarget`, for any other event type

#### `Drawing.cancel`

```ts
cancel(): void;
```

Cancels the drag in progress and clears the preview. Nothing the drag did stays in the drawing or in the undo history

#### `Drawing.canRedo`

```ts
readonly canRedo: boolean;
```

`true` if there is something to redo

#### `Drawing.canUndo`

```ts
readonly canUndo: boolean;
```

`true` if there is something to undo

#### `Drawing.clear`

```ts
clear(): void;
```

Removes every shape, as one undo step: one `undo()` brings them all back, with the same
`Path2D` objects. It first cancels a drag in progress and clears the preview. The size and
the background stay. Does nothing (no undo step, no `"change"` event) if the drawing is empty

#### `Drawing.color`

```ts
color: string;
```

The color of the next line (a CSS color) that `penTool`, `lineTool`, `polylineTool` and
`shapeTool` draw, unless the tool was made with its own `strokeStyle`. Default `"#000"`. The
line being drawn and the shapes already drawn keep their color, and setting it makes no undo
step and no `"change"` event. To recolor a shape, use [`Drawing.update`](#drawingupdate).

**Throws:**

- `TypeError` when set to something that is not a string
- `RangeError` when the string is longer than 200 characters

#### `Drawing.destroy`

```ts
destroy(): void;
```

Removes the listeners and observers. After `destroy()`, setters and mutating methods are no-ops and no `"change"`, `"select"` or `"zoom"` events fire

#### `Drawing.fill`

```ts
fill: string | null;
```

The fill color (a CSS color) of the next shape that `shapeTool` (unless made with its own
`fillStyle`) and closed `polylineTool` polygons draw, or `null` for no fill. Default `null`.
Shapes already drawn and shapes being drawn keep their fill, and setting it makes no undo
step and no `"change"` event. To recolor a shape, use [`Drawing.update`](#drawingupdate).

**Throws:**

- `TypeError` when set to something that is neither a string nor `null`
- `RangeError` when set to a string longer than 200 characters

#### `Drawing.finishTool`

```ts
finishTool(): boolean;
```

Finishes the multi-step shape the current tool is building (for example, ends the open line of
`polylineTool` so the next press starts a new line). Writes nothing; what was drawn is already
in the drawing.

**Returns:** `true` if the tool had a shape in progress to finish, `false` otherwise

#### `Drawing.fit`

```ts
fit: "contain" | "width" | {
    readonly width: number;
  };
```

How the drawing fits the canvas at zoom 1.

- `"contain"` (the default): the whole drawing fills the canvas. Give the canvas the aspect
 ratio of the drawing, or it looks stretched (`draw` warns once).
- `{ width }`: the canvas shows this many drawing units across, with the same scale in both
 directions. Scroll any part that extends beyond the canvas with `panBy` (or the wheel and two
 fingers of `zoomGestures`). A smaller drawing sits at the left or top on that axis, with
 nothing drawn outside it.
- `"width"`: shorthand for `{ width: drawing.width }`. Use it for a long page, such as a
 full-page screenshot, on a canvas of the size of the screen.

It is only the view, like [`Drawing.zoom`](#drawingzoom): setting it keeps the zoom and the shapes,
clamps the scroll position, and fires a `"zoom"` event if the fit changed. The getter keeps the
form used to set it, and setting another object with the same width leaves the view as it is.

**Throws:**

- `TypeError` for another fit or a non-numeric width
- `RangeError` for a width that is not finite and greater than zero

#### `Drawing.get`

```ts
get(path: Path2D): PathInfo | undefined;
```

What the drawing has for a shape, read in one call.

- `d`: its SVG path data as the canvas shows it: a move or a resize is in the numbers, and a
 pen stroke gives the curve it is drawn with. Numbers have at most 2 decimals and the commands
 are absolute (`M`, `L`, `Q`, `C`, `A`, `Z`), so the text can differ from what `add` was
 given. Every shape has one now; a kind of shape that has none may be added later, so handle
 `undefined`.
- `style`: how it is painted: the style it was added with (a tool's style for a shape a tool
 made), with the changes of `update`.
- `transform`: where it is now: the transform the drawing applies to its `Path2D` when it
 paints it. The identity until the shape is moved; while `moveTool` drags the shape, it is
 the transform the canvas shows. Apply it when you use the `Path2D` yourself, for example
 `ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)` before `ctx.stroke(path)` or
 `ctx.isPointInPath(path, x, y)`.
- `hidden` and `locked`: its flags (see [`Drawing.update`](#drawingupdate)).

| Parameter | |
| --- | --- |
| `path` | The `Path2D` of the shape, from `paths`, `add` or `pathAt`. |

**Returns:** A new object on every call, with a copy of the style and a new `DOMMatrix` (changing
them does not change the shape), or `undefined` if `path` is not in the drawing

#### `Drawing.height`

```ts
readonly height: number;
```

The height of the drawing, in drawing units

#### `Drawing.lineWidth`

```ts
lineWidth: number;
```

The width of the next line, in drawing units. It works like [`Drawing.color`](#drawingcolor), with the
tool's own `lineWidth` instead of `strokeStyle`. Default 2.

**Throws:**

- `TypeError` when set to something that is not a number
- `RangeError` when set to something that is not a finite number greater than 0

#### `Drawing.maxZoom`

```ts
readonly maxZoom: number;
```

The largest zoom `drawing.zoom` and `drawing.zoomAt` allow. Default 8

#### `Drawing.panBy`

```ts
panBy(dx: number, dy: number): void;
```

Scrolls the view by CSS pixels, as `window.scrollBy` does: a positive `dx` shows more of the
right side. It stops at the edges of the drawing. At zoom 1, it scrolls on any axis where the
drawing extends beyond the view set by [`Drawing.fit`](#drawingfit).

**Throws:**

- `TypeError` if `dx` or `dy` is not a number
- `RangeError` if `dx` or `dy` is not a finite number

#### `Drawing.pathAt`

```ts
pathAt(x: number, y: number, tolerance?: number): Path2D | undefined;
```

The topmost shape at a point in the drawing's coordinates, or `undefined`. `tolerance` defaults to 4

#### `Drawing.paths`

```ts
readonly paths: readonly Path2D[];
```

The shapes as `Path2D`, bottom to top. The same array object until the drawing changes.
A shape keeps its `Path2D` while its geometry is the same (moving and restyling keep it),
so a `Path2D` holds the outline as it was added: read where the shape is now with
[`Drawing.get`](#drawingget), which also tells how it is painted.
A stroke that a tool is still drawing is not in it until the drag ends

#### `Drawing.pointOf`

```ts
pointOf(event: Readonly<{
    clientX: number;
    clientY: number;
  }>): DOMPoint;
```

Converts viewport coordinates (such as a `MouseEvent`, `PointerEvent`, `Touch`, or `{ clientX, clientY }`) to a point in the drawing's coordinates, through the zoom

#### `Drawing.preview`

```ts
preview(shape: ShapeInput, style?: PathStyle): void;
preview(shape: null): void;
```

Shows one shape on top without adding it (no `paths`, no undo step, no `"change"` event).
The next `preview`, `add`, `preview(null)` or `cancel()` replaces it.

| Parameter | |
| --- | --- |
| `shape` | What to draw, as for [`Drawing.add`](#drawingadd) (see [`ShapeInput`](#shapeinput)). A `Path2D` object cannot be passed in. `null` clears the preview. |
| `style` | Canvas property names, as for [`Drawing.add`](#drawingadd). |

**Returns:** Nothing: a preview is not a shape, so there is no `Path2D` to return.

**Throws:**

- An error that `isValidationError` recognizes, for invalid path data or style.
- `TypeError` if `shape` is neither a string, a function nor `null`

Clears the preview. Does nothing if there is none

#### `Drawing.redo`

```ts
redo(): void;
```

Redoes the last undone step. Does nothing if there is nothing to redo

#### `Drawing.redraw`

```ts
redraw(): void;
```

Redraws now. Needed only when something `beforeDraw` or `afterDraw` reads has changed

#### `Drawing.remove`

```ts
remove(path: Path2D): boolean;
```

Removes the shape of `path`, as one undo step. Returns `false` if it is not in the drawing

#### `Drawing.removeEventListener`

```ts
removeEventListener(type: "change", listener: (event: Event) => void, options?: boolean | EventListenerOptions): void;
removeEventListener(type: "select", listener: (event: Event) => void, options?: boolean | EventListenerOptions): void;
removeEventListener(type: "zoom", listener: (event: Event) => void, options?: boolean | EventListenerOptions): void;
removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
```

Removes a `"change"` listener added with [`Drawing.addEventListener`](#drawingaddeventlistener)

Removes a `"select"` listener added with [`Drawing.addEventListener`](#drawingaddeventlistener)

Removes a `"zoom"` listener added with [`Drawing.addEventListener`](#drawingaddeventlistener)

The `removeEventListener` of `EventTarget`, for any other event type

#### `Drawing.reorder`

```ts
reorder(path: Path2D, index: number): boolean;
```

Moves a shape to another place in `paths`, as one undo step. The shape keeps its `Path2D`.
If it is already there, nothing happens: no undo step and no `"change"` event.

| Parameter | |
| --- | --- |
| `path` | The `Path2D` of the shape, from `paths`, `add` or `pathAt`. |
| `index` | Where it goes in `paths`: `0` is the bottom, `paths.length - 1` the top. A number out of that range goes to the nearest end. |

**Returns:** `true` if the shape is in the drawing (also when it did not have to move), `false` if it is not

#### `Drawing.select`

```ts
select(path: Path2D | null): boolean;
```

Selects a shape, or nothing with `null`. Nothing is written: no undo step and no `"change"`
event. A `"select"` event fires if `selected` changed.

| Parameter | |
| --- | --- |
| `path` | The `Path2D` of the shape, from `paths`, `add` or `pathAt`, or `null`. |

**Returns:** `false`, and the selection stays as it was, if `path` is not in the drawing, or if
its shape is hidden or locked

#### `Drawing.selected`

```ts
readonly selected: Path2D | null;
```

The selected shape, as the `Path2D` it has now, or `null`. `moveTool` and `editTool` select
the shape that is pressed, and [`Drawing.select`](#drawingselect) selects one from your code.

Read it when you need it instead of keeping the `Path2D`: when `editTool` moves, adds or
removes a point of the shape, the shape gets a new `Path2D` (and `undo()` gives it the old one
back), and `selected` is always the one that is in `paths`. It is `null` once the shape is
removed (`remove`, `clear`, an undo of its `add`). Changing the tool keeps the selection

#### `Drawing.toBlob`

```ts
toBlob(options?: ToBlobOptions): Promise<Blob>;
```

The drawing as an image. PNG unless `options.type` says otherwise.

| Parameter | |
| --- | --- |
| `options` | The names follow `canvas.toBlob`. `type`: the image format (a MIME type; default `"image/png"`; a format the browser cannot produce falls back to PNG). `quality`: 0 to 1, for lossy formats such as JPEG and WebP. `scale`: the pixel scale factor (default 1); the image is the drawing's width and height × `scale` pixels. `beforeDraw`: called after the background and before the shapes, as on the screen. |

#### `Drawing.toJSON`

```ts
toJSON(): DrawingData;
```

The drawing as plain data, for saving: the size, the background and the shapes in `paths`.
A stroke that a tool is still drawing, the preview and the undo history are not in it.
`JSON.stringify(drawing)` calls this, so that one call gives the text to keep. To continue
from it, pass it as the `data` option of `draw`.

**Returns:** A new value on every call. It shares nothing with the drawing

#### `Drawing.tool`

```ts
tool: Tool | null;
```

The current tool. Setting it cancels a drag that is in progress

#### `Drawing.toSVG`

```ts
toSVG(options?: ToSVGOptions): string;
```

The drawing as an SVG string.

| Parameter | |
| --- | --- |
| `options` | `precision`: the number of decimal places for numbers (0 to 20, default 6); path data is written as is, without rounding. |

#### `Drawing.undo`

```ts
undo(): void;
```

Undoes the last step. Does nothing if there is nothing to undo

#### `Drawing.update`

```ts
update(path: Path2D, changes: PathUpdate): Path2D | undefined;
```

Changes a shape, as one undo step. Only what `changes` names changes, and if the shape
already is as asked, nothing happens: no undo step and no `"change"` event.

- `style` is laid over the style the shape has: the properties it names are replaced and the
 others stay (a pen stroke keeps its `lineCap` and `lineJoin` when you change only its
 `strokeStyle`). A property set to `undefined` is removed, so `{ style: { fillStyle:
 undefined } }` takes the fill away. A `lineWidth` replaces the width the pen pressure made.
- `transform` moves and resizes the shape: it replaces where the shape is drawn (the
 `transform` of [`Drawing.get`](#drawingget)). It is a scale, the same across and down, and a move:
 `{ a: 2, d: 2, e: 10, f: 0 }` or `new DOMMatrix().translate(10, 0).scale(2)`; `b` and `c`
 are 0. The line width grows and shrinks with the shape.
- `hidden` and `locked` hide or lock the shape, or show or unlock it. A hidden shape is not
 drawn and is not in `toSVG` and `toBlob`. A locked shape is drawn. Neither is found by
 `pathAt`, touched by a tool (an eraser goes over it) or selected by [`Drawing.select`](#drawingselect);
 if the selected shape gets hidden or locked, the selection is cleared. Both stay in `paths`
 and in `toJSON`, and `remove` and `clear` still remove them.
- `shape` gives the shape new geometry: SVG path data, or a function that draws on the
 `CanvasPath` it is given (see [`ShapeInput`](#shapeinput)). The shape keeps its place in `paths`, its
 style and its flags, and gets a new `Path2D` (returned; `selected` follows it, with a
 `"select"` event). Its move or resize is cleared, since `shape` says where it is drawn; a
 resized shape keeps its look, because the scale is multiplied into its `lineWidth` and
 `lineDash`. A pen stroke becomes a path: its pressure is gone. `undo()` gives back the old
 shape with its old `Path2D`. Path data that is the `d` of [`Drawing.get`](#drawingget) (or, for an
 unmoved path, the path data it has) changes nothing. With `shape`, the `style` and the
 `transform` of the same call apply to the new geometry.

Without `shape`, the geometry does not change, so the shape keeps its place in `paths` and
its `Path2D`.

| Parameter | |
| --- | --- |
| `path` | The `Path2D` of the shape, from `paths`, `add` or `pathAt`. |
| `changes` | What to change: any of `style`, `transform`, `hidden`, `locked` and `shape`. |

**Returns:** The `Path2D` the shape has now: `path` itself, or a new one when `shape` changed the
geometry. `undefined`, with nothing written, if `path` is not in the drawing (or, with
`shape`, if its shape has no path data)

**Throws:**

- An error that `isValidationError` recognizes, and writes nothing, if a property of
  `style` is unknown or a value is out of range, or if the path data of `shape` is invalid (its
  message says at which character and why, and `issues` has the same)
- `RangeError`, and writes nothing, for a `transform` that is not finite, or that flips,
  skews, rotates or stretches the shape
- `TypeError` if `shape` is neither a string nor a function

#### `Drawing.watch`

```ts
watch(listener: () => void): () => void;
```

Calls `listener` now, and again after every change to the drawing (the same moments as the `"change"` event).
Use it to keep your UI in step with the drawing, for example the `disabled` state of an Undo button.
Returns a function that stops the calls

#### `Drawing.width`

```ts
readonly width: number;
```

The width of the drawing, in drawing units

#### `Drawing.zoom`

```ts
zoom: number;
```

How much the canvas is zoomed in: 1 (the default) uses the scale of [`Drawing.fit`](#drawingfit),
up to [`Drawing.maxZoom`](#drawingmaxzoom) (8 by default). A finite number out of that
range goes to the nearest end. Setting it zooms around the middle of the view.
It is only the view: it is not in `toJSON`, `toSVG` or `toBlob`, and makes no undo step and
no `"change"` event (a `"zoom"` event instead). Lines keep their width in drawing units, so
they look thicker zoomed in.

**Throws:**

- `TypeError` when set to something that is not a number
- `RangeError` when set to `NaN` or an infinite number

#### `Drawing.zoomAt`

```ts
zoomAt(zoom: number, x: number, y: number): void;
```

Zooms so that the drawing point (`x`, `y`) stays at the same place on the canvas, as far as
the view can go: it never shows anything outside the drawing.

**Throws:**

- `TypeError` if `zoom`, `x` or `y` is not a number
- `RangeError` if `zoom`, `x` or `y` is not a finite number

### `DrawingData`

```ts
interface DrawingData { … }
```

**Examples:** [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](../../../../demo/examples/open-in-dialog/main.ts)), [react](../../../../demo/examples/react/DrawingApp.tsx), [save-and-restore](https://kmk2t.github.io/path2draw/examples/save-and-restore/) ([source](../../../../demo/examples/save-and-restore/main.ts))

A saved drawing: what `drawing.toJSON()` returns, and what the `data` option of `draw`
takes. It is plain JSON (`JSON.stringify` and `JSON.parse` keep all of it) and holds the size,
the background and every shape. It does not hold the undo history.

Use it as an opaque value: get it from `toJSON()`, keep it, and pass it back as `data`. Do not
build or edit one yourself; more may be added inside it. Only `schema` is part of this type.

Data saved by one version of path2draw is read by every later version: when the format changes,
`schema` goes up, and the older numbers are still read.

| Member | Type | |
| --- | --- | --- |
| `schema` | `number` | The number of the format the data is in. `1` for now |

### `DrawOptions`

```ts
interface DrawOptions { … }
```

What `draw` takes besides the canvas.

#### `DrawOptions.afterDraw`

```ts
afterDraw?(ctx: CanvasRenderingContext2D): void;
```

Called after each redraw with a context in drawing coordinates. Use it for overlays such as an
eraser cursor or a selection outline. Only the canvas shows it; it is not in `toJSON`, `toSVG`
or `toBlob`

#### `DrawOptions.background`

```ts
background?: string;
```

A CSS color painted behind the shapes, also in `toSVG` and `toBlob`. Default: none (transparent)

#### `DrawOptions.beforeDraw`

```ts
beforeDraw?(ctx: CanvasRenderingContext2D): void;
```

Called on each redraw after the background and before the shapes, with a context in drawing
coordinates (zoomed and scrolled with the shapes). Use it to put a picture under the lines:
`ctx.drawImage(image, 0, 0, drawing.width, drawing.height)`. Only the canvas shows it; it is
not in `toJSON`, `toSVG` or `toBlob` (pass it to `toBlob` too to have it in the image)

#### `DrawOptions.color`

```ts
color?: string;
```

The color of the next line, as for [`Drawing.color`](#drawingcolor). Default `"#000"`

#### `DrawOptions.data`

```ts
data?: DrawingData | undefined;
```

A saved drawing to start from: what `toJSON()` returned, usually after `JSON.stringify` and
`JSON.parse`. The saved drawing has its own size and background, so `width`, `height` and
`background` are not used when `data` is given. `undefined` is the same as leaving it out: the
drawing starts blank. The undo history starts empty.

The value is checked before anything is done to the canvas, and it is copied, so changing it
afterwards does not change the drawing. Because of the check, a cast is safe when your parser
returns `unknown`: `JSON.parse(text) as DrawingData`. Any other value, `null` included, makes
`draw` throw the error that `isValidationError` recognizes

#### `DrawOptions.fill`

```ts
fill?: string | null;
```

The fill color of the next shape, as for [`Drawing.fill`](#drawingfill). Default `null` (no fill)

#### `DrawOptions.fit`

```ts
fit?: "contain" | "width" | {
    readonly width: number;
  };
```

How the drawing fits the canvas at zoom 1, as for [`Drawing.fit`](#drawingfit). Default `"contain"`

#### `DrawOptions.height`

```ts
height?: number;
```

The height of the drawing, in drawing units. Default: the canvas's CSS height when it is attached

#### `DrawOptions.historyLimit`

```ts
historyLimit?: number;
```

The number of undo steps kept. Default 200

#### `DrawOptions.lineWidth`

```ts
lineWidth?: number;
```

The width of the next line, as for [`Drawing.lineWidth`](#drawinglinewidth). Default 2

#### `DrawOptions.maxPixelRatio`

```ts
maxPixelRatio?: number;
```

Upper limit for `devicePixelRatio` when sizing the canvas bitmap (a positive finite number). Default 3

#### `DrawOptions.maxZoom`

```ts
maxZoom?: number;
```

The largest zoom `drawing.zoom` and `drawing.zoomAt` allow (a finite number of at least 1).
Default 8, or `zoomGestures({ max })` if that is larger and `maxZoom` is omitted

#### `DrawOptions.tool`

```ts
tool?: Tool | null;
```

The tool that handles the next press. `null` (the default) means the canvas only displays

#### `DrawOptions.width`

```ts
width?: number;
```

The width of the drawing, in drawing units. The drawing starts blank, unless `data` is given.
Default: the canvas's CSS width (its content box, in CSS px) when it is attached

#### `DrawOptions.zoom`

```ts
zoom?: ZoomGestures | null;
```

Gestures that zoom and scroll the view: pass `zoomGestures()` for Ctrl or ⌘ + wheel, a pinch
and two-finger scrolling. Default: none (`drawing.zoom` still works)

### `EditToolOptions`

```ts
interface EditToolOptions { … }
```

What `editTool` takes. Every option has a default, so `editTool()` works.

#### `EditToolOptions.color`

```ts
color?: string;
```

The color of the point handles, control points, chosen segments and the dashed frame around
the selected shape (a CSS color). Unlike `moveTool`'s `frame`, it cannot be turned off
because the handles are required to edit points. Default `"#2563eb"`

#### `EditToolOptions.onSelect`

```ts
onSelect?(selected: Path2D | null): void;
```

Called with the `Path2D` of the selected shape (the one in `drawing.paths`): on each press
that selects a shape or, with `null`, nothing, and again after a point was moved, added or
removed, because the shape has a new `Path2D` then. `drawing.selected` is the same value, also
after an undo.

#### `EditToolOptions.tolerance`

```ts
tolerance?: number | ((event: PointerEvent) => number);
```

How far from a shape a press still selects it (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4

### `EraserToolOptions`

```ts
interface EraserToolOptions { … }
```

What `eraserTool` takes. Every option has a default, so `eraserTool()` works.

| Member | Type | |
| --- | --- | --- |
| `part?` | `boolean` | True erases only the part of a line the pointer touches, and leaves the rest of the line. Default false: every shape it touches is removed whole |
| `radius?` | `number \| ((event: PointerEvent) => number)` | How far from the pointer a shape (with `part`, a part of a line) is still erased, in drawing units. A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the radius larger for touch. Default 8 |

### `LineToolOptions`

```ts
interface LineToolOptions { … }
```

What `lineTool` takes. Every option has a default, so `lineTool()` works.

| Member | Type | |
| --- | --- | --- |
| `lineCap?` | `"butt" \| "round" \| "square"` | The shape of the two ends. Default `"round"` |
| `lineWidth?` | `number` | The line width, in drawing units. Default: `drawing.lineWidth` when a line starts |
| `minLength?` | `number` | A line shorter than this (drawing units) is dropped. Default 2 |
| `strokeStyle?` | `string` | The line color (a CSS color). Default: `drawing.color` when a line starts |

### `MoveToolOptions`

```ts
interface MoveToolOptions { … }
```

What `moveTool` takes.

#### `MoveToolOptions.frame`

```ts
frame?: string | false;
```

The color of the dashed frame the tool draws around the selected shape (a CSS color), or
`false` for no frame, when you show the selection yourself. Unlike `editTool`'s `color`
(which also colors the point handles and cannot be turned off), `frame` controls only the
selection outline. Default `"#2563eb"`

#### `MoveToolOptions.onSelect`

```ts
onSelect?(selected: Path2D | null): void;
```

Called on each press with the `Path2D` of the picked shape (the one in `drawing.paths`), or `null` when the press hit nothing.
Keep it to remove the shape (`drawing.remove`) or to outline it (the `transform` of `drawing.get`).
`drawing.selected` is the same shape afterwards.

#### `MoveToolOptions.resize`

```ts
resize?: boolean;
```

`false` leaves out the handles at the corners of the selected shape that resize it, and the
two-finger resize of `zoomGestures`. Default `true`

#### `MoveToolOptions.tolerance`

```ts
tolerance?: number | ((event: PointerEvent) => number);
```

How far from a shape still counts as a hit (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4

### `PathInfo`

```ts
interface PathInfo { … }
```

What [`Drawing.get`](#drawingget) returns for a shape in the drawing.

| Member | Type | |
| --- | --- | --- |
| `bounds` | `DOMRectReadOnly \| null` | The bounding box of the shape as the canvas shows it, in drawing units, with `transform` applied (a new `DOMRectReadOnly`). It follows the curve itself and leaves out the width of the line. `null` if the shape has no drawing commands. |
| `d` | `string \| undefined` | The SVG path data as the canvas shows it, or `undefined` if the shape has none. |
| `hidden` | `boolean` | `true` if the shape is hidden. |
| `locked` | `boolean` | `true` if the shape is locked. |
| `style` | `PathStyle` | How the shape is painted (a copy; changing it does not change the shape). |
| `transform` | `DOMMatrix` | Where the shape is now (a new `DOMMatrix`; changing it does not change the shape). |

### `PathStyle`

```ts
interface PathStyle { … }
```

How a shape is painted. The names and values follow `CanvasRenderingContext2D` (`lineDash` is
what `setLineDash` takes, `fillRule` what `fill` takes). A shape with neither `fillStyle` nor
`strokeStyle` draws nothing and cannot be hit.

`add`, `preview` and `drawing.update` take an object literal without this type. Name the type when you keep a
style in a variable: `const style: PathStyle = { lineCap: "round" }`, or
`{ lineCap: "round" } satisfies PathStyle`.

| Member | Type | |
| --- | --- | --- |
| `fillRule?` | `"nonzero" \| "evenodd"` | Which parts count as inside when filling. Default `"nonzero"` |
| `fillStyle?` | `string` | The fill color (a CSS color). Without it the shape is not filled |
| `globalAlpha?` | `number` | Opacity, from 0 to 1. Default 1 |
| `lineCap?` | `"butt" \| "round" \| "square"` | The shape of the line ends. Default `"butt"` |
| `lineDash?` | `readonly number[]` | Lengths of dashes and gaps in turn, in drawing units, as for `setLineDash`. Default `[]`, a solid line |
| `lineDashOffset?` | `number` | Where the dash pattern starts along the line. Default 0 |
| `lineJoin?` | `"bevel" \| "round" \| "miter"` | The shape of the corners. Default `"miter"` |
| `lineWidth?` | `number` | The line width, in drawing units. Default 1 |
| `miterLimit?` | `number` | How far a `"miter"` corner may extend before it is cut off. Default 10 |
| `strokeStyle?` | `string` | The line color (a CSS color). Without it the outline is not drawn |

### `PathUpdate`

```ts
interface PathUpdate { … }
```

What [`Drawing.update`](#drawingupdate) takes to change a shape.

| Member | Type | |
| --- | --- | --- |
| `hidden?` | `boolean` | Hide (`true`) or show (`false`) the shape. |
| `locked?` | `boolean` | Lock (`true`) or unlock (`false`) the shape. |
| `shape?` | `ShapeInput` | New geometry for the shape (creates a new `Path2D`). |
| `style?` | `PathStyle` | Style properties laid over the shape's current style (`undefined` removes a property). |
| `transform?` | `DOMMatrix2DInit` | New uniform scale and translation (`a === d > 0`, `b === c === 0`). |

### `PenToolOptions`

```ts
interface PenToolOptions { … }
```

What `penTool` takes. Every option has a default, so `penTool()` works.

| Member | Type | |
| --- | --- | --- |
| `lineWidth?` | `number` | The line width, in drawing units. Default: `drawing.lineWidth` when a line starts |
| `minDistance?` | `number` | Points closer than this to the previous one are skipped (drawing units). Default 0.75 |
| `strokeStyle?` | `string` | The line color (a CSS color). Default: `drawing.color` when a line starts |

### `ShapeInput`

```ts
type ShapeInput = string | ((path: CanvasPath) => void);
```

SVG path data such as `"M0 0L10 10"`, or a function that draws on a `CanvasPath`. Not a `Path2D`.

The function is called once with a `CanvasPath` and draws on it (`moveTo`, `lineTo`, `arc`,
`ellipse`, `arcTo`, `roundRect`, `rect`, `bezierCurveTo`, …; `Path2D` and a canvas context share
these methods). This is what `add`, `preview` and `drawing.update` take.

### `ShapeToolOptions`

```ts
interface ShapeToolOptions { … }
```

What `shapeTool` takes. Every option has a default, so `shapeTool()` works.

| Member | Type | |
| --- | --- | --- |
| `fillStyle?` | `string \| null` | The fill color (a CSS color), or `null` for no fill. Default: `drawing.fill` when a shape starts (`undefined` follows `drawing.fill`, `null` always leaves the shape unfilled) |
| `lineWidth?` | `number` | The line width, in drawing units. Default: `drawing.lineWidth` when a shape starts |
| `minSize?` | `number` | Shapes smaller than this (both width and height) are dropped (drawing units). Default 2 |
| `shape?` | `"rect" \| "roundRect" \| "ellipse"` | The shape to draw. Default `"rect"` |
| `strokeStyle?` | `string` | The line color (a CSS color). Default: `drawing.color` when a shape starts |

### `ToBlobOptions`

```ts
interface ToBlobOptions { … }
```

What [`Drawing.toBlob`](#drawingtoblob) takes. The names follow `canvas.toBlob`.

#### `ToBlobOptions.beforeDraw`

```ts
beforeDraw?(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void;
```

Called after the background and before the shapes, with a context in drawing units, as
[`DrawOptions.beforeDraw`](#drawoptionsbeforedraw) is on the screen. Pass the same function to put the picture
under the lines in the image too. The context is an `OffscreenCanvasRenderingContext2D` where
the browser has `OffscreenCanvas`

#### `ToBlobOptions.quality`

```ts
readonly quality?: number;
```

0 to 1. Affects only lossy formats such as JPEG and WebP

#### `ToBlobOptions.scale`

```ts
readonly scale?: number;
```

Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1

#### `ToBlobOptions.type`

```ts
readonly type?: string;
```

Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG

### `Tool`

```ts
interface Tool { … }
```

A tool for `drawing.tool`. Make one with `penTool`, `lineTool`, `polylineTool`, `shapeTool`,
`eraserTool`, `moveTool` or `editTool`.
Its inside is not part of the interface.

| Member | Type | |
| --- | --- | --- |
| `"~tool"` | `unique symbol` | Only marks the type, so that nothing but the result of a tool function fits. It does not exist at run time |

### `ToSVGOptions`

```ts
interface ToSVGOptions { … }
```

What [`Drawing.toSVG`](#drawingtosvg) takes.

| Member | Type | |
| --- | --- | --- |
| `precision?` | `number` | Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding |

### `ValidationError`

```ts
class ValidationError extends Error
```

Thrown by `drawing.add`, `drawing.preview`, `drawing.update` and `draw` when path data, a style
or saved drawing data fails validation. Its `issues` list every problem found.

#### `ValidationError.undefined`

```ts
constructor(issues: readonly ValidationIssue[], message?: string);
```

Creates a `ValidationError` from one or more validation issues.

| Parameter | |
| --- | --- |
| `issues` | The problems found during validation. |
| `message` | Optional custom error message; defaults to a summary of `issues`. |

#### `ValidationError.issues`

```ts
readonly issues: readonly ValidationIssue[];
```

Every validation problem found, with its location and reason.

### `ValidationIssue`

```ts
interface ValidationIssue { … }
```

One problem found during validation.

| Member | Type | |
| --- | --- | --- |
| `code?` | `string` | Machine-readable kind of problem, when known (such as `"invalid_path"`, `"invalid_type"`, `"out_of_range"`, `"invalid_value"`, `"invalid_format"`, or `"unknown_property"`). |
| `message` | `string` | Human-readable description of what is wrong. |
| `offset?` | `number` | 0-based character offset in the string that failed to parse (set for SVG path data syntax errors). |
| `path` | `string` | Where the problem is: a dot-separated path (such as `"shapes.a1.style.lineWidth"`), `"d"` for path data, or `""` for the root value. |

### `ZoomGestures`

```ts
interface ZoomGestures { … }
```

Gestures that zoom and scroll the view, for the `zoom` option of `draw`. Make them with
`zoomGestures`. Their inside is not part of the interface.

| Member | Type | |
| --- | --- | --- |
| `"~zoomGestures"` | `unique symbol` | Only marks the type, so that nothing but the result of `zoomGestures` fits. It does not exist at run time |

### `ZoomGesturesOptions`

```ts
interface ZoomGesturesOptions { … }
```

What `zoomGestures` takes. Every option has a default, so `zoomGestures()` works.

| Member | Type | |
| --- | --- | --- |
| `max?` | `number` | The largest zoom the gestures go to. Default: `drawing.maxZoom` (8 unless `draw` was given another `maxZoom`) |
| `pinchResizesSelection?` | `boolean` | Under `moveTool` or `editTool`, two fingers that both go down inside the frame of the selected shape resize the shape instead of zooming: it grows and shrinks around the point between them, as one undo step written when a finger lifts. `false` makes two fingers always zoom. Default `true` |

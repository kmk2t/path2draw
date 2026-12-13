# `path2draw`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export.
Every shape is a standard `Path2D`.

`draw(canvas, options)` returns the drawing. `penTool`, `lineTool`, `polylineTool`,
`shapeTool`, `eraserTool`, `moveTool` and `editTool` make the tools you assign to
`drawing.tool`. No type has to be imported to use them. The whole drawing app is in
`path2draw/ui`.

`draw` returns the drawing, an object with everything below: the tool and the color, the history
(undo, redo, clear), the shapes (`add`, `paths`, `remove`, styles), the selection, export
(SVG, PNG and saved data), and the view (zoom and fit). Errors for invalid path data, a style
or saved data are a `ValidationError`.

Browsers. The tests run in current Chromium, Firefox and WebKit (through Playwright) on every
change: all of them in Chromium, and the tests of pointer input, the size of the canvas and the
UI (focus, keyboard, CSS, accessibility) in Firefox and WebKit too. The oldest versions with
everything the library needs are Chrome 98, Edge 98, Firefox 94 and Safari 15.4 (iOS 15.4), from
MDN's compatibility data, not from tests on them. The package is ES2023 code, not transpiled for
older browsers. Where the browser has them, `PointerEvent.getCoalescedEvents()` gives a line
every point between two frames (Safari from 18.2), and `OffscreenCanvas` is used for `toBlob`
and hit testing. The tests send pen and touch events in desktop browsers, so try your page on
the devices you support.

The package needs a browser (`Path2D`, `PointerEvent`, `ResizeObserver`, `canvas`); it has no
entry for a server. Importing `path2draw` or `path2draw/ui` at module top level does not touch
browser globals, so SSR frameworks can import them safely as long as `draw`, `mountDrawingApp`
and `openDrawingAppDialog` are only called on the client.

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
| [`zoomGestures`](#zoomgestures) | Zooming and scrolling by hand, for the `zoom` option of [`draw`](#draw). |

| Types | |
| --- | --- |
| [`Drawing`](#drawing) | What [`draw`](#draw) returns. |
| [`DrawingChangeEvent`](#drawingchangeevent) | The `"change"` event of a [`Drawing`](#drawing). |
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
| [`ShapeChanges`](#shapechanges) | Shapes by id. |
| [`ShapeData`](#shapedata) | One shape of a saved drawing, as in [`DrawingData.shapes`](#drawingdata), the `"change"` event ([`DrawingChangeEvent.shapes`](#drawingchangeevent)) and [`Drawing.apply`](#drawingapply). |
| [`ShapeInput`](#shapeinput) | SVG path data such as `"M0 0L10 10"`, or a function that draws on a `CanvasPath`. |
| [`ShapeToolOptions`](#shapetooloptions) | What `shapeTool` takes. |
| [`ToBlobOptions`](#tobloboptions) | What [`Drawing.toBlob`](#drawingtoblob) takes. |
| [`Tool`](#tool) | A tool for [`Drawing.tool`](#drawingtool). |
| [`ToSVGOptions`](#tosvgoptions) | What [`Drawing.toSVG`](#drawingtosvg) takes. |
| [`ValidationError`](#validationerror) | Thrown by [`Drawing.add`](#drawingadd), [`Drawing.preview`](#drawingpreview), [`Drawing.update`](#drawingupdate) and [`draw`](#draw) when path data, a style or saved drawing data fails validation. |
| [`ValidationIssue`](#validationissue) | One problem found during validation. |
| [`ZoomGestures`](#zoomgestures) | Gestures that zoom and scroll the view, for the `zoom` option of `draw`. |
| [`ZoomGesturesOptions`](#zoomgesturesoptions) | What `zoomGestures` takes. |

## Functions

### `draw`

```ts
function draw(canvas: HTMLCanvasElement, options?: DrawOptions): Drawing;
```

**Examples:** [accessibility](https://kmk2t.github.io/path2draw/examples/accessibility/) ([source](../../../../demo/examples/accessibility/main.ts)), [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/main.ts)), [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts)), [custom-tool](https://kmk2t.github.io/path2draw/examples/custom-tool/) ([source](../../../../demo/examples/custom-tool/main.ts)), [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts)), [eraser](https://kmk2t.github.io/path2draw/examples/eraser/) ([source](../../../../demo/examples/eraser/main.ts)), [errors](https://kmk2t.github.io/path2draw/examples/errors/) ([source](../../../../demo/examples/errors/main.ts)), [export](https://kmk2t.github.io/path2draw/examples/export/) ([source](../../../../demo/examples/export/main.ts)), [history](https://kmk2t.github.io/path2draw/examples/history/) ([source](../../../../demo/examples/history/main.ts)), [mobile](https://kmk2t.github.io/path2draw/examples/mobile/) ([source](../../../../demo/examples/mobile/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [paths](https://kmk2t.github.io/path2draw/examples/paths/) ([source](../../../../demo/examples/paths/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [selection](https://kmk2t.github.io/path2draw/examples/selection/) ([source](../../../../demo/examples/selection/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Makes `canvas` a drawing surface: it shows the drawing and runs `options.tool` on pointer input.
It returns the [`Drawing`](#drawing), the object with everything else.

The drawing starts blank, `width` × `height` drawing units (by default the canvas's CSS size
when it is attached), or from `options.data`, a drawing saved with [`Drawing.toJSON`](#drawingtojson) (it has
its own size and background, so `width`, `height` and `background` are not used then). The
returned drawing fires a `"change"` event after each change; a preview does not fire it.

What it does to the canvas:

- The canvas needs a CSS size. The bitmap has the pixels the browser shows the canvas with, also
 when its CSS size has a fraction or `devicePixelRatio` is 1.25 (at most `maxPixelRatio` pixels
 per CSS pixel), and follows them when they change. Give the canvas the aspect ratio of the
 drawing; a different one stretches the drawing, with one `console.warn`. With `fit: "width"`
 any aspect ratio is fine.
- A `border` or `padding` is fine: the bitmap and the pointer follow the content box.
- A canvas with no CSS size gets the size it is shown at in `style.width` and `style.height`
 when it is attached, until [`Drawing.destroy`](#drawingdestroy).
- It sets `touch-action: none` on the canvas, so a finger draws instead of scrolling.
- It follows one pointer at a time (for a mouse, the main button) and captures it for the drag.
- It redraws at most once per animation frame, when the drawing changes or a preview is set.
- [`Drawing.destroy`](#drawingdestroy) takes all of this back.

What it throws:

- [`ValidationError`](#validationerror), and nothing is written: invalid path data or style, or `data` that is
 not a saved drawing (nothing is attached). Its `issues` are `readonly ValidationIssue[]`, each
 with `path`, `message`, an optional machine-readable `code` and, for SVG path syntax errors, a
 0-based `offset`.
- `TypeError`: a wrong argument or option type (in [`Drawing.add`](#drawingadd), [`Drawing.preview`](#drawingpreview),
 `draw`, the tool functions including `shapeTool({ shape })`, [`zoomGestures`](#zoomgestures), and setters
 such as [`Drawing.fit`](#drawingfit)); no `width` or `height`, no `data` and a canvas with no CSS size;
 a non-number passed to [`Drawing.zoom`](#drawingzoom), [`Drawing.zoomAt`](#drawingzoomat) or [`Drawing.panBy`](#drawingpanby).
- `RangeError`: a numeric or length option out of range (`width`, `height`, `lineWidth`,
 `color`, `fill`, `historyLimit`, `maxPixelRatio`, `maxZoom`, `zoomGestures`, tool options); a
 `NaN` or infinite number passed to `zoom`, `zoomAt` or `panBy`; [`Drawing.update`](#drawingupdate) with a
 `transform` that rotates, skews, flips or stretches.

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

**Examples:** [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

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

The selected shape has a dashed frame around it, as with [`moveTool`](#movetool). Moving a point gives
the shape a new `Path2D`; [`Drawing.selected`](#drawingselected) is the current one, and `"select"` fires
again. A press on nothing clears the
selection. The handles are 5 CSS pixels in radius and are grabbed within 12 pixels (22 for
touch), whatever the size the canvas is shown at.

**Throws:** `TypeError` or `RangeError` if an option is invalid

### `eraserTool`

```ts
function eraserTool(options?: EraserToolOptions): Tool;
```

**Examples:** [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts)), [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/main.ts)), [eraser](https://kmk2t.github.io/path2draw/examples/eraser/) ([source](../../../../demo/examples/eraser/main.ts)), [mobile](https://kmk2t.github.io/path2draw/examples/mobile/) ([source](../../../../demo/examples/mobile/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Removes every shape it touches (the whole shape, not a part of it), as one undo step when the
pointer is released. Without options its radius is 8 drawing units.

With `part: true` it erases only the part of a line it touches. It works on pen lines and on
outlines made of straight lines, curves and arcs (a rectangle, a rounded rectangle or an ellipse
from [`shapeTool`](#shapetool), a polyline, or a Bézier curve you added):

- A line erased in the middle becomes two shapes, each with a `Path2D` of its own. The first
 part keeps the place of the line in `paths`, and the others go just above it. A closed outline
 becomes an open line.
- A curve is cut where the circle of the eraser meets it, and what is left draws the same curve
 as before. A part with a curve is written as `M x y` and then relative `c`, `l` and `z`
 commands with two decimals (a `Q` becomes a `c`); a part of straight lines only is written as
 `M`, `L` and `Z`.
- An arc is cut as cubic curves of the same arc (one for each eighth of a turn or less), so what
 is left of a rounded rectangle or an ellipse is written with `c`.
- A fill is never erased. A filled shape keeps its fill whole, without its line, and what is
 left of its outline goes just above it as shapes without a fill. A shape with only a fill is
 left as it is (without `part`, the eraser removes it).
- One drag is one undo step, and `undo()` brings back the one shape, with the `Path2D` it had.
- What is left of a line of points saved by an earlier version is saved as points about one
 unit apart, with its width and without the pressures. A dashed line starts its dashes again at
 each cut.

**Throws:** `TypeError` or `RangeError` if `part` or `radius` is invalid

### `isValidationError`

```ts
function isValidationError(error: unknown): error is ValidationError;
```

**Examples:** [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts)), [errors](https://kmk2t.github.io/path2draw/examples/errors/) ([source](../../../../demo/examples/errors/main.ts))

`true` if `error` is a [`ValidationError`](#validationerror) thrown by `drawing.add`, `drawing.preview`,
`drawing.update` or `draw` for invalid path data, an invalid style, or `data` that is not a
saved drawing. It narrows the type so that `error.issues` (including `path`, `message`, `code`
and `offset`) can be read without a cast, even across multiple copies of the package.

### `lineTool`

```ts
function lineTool(options?: LineToolOptions): Tool;
```

**Examples:** [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Adds a straight line from the press point to the release point.
Without options it draws in `drawing.color` and `drawing.lineWidth`, read when each line
starts, with round ends.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `moveTool`

```ts
function moveTool(options?: MoveToolOptions): Tool;
```

**Examples:** [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/main.ts)), [selection](https://kmk2t.github.io/path2draw/examples/selection/) ([source](../../../../demo/examples/selection/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Picks the topmost shape under the pointer and moves it. The move is one undo step, written on
release.

The shape keeps its `Path2D`; the `transform` of [`Drawing.get`](#drawingget) tells where it is now. The
picked shape is the selected one ([`Drawing.selected`](#drawingselected)), and has a dashed frame around it.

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

**Examples:** [accessibility](https://kmk2t.github.io/path2draw/examples/accessibility/) ([source](../../../../demo/examples/accessibility/main.ts)), [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts)), [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/main.ts)), [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts)), [errors](https://kmk2t.github.io/path2draw/examples/errors/) ([source](../../../../demo/examples/errors/main.ts)), [export](https://kmk2t.github.io/path2draw/examples/export/) ([source](../../../../demo/examples/export/main.ts)), [history](https://kmk2t.github.io/path2draw/examples/history/) ([source](../../../../demo/examples/history/main.ts)), [mobile](https://kmk2t.github.io/path2draw/examples/mobile/) ([source](../../../../demo/examples/mobile/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [paths](https://kmk2t.github.io/path2draw/examples/paths/) ([source](../../../../demo/examples/paths/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Draws a freehand line with round ends. Without options it draws in `drawing.color` and
`drawing.lineWidth`, read when each line starts.

While the pointer is down, the line is a list of points. When it lifts, the line is written once
as a `path` of `M x y` and relative `c` curves, fitted to what was drawn within a quarter of the
line width and one CSS pixel (at least half a pixel). It has no points and no pressures after
that, only its `lineWidth`, and nothing converts it again. One `undo()` removes it. A tap is a
dot, `M x y l0.01 0`. With a pressure-sensitive pen, the line width follows the average pressure
of the line.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth` or `minDistance` is invalid

### `polylineTool`

```ts
function polylineTool(options?: LineToolOptions): Tool;
```

**Examples:** [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Draws a line of straight pieces, one point at a time. It takes the same options as
[`lineTool`](#linetool), which is unchanged and still draws one piece for a drag.

The first press and release (or drag) draws a line from the press to the release, as absolute
`M x y L x y …` path data. A press and release at one place is a dot (`M x y L x y`); the next
point replaces its second point. A drag shorter than `minLength` that goes away and comes back
writes nothing.

Every release after that adds the released point, not the pressed one, to the end of the same
line, as one undo step. While the pointer is down, the line from the last point to the pointer is
shown. A point nearer than `minLength` to the last one is not added. Undo takes the last point
away, and the line goes on from the point before.

The line ends when you press twice (the second press within 350 ms of the last release and
within 12 CSS pixels of the last point; 24 for a finger), with no point added, or when your code
calls [`Drawing.finishTool`](#drawingfinishtool) (for example on Enter or Escape). It is closed with `Z` when you
release within 12 pixels (24 for a finger) of its first point once it has three points (and
filled with [`Drawing.fill`](#drawingfill) when set), and then it ends too. The next press starts a new
line.

The line is found again among the shapes on every press, so a new line starts instead when the
shape was removed, was moved (it has a `transform`), or has anything but `M` and `L` in its path
data. [`editTool`](#edittool) moves, adds and removes the points of such a line and bends its parts, and
[`eraserTool`](#erasertool) with `part: true` cuts it.

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `shapeTool`

```ts
function shapeTool(options?: ShapeToolOptions): Tool;
```

**Examples:** [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Adds a shape that fits the box with the press point and the release point as opposite corners:
a rectangle (`shape: "rect"`, the default), a rectangle with rounded corners (`"roundRect"`) or
an ellipse (`"ellipse"`). Without other options it draws the outline in `drawing.color` and
`drawing.lineWidth`, and fills with `drawing.fill` when set, read when each shape starts.

Hold Shift while you drag for a square or a circle (the longer side, in the direction of the
drag). [`editTool`](#edittool) gives these shapes the 8 handles of a rectangle, and
[`eraserTool`](#erasertool) with `part: true` cuts their outline like any curve.

- A rounded rectangle is written as a closed path of four lines and four `A` arcs, the same
 call as `Path2D.roundRect`:
 `M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z`.
 The corners are 20% of the shorter side (shorter sides shrink the corners, as `roundRect`
 does).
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

Zooming and scrolling by hand, for the `zoom` option of [`draw`](#draw):
`draw(canvas, { zoom: zoomGestures() })`.

What the gestures do:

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

**Examples:** [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/connect.ts))

What [`draw`](#draw) returns: the drawing on one canvas. Its state is [`Drawing.paths`](#drawingpaths), a list
of `Path2D`; the other members change it, read it, undo it and export it.
It is an `EventTarget` that fires `"change"` after each change.

A `Path2D` is also the handle you pass back to [`Drawing.remove`](#drawingremove) and the other methods. A
method that takes a `Path2D` returns `false` or `undefined` for one that is not in the drawing,
and does nothing.

To keep undo and redo buttons in step, call [`Drawing.watch`](#drawingwatch): it runs now and after every
change, so the buttons are right from the first moment and you set their `disabled` from
[`Drawing.canUndo`](#drawingcanundo), [`Drawing.canRedo`](#drawingcanredo) and `paths.length`.

What a `Path2D` promises: a shape keeps its `Path2D` for as long as its geometry is the same.
Moving it, resizing it or changing its style keeps it, and `undo()` and `redo()` bring a shape
back with the `Path2D` it had. When the geometry changes ([`editTool`](#edittool) moves a point,
[`Drawing.update`](#drawingupdate) with a `shape`), the old `Path2D` leaves `paths` and a new one enters.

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

The shape is SVG path data (a string with absolute or relative commands) or a function that
draws on a `CanvasPath`, the path methods that `Path2D` and a canvas context share (`moveTo`,
`lineTo`, `arc`, `bezierCurveTo`, …). The style has the property names of
`CanvasRenderingContext2D`; see [`PathStyle`](#pathstyle). A shape with neither `fillStyle` nor
`strokeStyle` draws nothing and cannot be hit.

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
addEventListener(type: "change", listener: (event: DrawingChangeEvent) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: "select", listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: "zoom", listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
```

`"change"` is a [`DrawingChangeEvent`](#drawingchangeevent), fired after the drawing changed (a tool, `add`,
`remove`, `update`, `reorder`, `apply`, `clear`, `undo`, `redo`). Its `shapes` tells which
shapes changed. A preview does not fire it

`"select"` is a plain `Event`, fired after `selected` changed: another shape was selected, the
selection was cleared, the selected shape was removed, or it got another `Path2D` (its points
were edited, or `undo()` or `redo()` changed them back). Read `drawing.selected` in the listener

`"zoom"` is a plain `Event`, fired after `zoom`, `fit` or the scrolled place of the view changed

The `addEventListener` of `EventTarget`, for any other event type

#### `Drawing.apply`

```ts
apply(shapes: ShapeChanges): boolean;
```

Writes shapes by id, as they are, without an undo step: to show what another copy of the
drawing changed.

To keep two copies of a drawing in step, listen for the `"change"` event of each, send its
`shapes` to the other copy (they are plain JSON), and pass them to `apply` there. Leave out
the events whose `applied` is `true`, so that a change does not go back and forth, and those
whose `shapes` is empty (see [`DrawingChangeEvent`](#drawingchangeevent)).

- A [`ShapeData`](#shapedata) puts the shape: it is added, or it replaces the shape with the same id
 (which keeps its `Path2D` if it is a `"path"` with the same `d`, and gets a new one
 otherwise). `null` removes the shape. A shape whose id is not named does not change.
- A shape is written whole: if two copies changed the same shape, the one written last stays.
- It is not an undo step, and `undo()`, `redo()` and cancelling a press do not take it back.
 Your own undo steps go back over your own changes only: a shape that `apply` wrote or
 removed stays as `apply` left it, so a step you made on that shape before then changes
 nothing.
- It shows at once in `paths` and on the canvas, also while a tool is pressed. The press goes
 on, and what it draws is written when it ends.
- It fires one `"change"` event, with `applied: true` and the shapes it wrote in `shapes`, or
 none if it wrote nothing.
- It may be called from a `"change"` listener, for example to take back a change you do not
 accept. The listeners after that one then get the event of `apply` first, and the event
 they were about to get after it.
- A shape is checked as `data` is: its `transform` is any 6 finite numbers (unlike
 [`Drawing.update`](#drawingupdate), which takes only a scale and a move). A shape that is not valid (its
 path data, its style, its `z`, a `type` this version does not know, an `id` that is not its
 key) is skipped, and the others are written.

| Parameter | |
| --- | --- |
| `shapes` | Shapes by id: a [`ShapeData`](#shapedata) to put, `null` to remove. It is copied. |

**Returns:** `true` if every shape was written, `false` if some were skipped

**Throws:** `TypeError`, and writes nothing, if `shapes` is not an object of shapes by id

#### `Drawing.cancel`

```ts
cancel(): void;
```

Cancels the drag in progress and clears the preview. Nothing the drag did stays in the drawing or in the undo history

#### `Drawing.canRedo`

```ts
readonly canRedo: boolean;
```

`true` if there is something to redo. Use it with [`Drawing.watch`](#drawingwatch) to disable a Redo button

#### `Drawing.canUndo`

```ts
readonly canUndo: boolean;
```

`true` if there is something to undo. Use it with [`Drawing.watch`](#drawingwatch) to disable an Undo button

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

Removes the listeners and observers. After `destroy()`, setters and mutating methods are no-ops and no `"change"`, `"select"` or `"zoom"` events fire.

It takes back everything [`draw`](#draw) did to the canvas. Call it before you drop the canvas, or
to attach another drawing to the same canvas.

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

A long drawing, such as a screenshot of a whole page, is a thin strip when all of it fits the
canvas. With `"width"`, zoom 1 is the width of the drawing across the canvas, so the canvas can
be the size of the screen and the drawing scrolls up and down; a drawing shorter than the
canvas sits at the top, with nothing below it. For example
`draw(canvas, { width: 1280, height: 5000, fit: "width", zoom: zoomGestures() })`, then
`drawing.panBy(0, 400)` shows 400 CSS pixels further down. With `{ width: 1000 }`, zoom 1 shows
1000 drawing units across the canvas, and the canvas can have any aspect ratio. A drawing that
extends beyond the view scrolls on that axis, and `"width"` has the same effect as
`{ width: drawing.width }`. Changing it at any time keeps the shapes, the undo history and the
zoom.

**Throws:**

- `TypeError` for another fit or a non-numeric width
- `RangeError` for a width that is not finite and greater than zero

#### `Drawing.get`

```ts
get(shape: Path2D | string): PathInfo | undefined;
```

What the drawing has for a shape, read in one call.

The returned [`PathInfo`](#pathinfo) has:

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
- `id`: its id, the key of the shape in `toJSON().shapes` and in the `"change"` event.

| Parameter | |
| --- | --- |
| `shape` | The `Path2D` of the shape, from `paths`, `add` or `pathAt`, or its id. |

**Returns:** A new object on every call, with a copy of the style and a new `DOMMatrix` (changing
them does not change the shape), or `undefined` if the shape is not in the drawing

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

The topmost shape at a point in the drawing's coordinates, or `undefined`. `tolerance` defaults to 4.

It uses the platform's `isPointInPath` and `isPointInStroke`, with each shape's own style and
transform. A line is hit within half its `lineWidth` plus `tolerance`; a filled shape inside
it. Use [`Drawing.pointOf`](#drawingpointof) to get the point from a pointer event.

#### `Drawing.paths`

```ts
readonly paths: readonly Path2D[];
```

The shapes as `Path2D`, bottom to top. The same array object until the drawing changes.

A shape keeps its `Path2D` while its geometry is the same (moving and restyling keep it),
so a `Path2D` holds the outline as it was added: read where the shape is now with
[`Drawing.get`](#drawingget), which also tells how it is painted.
A stroke that a tool is still drawing is not in it until the drag ends.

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

It is the draft of a tool of your own; see [`Tool`](#tool).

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
removeEventListener(type: "change", listener: (event: DrawingChangeEvent) => void, options?: boolean | EventListenerOptions): void;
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

The selected shape, as the `Path2D` it has now, or `null`. [`moveTool`](#movetool) and
[`editTool`](#edittool) select the shape that is pressed, and [`Drawing.select`](#drawingselect) selects one from
your code.

The selection belongs to the drawing, not to the tool, and stays when you change the tool. It
becomes `null` when the shape is removed, hidden or locked. [`moveTool`](#movetool) and
[`editTool`](#edittool) draw a dashed frame around the selected shape; with another tool, or none,
nothing marks it, so mark it your own way (see [`DrawOptions.afterDraw`](#drawoptionsafterdraw)). A `Path2D` holds
the outline as it was added and does not change when the shape is moved: apply
[`PathInfo.transform`](#pathinfo) before you draw or hit-test it on your own context.

Read it when you need it instead of keeping the `Path2D`: when `editTool` moves, adds or
removes a point of the shape, the shape gets a new `Path2D` (and `undo()` gives it the old one
back), and `selected` is always the one that is in `paths`. It is `null` once the shape is
removed (`remove`, `clear`, an undo of its `add`). Changing the tool keeps the selection

#### `Drawing.toBlob`

```ts
toBlob(options?: ToBlobOptions): Promise<Blob>;
```

The drawing as an image. PNG unless `options.type` says otherwise.

It follows `canvas.toBlob`, and uses `OffscreenCanvas` where the browser has it. An image
cannot be loaded back into a drawing: to edit a drawing again later, save it with
[`Drawing.toJSON`](#drawingtojson). To have a picture under the lines in the image, pass the same function
as [`DrawOptions.beforeDraw`](#drawoptionsbeforedraw) to `beforeDraw` here.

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

The current tool. Setting it cancels a drag that is in progress. `null` means the canvas only displays

#### `Drawing.toSVG`

```ts
toSVG(options?: ToSVGOptions): string;
```

The drawing as an SVG string.

It does not need a DOM, so it is the same on any page. A hidden shape is not in it. An SVG
cannot be loaded back into a drawing: to edit a drawing again later, save it with
[`Drawing.toJSON`](#drawingtojson).

| Parameter | |
| --- | --- |
| `options` | `precision`: the number of decimal places for numbers (0 to 20, default 6); path data is written as is, without rounding. |

#### `Drawing.undo`

```ts
undo(): void;
```

Undoes the last step. Does nothing if there is nothing to undo.

One drag of a tool, [`Drawing.add`](#drawingadd), [`Drawing.remove`](#drawingremove), [`Drawing.clear`](#drawingclear),
[`Drawing.update`](#drawingupdate) and [`Drawing.reorder`](#drawingreorder) are each one undo step; 200 steps are kept
unless [`DrawOptions.historyLimit`](#drawoptionshistorylimit) says otherwise. Undo brings back what Clear removed,
with the same `Path2D` objects. The canvas is redrawn at most once per animation frame, so call
[`Drawing.redraw`](#drawingredraw) right after if you read pixels at once.

#### `Drawing.update`

```ts
update(path: Path2D, changes: PathUpdate): Path2D | undefined;
```

Changes a shape, as one undo step. Only what `changes` names changes, and if the shape
already is as asked, nothing happens: no undo step and no `"change"` event.

Use it to recolor or restyle a shape that is already there. What can change:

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
its `Path2D`. A style that [`Drawing.add`](#drawingadd) would reject throws the same error and changes
nothing. To build the new value from the old one, read it with [`Drawing.get`](#drawingget) first.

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
Returns a function that stops the calls.

Use it to keep your UI in step with the drawing, for example the `disabled` state of an Undo
button. It is the `"change"` event plus one call at the start, so the buttons are right from
the first moment, with nothing to add to the HTML.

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

### `DrawingChangeEvent`

```ts
interface DrawingChangeEvent extends Event { … }
```

The `"change"` event of a [`Drawing`](#drawing).

`shapes` has the shapes that changed since the last `"change"` event, so you can save or send
only those, and write them in another copy of the drawing with [`Drawing.apply`](#drawingapply). It can be
empty, for example after an `undo()` that changed no shape: skip such an event.

While a tool is pressed, `shapes` is empty. What changed during the press (what the tool drew,
and what a method such as `add` did meanwhile) comes in one `"change"` event when the press
ends, with one entry for each shape that changed, as the shape is then. A press that is
cancelled changes no shape. What `apply` writes does not wait for the press: its event comes
at once.

| Member | Type | |
| --- | --- | --- |
| `applied` | `boolean` | `true` if [`Drawing.apply`](#drawingapply) made the change: do not send it back to where it came from |
| `shapes` | `ShapeChanges` | The shapes that changed since the last `"change"` event, by id (`null` for one that is gone). Empty while a tool is pressed, unless `apply` wrote them. A copy: changing it does not change the drawing |

### `DrawingData`

```ts
interface DrawingData { … }
```

**Examples:** [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](../../../../demo/examples/open-in-dialog/main.ts)), [react](../../../../demo/examples/react/DrawingApp.tsx), [save-and-restore](https://kmk2t.github.io/path2draw/examples/save-and-restore/) ([source](../../../../demo/examples/save-and-restore/main.ts))

A saved drawing: what [`Drawing.toJSON`](#drawingtojson) returns, and what the `data` option of [`draw`](#draw)
takes.

`JSON.stringify(drawing)` gives the drawing as text (it calls `toJSON()`), and `data` starts a
drawing from it again. Keep it wherever text goes: `localStorage`, a file, a database. To save
after every change, listen for the `"change"` event, and skip it while [`Drawing.active`](#drawingactive) is
`true`: a stroke that is still being drawn is saved when it ends.

It is plain JSON (`JSON.stringify` and `JSON.parse` keep all of it) with a `schema` number, the
number of the format. It holds the size, the background and every shape, each with its style, its
place and its flags. It does not hold the undo history, a line a tool is still drawing or the
preview. A loaded drawing starts with nothing to undo, and uses its own size and background, not
the `width`, `height` and `background` options.

You can read it: `shapes` holds every shape by its id, as a [`ShapeData`](#shapedata). To change a
drawing, use the methods of [`Drawing`](#drawing) rather than editing the data; [`Drawing.apply`](#drawingapply)
writes shapes by id. `JSON.parse(text) as DrawingData` is a safe cast, because `draw` checks the
value.

Data saved by one version of path2draw is read by every later version: when the format changes,
`schema` goes up, and the older numbers are still read. An older version is not promised to read
data from a newer one.

Data you do not trust can be passed in. `draw` checks all of it before it touches the canvas, and
throws a [`ValidationError`](#validationerror) if something is wrong. Loading runs no code and puts no string
of the data into the page. It does not limit the size, so limit the length of the text yourself
where that matters. `data` is an option of `draw`, so to load another drawing into the same
canvas, call [`Drawing.destroy`](#drawingdestroy) and attach again.

| Member | Type | |
| --- | --- | --- |
| `background?` | `string` | The CSS color painted behind the shapes, if there is one |
| `height` | `number` | The height of the drawing, in drawing units |
| `schema` | `number` | The number of the format the data is in. `1` for now |
| `shapes` | `Readonly<Record<string, ShapeData>>` | Every shape, by its id. The order of the keys means nothing: `z` orders the shapes |
| `width` | `number` | The width of the drawing, in drawing units |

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
or `toBlob`.

To outline the selected shape in your own way (for example with `moveTool({ frame: false })`),
keep [`Drawing.selected`](#drawingselected) in a variable from the `"select"` event, because this function
first runs inside `draw`, before the drawing has its value. Then read [`Drawing.get`](#drawingget) for
it, apply its `transform` with `ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)`, and call
`ctx.stroke(path)`. It runs after every redraw, so the outline follows the shape while it is
dragged.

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
coordinates (zoomed and scrolled with the shapes). Use it to put a picture under the lines.

To draw on a picture, paint it here: `ctx.drawImage(image, 0, 0, 800, 600)` covers an 800 × 600
drawing. It runs with the same zoom and scroll as the shapes, so the picture and the lines stay
together. Only the canvas shows it; it is not in `toJSON`, `toSVG` or `toBlob`. To have the
picture in the image too, pass the same function to [`ToBlobOptions.beforeDraw`](#tobloboptionsbeforedraw). The
drawing app does this for you with [`DrawingAppOptions.backgroundImage`](path2draw-ui.md#drawingappoptions). Call
[`Drawing.redraw`](#drawingredraw) when what it reads changed.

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
`background` are not used when `data` is given.

`undefined` is the same as leaving it out: the drawing starts blank. The undo history starts
empty. See [`DrawingData`](#drawingdata).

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

The number of undo steps kept (an integer of 0 or more). Default 200. One drag, `add`, `remove`, `clear`, `update` and `reorder` are each one step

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
| `radius?` | `number \| ((event: PointerEvent) => number)` | How far from the pointer a shape (with `part`, a part of a line) is still erased, in drawing units. A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the radius larger for touch: `(event) => event.pointerType === "touch" ? 16 : 8`. Default 8 |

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
| `id` | `string` | The id of the shape: its key in [`DrawingData.shapes`](#drawingdata). It stays the same while the shape is in the drawing, also when its `Path2D` changes |
| `locked` | `boolean` | `true` if the shape is locked. |
| `style` | `PathStyle` | How the shape is painted (a copy; changing it does not change the shape). |
| `transform` | `DOMMatrix` | Where the shape is now (a new `DOMMatrix`; changing it does not change the shape). |

### `PathStyle`

```ts
interface PathStyle { … }
```

**Examples:** [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts))

How a shape is painted. The names and values follow `CanvasRenderingContext2D` (`lineDash` is
what `setLineDash` takes, `fillRule` what `fill` takes).

A shape with neither `fillStyle` nor `strokeStyle` draws nothing and cannot be hit.

[`Drawing.add`](#drawingadd), [`Drawing.preview`](#drawingpreview) and [`Drawing.update`](#drawingupdate) take an object literal
without this type. Name the type when you keep a style in a variable, because TypeScript widens
`lineCap: "round"` to `string`, and those methods reject it: `const style: PathStyle = { lineCap:
"round" }`, or `{ lineCap: "round" } satisfies PathStyle`.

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
| `lineWidth?` | `number` | The line width, in drawing units. With a pressure-sensitive pen, the pressure scales it. Default: `drawing.lineWidth` when a line starts |
| `minDistance?` | `number` | Points closer than this to the previous one are skipped (drawing units). Default 0.75 |
| `strokeStyle?` | `string` | The line color (a CSS color). Default: `drawing.color` when a line starts |

### `ShapeChanges`

```ts
type ShapeChanges = Readonly<Record<string, ShapeData | null>>;
```

**Examples:** [apply](https://kmk2t.github.io/path2draw/examples/apply/) ([source](../../../../demo/examples/apply/connect.ts))

Shapes by id: a [`ShapeData`](#shapedata) for a shape that is there now (added or changed), `null` for
one that is gone. What the `"change"` event tells and what [`Drawing.apply`](#drawingapply) takes.

### `ShapeData`

```ts
type ShapeData = {
  readonly id: string;
  readonly z: string;
  readonly style: PathStyle;
  readonly transform?: readonly [number, number, number, number, number, number];
  readonly hidden?: true;
  readonly locked?: true;
} & ({
  readonly type: "path";
  readonly d: string;
} | {
  readonly type: "stroke";
  readonly points: readonly number[];
  readonly pressures?: readonly number[];
});
```

One shape of a saved drawing, as in [`DrawingData.shapes`](#drawingdata), the `"change"` event
([`DrawingChangeEvent.shapes`](#drawingchangeevent)) and [`Drawing.apply`](#drawingapply).

More kinds may be added, with a higher `schema`: skip a shape whose `type` you do not know.

- `"path"`: SVG path data in `d`.
- `"stroke"`: a pen line as x, y pairs in `points` (and one pressure for each point, from 0 to
 1, in `pressures`, if the pen had it). It is drawn as the curve that [`PathInfo.d`](#pathinfo) gives.

Every kind has:

- `id`: the id of the shape, the same as its key in `shapes`. 1 to 64 letters, digits, `_` or
 `-`.
- `z`: where the shape is in the stack. Shapes are drawn from the smallest `z` to the largest,
 comparing the strings by code unit, and shapes with the same `z` in the order of their ids.
 It is made of digits and letters (`0-9A-Za-z`) and does not end in `0`.
- `style`: how the shape is painted.
- `transform`: where the shape is drawn, as the `a, b, c, d, e, f` of a `DOMMatrix`. Left out
 if the shape is drawn where its points are.
- `hidden` and `locked`: `true` if the shape is hidden or locked (see [`Drawing.update`](#drawingupdate)),
 left out if not. They are never `false`.

You normally pass on a shape as a drawing gave it. One you made or changed yourself has to
follow these rules: `data` and [`Drawing.apply`](#drawingapply) check it.

### `ShapeInput`

```ts
type ShapeInput = string | ((path: CanvasPath) => void);
```

SVG path data such as `"M0 0L10 10"`, or a function that draws on a `CanvasPath`. Not a `Path2D`.

Path data is a string with absolute or relative commands. A `Path2D` object is not a shape: the
methods that take one throw `TypeError` for anything that is not a string or a function.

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

**Examples:** [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

A tool for [`Drawing.tool`](#drawingtool): it decides what a press and drag on the canvas do. Make one with
[`penTool`](#pentool), [`lineTool`](#linetool), [`polylineTool`](#polylinetool), [`shapeTool`](#shapetool), [`eraserTool`](#erasertool),
[`moveTool`](#movetool) or [`editTool`](#edittool).

Assign one to [`Drawing.tool`](#drawingtool); setting it cancels a drag in progress, and `null` means the
canvas only displays. One drag of any tool is one undo step. Every option has a default, so each
tool works with no options, and you pass only the ones you want to change
(`penTool({ lineWidth: 6 })`). The value a tool function returns is opaque: its inside is not
part of the interface, and you only assign it. You do not need to import any type.

What the tools do:
- [`penTool`](#pentool): a freehand line with round ends.
- [`lineTool`](#linetool): a straight line from the press to the release.
- [`polylineTool`](#polylinetool): a line of straight pieces; each release adds a point to the line.
- [`shapeTool`](#shapetool): a rectangle with the press and the release as opposite corners; with
 `shape: "roundRect"` a rectangle with round corners, and with `shape: "ellipse"` an ellipse that
 fits the same box.
- [`eraserTool`](#erasertool): removes every shape it touches; with `part: true` it erases the part of a
 line it touches and leaves the rest.
- [`moveTool`](#movetool): selects the pressed shape and moves it; its corner handles resize it.
- [`editTool`](#edittool): selects the pressed shape and shows its points as handles to drag.

The color, the fill and the width of the next shape are [`Drawing.color`](#drawingcolor),
[`Drawing.fill`](#drawingfill) and [`Drawing.lineWidth`](#drawinglinewidth). Set them from your color picker; there is no
need to make the tool again. A tool made with its own `strokeStyle`, `fillStyle` or `lineWidth`
uses that instead. The sizes in tool options are in drawing units, except where an option says
CSS pixels.

A tool of your own is ordinary pointer code. Set `drawing.tool = null` so that no built-in tool
reacts, listen to the canvas, convert each event with [`Drawing.pointOf`](#drawingpointof), show a draft with
[`Drawing.preview`](#drawingpreview) on `pointermove` (it is not in `paths`, is not an undo step and fires no
`"change"`), and finish with [`Drawing.add`](#drawingadd) on `pointerup`, which is one undo step and
clears the preview. Call `canvas.setPointerCapture` on `pointerdown` so that the drag goes on
outside the canvas. To put your own tool in the drawing app, see [`AppTool`](path2draw-ui.md#apptool).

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

Thrown by [`Drawing.add`](#drawingadd), [`Drawing.preview`](#drawingpreview), [`Drawing.update`](#drawingupdate) and [`draw`](#draw)
when path data, a style or saved drawing data fails validation. Its `issues` list every problem found.

Nothing is written when it is thrown, and for `data` nothing is done to the canvas, so you can
catch the error and attach a blank drawing instead. For `data`, the `path` of each issue says
where the problem is: `"schema"`, `"shapes.<id>.style.lineWidth"`, or `""` for a value that is
not an object at all. [`isValidationError`](#isvalidationerror) recognizes it even across multiple copies of the
package.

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

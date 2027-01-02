# `path2draw`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export.
Every shape is SVG path data with an id you can keep.

`draw(canvas, options)` returns the drawing. `penTool`, `lineTool`, `polylineTool`,
`shapeTool`, `textTool`, `eraserTool`, `moveTool` and `editTool` make the tools you assign to
`drawing.tool`. No type has to be imported to use them. The whole drawing app is in
`path2draw/ui`.

`draw` returns the drawing, an object with everything below: the tool and the color, the history
(undo, redo), the shapes (`shapes`, `getByIds`, `update`, `remove`, `duplicate`),
the selection (`selection`, `select`), the view (`view`, `changeCanvas`), `onChange`, and export (SVG, PNG and saved data).
`alignShapes` lines shapes up, and `shapeAt` finds the shape at a point. Errors for invalid path data, a style or saved data are a
`ValidationError`.

Browsers. The tests run in current Chromium, Firefox and WebKit (through Playwright) on every
change: all of them in Chromium, and the tests of pointer input, the size of the canvas and the
UI (focus, keyboard, CSS, accessibility) in Firefox and WebKit too. The oldest versions with
everything the library needs are Chrome 115, Edge 115, Firefox 94 and Safari 15.4 (iOS 15.4), from
MDN's compatibility data and the source of Chromium, not from tests on them. What a drawing
computes runs in WebAssembly, which is in the script: there is no other file to serve, but a page
with a Content Security Policy needs `'wasm-unsafe-eval'` in its `script-src`. The package is ES2023 code, not transpiled for
older browsers. Where the browser has them, `PointerEvent.getCoalescedEvents()` gives a line
every point between two frames (Safari from 18.2), and `OffscreenCanvas` is used for `toBlob`
and hit testing. The tests send pen and touch events in desktop browsers, so try your page on
the devices you support.

Drawing needs a browser (`Path2D`, `PointerEvent`, `ResizeObserver`, `canvas`). A server checks
the drawings it receives with the JSON Schema of `path2draw/schema/drawing/v2`, which needs no
DOM. Importing `path2draw` or `path2draw/ui` at module top level does not touch
browser globals, so SSR frameworks can import them safely as long as `draw`, `mountDrawingApp`
and `openDrawingAppDialog` are only called on the client.

```ts
import { … } from "path2draw";
```

| Functions | |
| --- | --- |
| [`alignShapes`](#alignshapes) | Lines shapes up with each other, or makes the gaps between them equal, as one step of Undo. |
| [`draw`](#draw) | Makes `canvas` a drawing surface. |
| [`editTool`](#edittool) | Selects the shape that is pressed and shows its points as handles; drag a handle to move that point, or drag the shape to move all of it. |
| [`eraserTool`](#erasertool) | Removes every shape it touches (the whole shape, not a part of it), as one undo step when the pointer is released. |
| [`imageShape`](#imageshape) | Makes an image shape ([`ShapeImage`](#shapeimage)) of a picture, to add to a drawing. |
| [`isValidationError`](#isvalidationerror) | `true` if `error` is a [`ValidationError`](#validationerror) thrown by `drawing.update`, `drawing.preview` or `draw` for invalid path data, an invalid style, or `data` that is not a saved drawing. |
| [`lineTool`](#linetool) | Adds a straight line from the press point to the release point. |
| [`moveTool`](#movetool) | Selects the topmost shape under the pointer, or the group it is in, and moves it; with several shapes selected, it moves, resizes and rotates them together. |
| [`penTool`](#pentool) | Draws a freehand line with round ends. |
| [`polylineTool`](#polylinetool) | Draws a line of straight pieces, one point at a time. |
| [`shapeAt`](#shapeat) | The topmost shape of `shapes` at a point, hit as the built-in tools hit a shape. |
| [`shapeTool`](#shapetool) | Adds a shape that fits the box with the press point and the release point as opposite corners. |
| [`textTool`](#texttool) | Adds a text where the canvas is pressed. |
| [`zoomGestures`](#zoomgestures) | Zooming and scrolling by hand, for the `zoom` option of [`draw`](#draw). |

| Types | |
| --- | --- |
| [`CanvasChange`](#canvaschange) | A change of how the canvas shows the drawing, for [`Drawing.changeCanvas`](#drawingchangecanvas). |
| [`CanvasView`](#canvasview) | How the canvas shows the drawing now. |
| [`Drawing`](#drawing) | What [`draw`](#draw) returns. |
| [`DrawingChange`](#drawingchange) | What changed, for the listener of [`Drawing.onChange`](#drawingonchange). |
| [`DrawingData`](#drawingdata) | A saved drawing. |
| [`DrawOptions`](#drawoptions) | What `draw` takes besides the canvas. |
| [`EditToolOptions`](#edittooloptions) | What `editTool` takes. |
| [`EraserToolOptions`](#erasertooloptions) | What `eraserTool` takes. |
| [`LineToolOptions`](#linetooloptions) | What `lineTool` takes. |
| [`MoveToolOptions`](#movetooloptions) | What `moveTool` takes. |
| [`PathStyle`](#pathstyle) | How a shape is painted. |
| [`PenToolOptions`](#pentooloptions) | What `penTool` takes. |
| [`ShapeAlignment`](#shapealignment) | How [`alignShapes`](#alignshapes) lines shapes up. |
| [`ShapeChanges`](#shapechanges) | Shapes by id, to carry changes between copies of a drawing. |
| [`ShapeData`](#shapedata) | One shape, as plain JSON. |
| [`ShapeDraft`](#shapedraft) | A shape with no `id`. |
| [`ShapeFilter`](#shapefilter) | One thing that is done to a shape ([`ShapeData.filter`](#shapedata)) or a group ([`ShapeData.groupFilters`](#shapedata)) after it is drawn, with its shadow and its blur, while the drawing plays. |
| [`ShapeImage`](#shapeimage) | The picture of an image shape ([`ShapeData.image`](#shapedata)), kept in the shape as a `data:` URL, so that the saved drawing, `toSVG` and `toBlob` need no file or request of their own. |
| [`ShapeMotion`](#shapemotion) | How a shape ([`ShapeData.motion`](#shapedata)) or a group ([`ShapeData.groupMotions`](#shapedata)) moves. |
| [`ShapeProps`](#shapeprops) | The properties of a [`ShapeData`](#shapedata) that [`Drawing.update`](#drawingupdate) writes. |
| [`ShapeSelection`](#shapeselection) | What is selected, for the parts of a UI that show or act on the selection. |
| [`ShapeText`](#shapetext) | The words of a text shape ([`ShapeData.text`](#shapedata)). |
| [`ShapeToolOptions`](#shapetooloptions) | What `shapeTool` takes. |
| [`ShapeUpdate`](#shapeupdate) | An item of [`Drawing.update`](#drawingupdate). |
| [`TextToolOptions`](#texttooloptions) | What `textTool` takes. |
| [`ToBlobOptions`](#tobloboptions) | What [`Drawing.toBlob`](#drawingtoblob) takes. |
| [`Tool`](#tool) | A tool for [`Drawing.tool`](#drawingtool). |
| [`ToSVGOptions`](#tosvgoptions) | What [`Drawing.toSVG`](#drawingtosvg) takes. |
| [`ValidationError`](#validationerror) | Thrown by [`Drawing.update`](#drawingupdate), [`Drawing.preview`](#drawingpreview) and [`draw`](#draw) when path data, a style or saved drawing data fails validation. |
| [`ValidationIssue`](#validationissue) | One problem found during validation. |
| [`ZoomGestures`](#zoomgestures) | Gestures that zoom and scroll the view, for the `zoom` option of `draw`. |
| [`ZoomGesturesOptions`](#zoomgesturesoptions) | What `zoomGestures` takes. |

## Functions

### `alignShapes`

```ts
function alignShapes(drawing: Drawing, ids: readonly string[], alignment: ShapeAlignment): string[];
```

Lines shapes up with each other, or makes the gaps between them equal, as one step of Undo.
```ts
alignShapes(drawing, drawing.selection.ids, "left");
```

The shapes line up in the box around all of them: `"left"` puts each at the left edge of that
box, `"center"` in the middle of its width. For equal gaps, the first and the last shape stay
and those between them move; shapes that do not fit between them overlap by equal amounts.

What counts is what is seen: the box of a shape has its line in it, half of `lineWidth` on each
side, and the box of a turned shape is the upright one around its frame, as with the frame of
[`moveTool`](#movetool). [`ShapeSelection.bounds`](#shapeselection) leaves the width of the line out.

A group given whole, by its id or by its shapes, moves as one and counts as one; shapes that are
only a part of a group line up with each other. Hidden and locked shapes stay and do not count,
but those of a group given whole move with it. A shape that someone else is changing in a room
stays, and so does its group.

Only the `transform` of the shapes changes. When every shape is already in place, nothing is
written: no step of Undo, and no call of [`Drawing.onChange`](#drawingonchange). It is not a member of
[`Drawing`](#drawing), so a page that does not import it does not load it.

| Parameter | |
| --- | --- |
| `drawing` | The drawing the shapes are in. |
| `ids` | The ids of shapes and groups. An id that is not in the drawing is skipped. |
| `alignment` | Where they go. |

**Returns:** The ids of the shapes that moved. It is empty when none did: they are in place, there
are fewer than two shapes or groups to line up (three for equal gaps), or the drawing is destroyed

**Throws:** `TypeError` if `ids` is not an array of strings, or `alignment` is not one of the above

### `draw`

```ts
function draw(canvas: HTMLCanvasElement, options?: DrawOptions): Drawing;
```

**Examples:** [animate](https://kmk2t.github.io/path2draw/examples/animate/) ([source](../../../../demo/examples/animate/main.ts)), [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts)), [custom-tool](https://kmk2t.github.io/path2draw/examples/custom-tool/) ([source](../../../../demo/examples/custom-tool/main.ts)), [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts)), [effects](https://kmk2t.github.io/path2draw/examples/effects/) ([source](../../../../demo/examples/effects/main.ts)), [eraser](https://kmk2t.github.io/path2draw/examples/eraser/) ([source](../../../../demo/examples/eraser/main.ts)), [groups](https://kmk2t.github.io/path2draw/examples/groups/) ([source](../../../../demo/examples/groups/main.ts)), [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts)), [infinite-canvas](https://kmk2t.github.io/path2draw/examples/infinite-canvas/) ([source](../../../../demo/examples/infinite-canvas/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [readme-heading](https://kmk2t.github.io/path2draw/examples/readme-heading/) ([source](../../../../demo/examples/readme-heading/heading.ts)), [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts)), [selection](https://kmk2t.github.io/path2draw/examples/selection/) ([source](../../../../demo/examples/selection/main.ts)), [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Makes `canvas` a drawing surface: it shows the drawing and runs `options.tool` on pointer input.
It returns the [`Drawing`](#drawing), the object with everything else.

The drawing starts blank, or from `options.data`, a drawing saved with [`Drawing.toJSON`](#drawingtojson)
(it has its own kind, size and background, so `width`, `height` and `background` are not used
then). The returned drawing calls the listeners of [`Drawing.onChange`](#drawingonchange) after each change
made on it.

The size decides the kind of drawing:

- With `width` and `height`, it is a sheet of paper of that size. The view stops at its edges
 (or past them by [`DrawOptions.panMargin`](#drawoptionspanmargin)), nothing is drawn outside it, and the exports
 are its size.
- Without them, it is an infinite canvas: [`Drawing.width`](#drawingwidth) and [`Drawing.height`](#drawingheight) are
 `Infinity`. It starts with `(0, 0)` at the top left of the canvas, at one drawing unit per
 CSS pixel, scrolls without end in every direction (also to negative coordinates) and zooms
 from 0.1 to `maxZoom`. When the canvas is resized, the drawing is not scaled: more or less of
 it is in view, from the same top left. The background fills the whole view, and the exports
 are the size of what is drawn (see [`Drawing.toSVG`](#drawingtosvg)). `fit: "contain"`, `fit: "width"`
 and `panMargin` need a sheet.

Only one of `width` and `height` is a `RangeError`. A redraw draws only the shapes in view.

What it does to the canvas:

- The canvas needs a CSS size. The bitmap has the pixels the browser shows the canvas with, also
 when its CSS size has a fraction or `devicePixelRatio` is 1.25 (at most `maxPixelRatio` pixels
 per CSS pixel), and follows them when they change. Give the canvas of a sheet the aspect ratio
 of the drawing; a different one stretches the drawing, with one `console.warn`. With
 `fit: "width"`, and on an infinite canvas, any aspect ratio is fine.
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
- `TypeError`: a wrong argument or option type (in [`Drawing.update`](#drawingupdate), [`Drawing.remove`](#drawingremove),
 [`Drawing.duplicate`](#drawingduplicate), [`Drawing.getByIds`](#drawinggetbyids), [`Drawing.select`](#drawingselect),
 [`Drawing.preview`](#drawingpreview),
 [`Drawing.changeCanvas`](#drawingchangecanvas), [`Drawing.onChange`](#drawingonchange), [`shapeAt`](#shapeat), `draw`, the tool
 functions including `shapeTool({ shape })`, [`zoomGestures`](#zoomgestures), and setters such as
 [`Drawing.color`](#drawingcolor)).
- `RangeError`: a numeric or length option out of range (`width`, `height`, `lineWidth`,
 `color`, `fill`, `historyLimit`, `maxPixelRatio`, `maxZoom`, `panMargin`, `zoomGestures`, tool
 options); only one of `width` and `height`; `fit: "contain"`, `fit: "width"` or `panMargin` on
 an infinite canvas; a `NaN` or infinite number passed to [`Drawing.changeCanvas`](#drawingchangecanvas) or in
 the `offset` of [`Drawing.duplicate`](#drawingduplicate);
 [`Drawing.update`](#drawingupdate) with a `transform` that has a number that is not finite, or with a `z`
 of `{ above }` or `{ below }` that names no shape in the drawing.

| Parameter | |
| --- | --- |
| `canvas` | The canvas to turn into a drawing surface. |
| `options` | The options of the drawing (see [`DrawOptions`](#drawoptions)). All of them are optional. |

**Returns:** The [`Drawing`](#drawing) on `canvas`

**Throws:**

- `TypeError` if any option has the wrong type
- `RangeError` if `width`, `height`, `background`, `color`, `fill`, `lineWidth`,
  `historyLimit`, `maxPixelRatio`, `maxZoom` or `panMargin` is out of range, if only one of
  `width` and `height` is given (without `data`), or if `fit` is `"contain"` or `"width"`, or
  `panMargin` is given, on an infinite canvas
- [`ValidationError`](#validationerror) if `data` is not a saved drawing. Its `issues` say what is wrong,
  and where. Nothing has been done to the canvas then
- `Error` if `canvas` already has an active drawing (call [`Drawing.destroy`](#drawingdestroy) first)

### `editTool`

```ts
function editTool(options?: EditToolOptions): Tool;
```

**Examples:** [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts)), [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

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
- An image ([`ShapeImage`](#shapeimage)) has no handles either: it is moved, and two fingers resize it.
- A text ([`ShapeText`](#shapetext)) has no handles: it is moved, and two fingers resize it. A double
 click or a double tap on it (two presses within 350 ms and 12 CSS pixels, 24 for touch, on the
 same text, selected before or not) opens the same text field as [`textTool`](#texttool) over it, with
 its words. The field ends as there, and writes the new words and their box as one undo step; a
 text edited until it is empty (or only spaces and line breaks) is removed. What someone else
 changed while the field was open (its place, its color, its size) stays; a text they removed,
 hid or locked meanwhile keeps what they did, and the words are not written.

Two presses in a row, a double click or a double tap, add or remove a point of the selected
shape: on a handle they remove that point, and on the line between two handles they add one
there. This is for a pen line and any other shape of curves or straight lines with one part (one
`M`), not for a rectangle. A point added is where the line was pressed: the part is split there,
so the shape does not change, and the new point is chosen (its control points show). A point
removed joins the two parts beside it into one `c`, which keeps the direction of the two outer
control points and is fitted to the line that was there (two straight parts become one straight
part); at the end of an open line the part is removed, and no other part changes in `d`. An open
line keeps 2 points at least and a closed shape 3. The two presses count as one when they are
within 350 ms and 12 CSS pixels (24 for touch) of each other and the shape was selected before
the first of them. Each point added or removed is one undo step, written when the second press
is released.

The selected shape has a dashed frame around it, as with [`moveTool`](#movetool). Moving a point keeps
the id of the shape, so the ids of [`Drawing.selection`](#drawingselection) stay as they are. A press on nothing
clears the selection. The handles are 5 CSS pixels in radius and are grabbed within 12 pixels
(22 for touch), whatever the size the canvas is shown at.

The tool edits one shape at a time: a press selects the pressed shape alone. While several
shapes are selected (with [`Drawing.select`](#drawingselect) or [`moveTool`](#movetool)), it draws one frame around
them and shows no handles, until a press selects one.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`EditToolOptions`](#edittooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:** `TypeError` or `RangeError` if an option is invalid

### `eraserTool`

```ts
function eraserTool(options?: EraserToolOptions): Tool;
```

**Examples:** [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts)), [eraser](https://kmk2t.github.io/path2draw/examples/eraser/) ([source](../../../../demo/examples/eraser/main.ts)), [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts)), [infinite-canvas](https://kmk2t.github.io/path2draw/examples/infinite-canvas/) ([source](../../../../demo/examples/infinite-canvas/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Removes every shape it touches (the whole shape, not a part of it), as one undo step when the
pointer is released. Without options its radius is 8 drawing units.

With `part: true` it erases only the part of a line it touches. It works on pen lines and on
outlines made of straight lines, curves and arcs (a rectangle, a rounded rectangle or an ellipse
from [`shapeTool`](#shapetool), a polyline, or a Bézier curve you added):

- A line erased in the middle becomes two shapes. The first part keeps the id of the line and
 its `z`, and the others are new shapes just above it. A closed outline
 becomes an open line.
- A curve is cut where the circle of the eraser meets it, and what is left draws the same curve
 as before. A part with a curve is written as `M x y` and then relative `c`, `l` and `z`
 commands with two decimals (a `Q` becomes a `c`); a part of straight lines only is written as
 `M`, `L` and `Z`.
- An arc is cut as cubic curves of the same arc (one for each eighth of a turn or less), so what
 is left of a rounded rectangle or an ellipse is written with `c`.
- A fill is never erased. A filled shape keeps its fill whole, without its line, and what is
 left of its outline goes just above it as shapes without a fill. A shape with only a fill is
 left as it is (without `part`, the eraser removes it). A fill that covers nothing (a dot or a
 straight line, all of whose points are on one line) does not count: such a line is cut like a
 line without a fill.
- A text ([`ShapeText`](#shapetext)) and an image ([`ShapeImage`](#shapeimage)) are not lines: each is removed
 whole, as without `part`.
- One drag is one undo step, and `undo()` brings back the one shape.
- A dashed line starts its dashes again at each cut.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`EraserToolOptions`](#erasertooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:** `TypeError` or `RangeError` if `part` or `radius` is invalid

### `imageShape`

```ts
function imageShape(source: Blob | CanvasImageSource, drawing: Drawing): Promise<ShapeDraft>;
```

**Examples:** [app-inspector](https://kmk2t.github.io/path2draw/examples/app-inspector/) ([source](../../../../demo/examples/app-inspector/main.ts)), [app-trace](https://kmk2t.github.io/path2draw/examples/app-trace/) ([source](../../../../demo/examples/app-trace/main.ts)), [effects](https://kmk2t.github.io/path2draw/examples/effects/) ([source](../../../../demo/examples/effects/main.ts)), [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts))

Makes an image shape ([`ShapeImage`](#shapeimage)) of a picture, to add to a drawing: as large as fits
in the drawing, in the middle of it, with its box as `d`.

`source` is a `File` or a `Blob` of a PNG, JPEG, WebP or GIF (the first frame of a GIF), or an
SVG file, or a picture that is already loaded (an `HTMLImageElement`, an `ImageBitmap`, a
canvas, a video, and the like). An SVG file is turned into pixels first, as large as the limit
below allows (an SVG that is already loaded as an `<img>` is not: it is taken at the size the
element has, so give the file instead). Whatever the format, the picture is kept in the shape as a `data:` URL, so the
saved drawing, `toSVG`, `toBlob` and the messages of `path2draw/room` need nothing else, and
nothing is fetched from the network: a picture given by its URL is not taken (draw it on a
canvas first, which also needs it to be from your own site or to allow it with CORS).

The picture is scaled down so that its longer side is at most 2048 pixels, and never enlarged.
It is kept as a PNG when any pixel of it is not opaque, and as a JPEG (quality 0.92)
otherwise. The `data:` URL is about a third larger than the file it is made of, so one picture
can make a saved drawing or a room message a few hundred kilobytes larger.

The box is the part of the drawing that is as large as fits (the proportions are kept, and a
small picture is enlarged to it), centered: the whole sheet, or the part in view on an
infinite canvas, at the time of the call. The shape has no `id`: [`Drawing.update`](#drawingupdate) makes
one. Its `transform` moves it to the middle, and is left out when that is the origin.

| Parameter | |
| --- | --- |
| `source` | The picture. |
| `drawing` | The drawing the shape is for, which says where "in the middle" is. It is not changed. |

**Returns:** A [`ShapeDraft`](#shapedraft) to pass to [`Drawing.update`](#drawingupdate). It is a new object each time

**Throws:**

- `TypeError` if `source` is not a picture or `drawing` is not a drawing
- `Error` if the browser cannot decode the file, or the picture has no size, or the
  canvas it is read from is from another site and not allowed with CORS (`SecurityError`)

#### Example

```ts
const shape = await imageShape(file, drawing);
const [id] = drawing.update([shape]); // one undo step
drawing.select([id]);
```

### `isValidationError`

```ts
function isValidationError(error: unknown): error is ValidationError;
```

**Examples:** [edit](https://kmk2t.github.io/path2draw/examples/edit/) ([source](../../../../demo/examples/edit/main.ts))

`true` if `error` is a [`ValidationError`](#validationerror) thrown by `drawing.update`, `drawing.preview`
or `draw` for invalid path data, an invalid style, or `data` that is not a
saved drawing. It narrows the type so that `error.issues` (including `path`, `message`, `code`
and `offset`) can be read without a cast, even across multiple copies of the package.

| Parameter | |
| --- | --- |
| `error` | The value to check, usually what a `catch` block got. |

**Returns:** `true` if `error` is a [`ValidationError`](#validationerror), `false` otherwise

### `lineTool`

```ts
function lineTool(options?: LineToolOptions): Tool;
```

**Examples:** [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

Adds a straight line from the press point to the release point.
Without options it draws in `drawing.color` and `drawing.lineWidth`, read when each line
starts, with round ends.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`LineToolOptions`](#linetooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `moveTool`

```ts
function moveTool(options?: MoveToolOptions): Tool;
```

**Examples:** [effects](https://kmk2t.github.io/path2draw/examples/effects/) ([source](../../../../demo/examples/effects/main.ts)), [groups](https://kmk2t.github.io/path2draw/examples/groups/) ([source](../../../../demo/examples/groups/main.ts)), [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts)), [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts)), [selection](https://kmk2t.github.io/path2draw/examples/selection/) ([source](../../../../demo/examples/selection/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Selects the topmost shape under the pointer, or the group it is in, and moves it; with several
shapes selected, it moves, resizes and rotates them together. A move is one undo step, written on
release.

What a press selects ([`Drawing.selection`](#drawingselection)):

- A press on a shape selects it alone. With Shift held down, it adds the shape to the selection,
 or takes it out if it is in it.
- A press on one of several selected shapes keeps them all selected, so that a drag moves them
 together; let go without a drag and that shape alone is selected.
- A drag that starts on nothing draws a dashed box, and on release selects the shapes whose
 bounding box (as [`ShapeSelection.bounds`](#shapeselection) works it out) the box touches; with Shift, it
 adds them to the selection. A press on nothing, without a drag, clears the selection.
- A hidden or locked shape is never selected.

The shapes of a group ([`Drawing.group`](#drawinggroup)) are selected together, and all of the above goes
for the whole group as for one shape:

- A press on a shape of a group selects the whole outermost group. A double press (within 350 ms,
 at the same place, without a drag) selects one level further in: a group inside it, and in the
 end the one shape.
- While a part of a group is selected, a press on another part of that group selects that part.
- The hidden and locked shapes of a group are not selected, but they move and resize with it when
 the whole group does.
- If a shape of the group is changed by something else during the drag, nothing is written for the
 whole group.
- In a room (`path2draw/room`), a press does not select a group while someone else has one of its
 shapes selected. A double press selects the part under it that nobody has.

For the two "without a drag" above, a press that ends within 4 CSS pixels of where it started
(8 for touch) is not a drag: a hand that shakes selects the shape alone, or clears the
selection, and moves nothing. One shape that is selected alone moves with any drag.

The `transform` of a shape in [`Drawing.shapes`](#drawingshapes) tells where it is now; while the shapes are
dragged, only [`Drawing.selection`](#drawingselection) has them where they are drawn (see
[`ShapeSelection`](#shapeselection)). The selection has a dashed frame around it: around the one shape, or
one frame, with its sides along the axes, around all of the selected shapes. While several are
selected, each of them also has a thin solid box of its own in the color of the frame, so that a
shape between them that is not selected can be told apart; a whole group has one box, and none
when it is all that is selected. While a part of a group is selected, that group has a faint
frame. A drag moves every selected shape by the same amount.

The frame has a square handle at each corner. Dragging one resizes the selected shapes together
with the opposite corner in place, keeping their proportions; the line widths grow and shrink
with them. A move or a resize of several shapes is one undo step, written on release, and
[`Drawing.onChange`](#drawingonchange) gets all of them in one call. The selection stays at least 4 CSS
pixels on screen. The handles are 8 CSS pixels and are grabbed within 12 (22 for touch); on a
selection smaller than 24 pixels they sit outside the frame, so that it can still be moved.

A round handle, 24 CSS pixels out from the middle of the upper side of the frame, rotates the
selected shapes around the center of the frame. With Shift held down they stop at every 15
degrees, counted from upright. One shape keeps its frame, which turns with it, so the handle of a
shape that is turned already is at its own upper side. Several shapes, and a group, turn
together, and on release they get a new frame with its sides along the axes. A rotation is one
undo step, written on release, and it changes only the `transform` of the shapes. The handle is
as large as the others and is grabbed in the same range; where it meets a corner handle, the
corner is taken. Escape during the drag puts the shapes back, wherever on the page the focus is,
and its `keydown` event is then `defaultPrevented`. [`Drawing.cancel`](#drawingcancel) does the same.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`MoveToolOptions`](#movetooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:** `TypeError` or `RangeError` if an option is invalid

### `penTool`

```ts
function penTool(options?: PenToolOptions): Tool;
```

**Examples:** [animate](https://kmk2t.github.io/path2draw/examples/animate/) ([source](../../../../demo/examples/animate/main.ts)), [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts)), [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts)), [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts)), [infinite-canvas](https://kmk2t.github.io/path2draw/examples/infinite-canvas/) ([source](../../../../demo/examples/infinite-canvas/main.ts)), [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](../../../../demo/examples/own-toolbar/main.ts)), [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../../../../demo/examples/pen/main.ts)), [react](../../../../demo/examples/react/Board.tsx), [readme-heading](https://kmk2t.github.io/path2draw/examples/readme-heading/) ([source](../../../../demo/examples/readme-heading/main.ts)), [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts)), [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts)), [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Draws a freehand line with round ends. Without options it draws in `drawing.color` and
`drawing.lineWidth`, and fills with `drawing.fill` when set (the inside of the line and the
line from its last point to its first, which is not drawn), read when each line starts.

While the pointer is down, the line is a list of points. When it lifts, the line is written once
as a `path` of `M x y` and relative `c` curves, fitted to what was drawn within a quarter of the
line width and one CSS pixel (at least half a pixel). It has no points and no pressures after
that, only its `lineWidth`, and nothing converts it again. One `undo()` removes it. A tap is a
dot, `M x y l0.01 0`. With a pressure-sensitive pen, the line width follows the average pressure
of the line.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`PenToolOptions`](#pentooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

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
release within 12 pixels (24 for a finger) of its first point once it has three points, and
then it ends too. The next press starts a new line.

The line is filled with [`Drawing.fill`](#drawingfill) as read when the line starts, from its first piece
and while it is open (as if its last point were joined to its first by a line that is not
drawn); adding points keeps its fill. A line started with no fill gets the fill of that moment
when it is closed.

The line is found again among the shapes on every press, so a new line starts instead when the
shape was removed, was moved (it has a `transform`), or has anything but `M` and `L` in its path
data. [`editTool`](#edittool) moves, adds and removes the points of such a line and bends its parts, and
[`eraserTool`](#erasertool) with `part: true` cuts it.

| Parameter | |
| --- | --- |
| `options` | The options of the tool, the same as those of [`lineTool`](#linetool) (see [`LineToolOptions`](#linetooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:** `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid

### `shapeAt`

```ts
function shapeAt(shapes: readonly ShapeData[], x: number, y: number, tolerance?: number): ShapeData | undefined;
```

**Examples:** [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts))

The topmost shape of `shapes` at a point, hit as the built-in tools hit a shape: for a tool of
your own, or a click handler, that acts on the shape under the pointer.

It looks at the path, the transform and the width of the line of each shape. A line is hit
within half its `lineWidth` plus `tolerance`, a filled shape inside it, and a hidden or locked
shape never. Get the point from a pointer event with [`Drawing.pointOf`](#drawingpointof). It is not a member
of [`Drawing`](#drawing): it works on any list of shapes, such as [`Drawing.shapes`](#drawingshapes) or
[`ShapeSelection.shapes`](#shapeselection).

| Parameter | |
| --- | --- |
| `shapes` | The shapes to look in, bottom to top (the order of [`Drawing.shapes`](#drawingshapes)). |
| `x` | The x of the point, in the drawing's coordinates. |
| `y` | The y of the point, in the drawing's coordinates. |
| `tolerance` | How far from a shape still counts as a hit, in drawing units. Default 4. |

**Returns:** The topmost shape at the point, or `undefined` if there is none

**Throws:** `TypeError` if `shapes` is not an array, or `x`, `y` or `tolerance` is not a number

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

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`ShapeToolOptions`](#shapetooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:**

- `TypeError` if `shape` is not one of the three, or if an option has the wrong type
- `RangeError` if `strokeStyle`, `fillStyle`, `lineWidth` or `minSize` is out of range

### `textTool`

```ts
function textTool(options?: TextToolOptions): Tool;
```

**Examples:** [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts))

Adds a text where the canvas is pressed: a text field opens there, and what is typed in it
becomes a text shape ([`ShapeText`](#shapetext)) when the field ends. Without options it writes in
`drawing.color`, read when each text starts, 20 drawing units high, in the sans-serif fonts of
the device.

The field is a `<textarea>` put just after the canvas and over it, so input methods (IME) and
screen readers work as in any text field. It has the font, the size and the color of the text,
at the zoom of the view, and grows with the words. Enter starts a new line; there is no
automatic wrapping. The middle of the first line is where the canvas was pressed.

While the field is open, the place where you type stays in sight: when the keyboard of a phone
would cover it, or a long line leaves the canvas, the canvas is shifted (with the CSS properties
`translate` and `clip-path`), and it goes back when the field ends. The view of the drawing does
not change. The text field of `editTool` does the same on a page that has made a `textTool`.

The field ends on Escape (not while an input method is composing), when it loses the focus,
when the canvas is pressed again (that press only ends it), on [`Drawing.finishTool`](#drawingfinishtool), when
[`Drawing.tool`](#drawingtool) is set to another tool, and when the drawing is destroyed. Then the text is
added as one undo step, with its box as `d` (measured with the font of the device) and its
place as `transform`. A text that is empty, or only spaces and line breaks, is not added. The
focus goes back to where it was before the field opened, when the field still had it.

With `sizeByDrag`, a drag in any direction shows a frame with a sample of the text as large as it
will be, and the release opens the field there. What counts is what is seen: on a drawing zoomed
in, the same drag makes a smaller text. A flat drag (less than 12 CSS pixels high) takes `size`,
and a pointer that moves less than 4 CSS pixels (a finger 8) is a press.

[`editTool`](#edittool) edits the words of a text again: double click or double tap it.

| Parameter | |
| --- | --- |
| `options` | The options of the tool (see [`TextToolOptions`](#texttooloptions)). All of them are optional. |

**Returns:** A [`Tool`](#tool) to assign to [`Drawing.tool`](#drawingtool)

**Throws:**

- `TypeError` if `family` is not one of the three, or if an option has the wrong type
- `RangeError` if `size` is not a finite number greater than 0, or `fillStyle` is too long

### `zoomGestures`

```ts
function zoomGestures(options?: ZoomGesturesOptions): ZoomGestures;
```

**Examples:** [infinite-canvas](https://kmk2t.github.io/path2draw/examples/infinite-canvas/) ([source](../../../../demo/examples/infinite-canvas/main.ts)), [zoom-and-resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](../../../../demo/examples/zoom-and-resize/main.ts))

Zooming and scrolling by hand, for the `zoom` option of [`draw`](#draw):
`draw(canvas, { zoom: zoomGestures() })`.

What the gestures do:

- Ctrl or ⌘ + wheel, and a pinch on a trackpad, zoom in and out around the pointer.
- While the view shows part of the drawing (zoomed in, or the drawing extends beyond the canvas
 with `fit: "width"` or `fit: { width }`), the wheel scrolls the view (Shift + wheel sideways).
 It stops at the edges of the drawing, also when `panMargin` lets the other gestures go
 further. Otherwise the wheel scrolls the page as usual. On an infinite canvas (a drawing
 without `width` and `height`), the wheel always scrolls the view, and no gesture has an edge.
- Dragging with the middle button, or with Space held down, scrolls the view. Space is taken
 only while the pointer is over the canvas or the canvas has focus.
- Two fingers pinch to zoom and move to scroll. A line the first finger started is cancelled,
 so nothing of it stays. A pen draws as usual.
- Under `moveTool` or `editTool`, two fingers inside the frame of the selection resize the
 selected shapes instead (see `pinchResizesSelection`).

Without them `drawing.changeCanvas` still works, and the page has none of this code.

| Parameter | |
| --- | --- |
| `options` | The options of the gestures (see [`ZoomGesturesOptions`](#zoomgesturesoptions)), such as `max` and `pinchResizesSelection`. All of them are optional. |

**Returns:** The value to pass as the `zoom` option of [`draw`](#draw)

**Throws:**

- `TypeError` if `max` is not a number or `pinchResizesSelection` is not a boolean
- `RangeError` if `max` is not a finite number of at least 1

## Types

### `CanvasChange`

```ts
interface CanvasChange { … }
```

A change of how the canvas shows the drawing, for [`Drawing.changeCanvas`](#drawingchangecanvas). Each property is
optional, and only the ones given change. They are done in this order: `reset`, `fit`, `zoom`,
`scrollBy`.

| Member | Type | |
| --- | --- | --- |
| `at?` | `{ readonly x: number; readonly y: number; }` | The drawing point that stays at the same place on the canvas while zooming, in drawing units (a `DOMPoint` from [`Drawing.pointOf`](#drawingpointof) fits), as far as the view can go. Default: the middle of the view. Read only with `zoom` |
| `fit?` | `"contain" \| "width" \| { readonly width: number; }` | How the drawing fits the canvas at zoom 1. It keeps the zoom and the shapes, and clamps the scrolled place.<br><br>- `"contain"` (the default): the whole drawing fills the canvas. Give the canvas the aspect  ratio of the drawing, or it looks stretched (`draw` warns once). - `{ width }`: the canvas shows this many drawing units across, with the same scale in both  directions, and any aspect ratio is fine. Scroll any part that extends beyond the canvas with  `scrollBy` (or the wheel and two fingers of `zoomGestures`). A smaller drawing sits at the  left or top on that axis (in the middle with [`DrawOptions.panMargin`](#drawoptionspanmargin)), with nothing  drawn outside it. - `"width"`: shorthand for `{ width: drawing.width }`. Use it for a long drawing, such as a  screenshot of a whole page, on a canvas of the size of the screen: the drawing scrolls up and  down, and one shorter than the canvas sits at the top. For example  `draw(canvas, { width: 1280, height: 5000, fit: "width", zoom: zoomGestures() })`, then  `drawing.changeCanvas({ scrollBy: { x: 0, y: 400 } })` shows 400 CSS pixels further down.<br><br>[`Drawing.view`](#drawingview) keeps the form it was set in, and another object with the same width leaves the view as it is.<br><br>An infinite canvas (a drawing without `width` and `height`) has no paper to fit: only `{ width }` can be given, and its zoom 1 shows one drawing unit per CSS pixel until a `fit` is given. `"contain"` and `"width"` are a `RangeError` there. |
| `reset?` | `boolean` | `true` puts the view back where it starts: zoom 1, scrolled to the left and top (a drawing smaller than the view is in the middle with [`DrawOptions.panMargin`](#drawoptionspanmargin)). With `panMargin`, the view then follows the canvas again until it is zoomed or scrolled. On an infinite canvas, the start is `(0, 0)` at the top left of the canvas for a new drawing, and the top left of what is drawn (as [`Drawing.toSVG`](#drawingtosvg) exports it) for one loaded from `data` |
| `scrollBy?` | `{ readonly x: number; readonly y: number; }` | Scrolls the view by CSS pixels, as `window.scrollBy` does. It stops at the edges of the drawing, or past them by [`DrawOptions.panMargin`](#drawoptionspanmargin). At zoom 1, it scrolls on any axis where the drawing extends beyond the view set by `fit`. An infinite canvas has no edges: it scrolls any distance in every direction |
| `zoom?` | `number` | The new zoom: 1 uses the scale of `fit`, up to [`CanvasView.maxZoom`](#canvasview), and down to 1 on a sheet or 0.1 on an infinite canvas. A finite number out of that range goes to the nearest end. Lines keep their width in drawing units, so they look thicker zoomed in |

### `CanvasView`

```ts
interface CanvasView { … }
```

How the canvas shows the drawing now: the fit, the zoom and the largest zoom.
[`Drawing.view`](#drawingview) has it, and [`Drawing.changeCanvas`](#drawingchangecanvas) changes it.

It is only the view: it is not in `toJSON`, `toSVG` or `toBlob`, and is not an undo step. It is
the same object until the view changes, and [`Drawing.onChange`](#drawingonchange) then gets `view: true`.

| Member | Type | |
| --- | --- | --- |
| `fit` | `"contain" \| "width" \| { readonly width: number; }` | How the drawing fits the canvas at zoom 1 (see [`CanvasChange.fit`](#canvaschange)), in the form it was set in. On an infinite canvas without a `fit`, it is `{ width }` with the CSS width of the canvas now (one drawing unit per CSS pixel), and it follows the canvas when it is resized |
| `maxZoom` | `number` | The largest zoom: the `maxZoom` option of [`draw`](#draw), 8 by default |
| `zoom` | `number` | How much the canvas is zoomed in: 1 uses the scale of `fit`, and it goes up to `maxZoom`. On an infinite canvas it goes down to 0.1 (10%); on a sheet, down to 1 |

### `Drawing`

```ts
interface Drawing { … }
```

**Examples:** [groups](https://kmk2t.github.io/path2draw/examples/groups/) ([source](../../../../demo/examples/groups/main.ts)), [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts)), [selection](https://kmk2t.github.io/path2draw/examples/selection/) ([source](../../../../demo/examples/selection/main.ts))

What [`draw`](#draw) returns: the drawing on one canvas.

Its members, by what you do with them:

- Change shapes (add, change, move in the stack): [`Drawing.update`](#drawingupdate); remove them:
 [`Drawing.remove`](#drawingremove); copy them: [`Drawing.duplicate`](#drawingduplicate). One undo step per call; [`Drawing.undo`](#drawingundo) and [`Drawing.redo`](#drawingredo).
- Select: [`Drawing.select`](#drawingselect), and read what is selected in [`Drawing.selection`](#drawingselection).
- Read the shapes you name: [`Drawing.getByIds`](#drawinggetbyids).
- Read every shape, to show or download them: [`Drawing.shapes`](#drawingshapes), [`Drawing.toSVG`](#drawingtosvg),
 [`Drawing.toBlob`](#drawingtoblob) and [`Drawing.toJSON`](#drawingtojson).
- Change the canvas: how it shows the drawing (the fit, the zoom and the scrolled place) with
 [`Drawing.changeCanvas`](#drawingchangecanvas), read in [`Drawing.view`](#drawingview). Apart from it, as they are about
 what the next press draws: the tool and the pen ([`Drawing.tool`](#drawingtool), [`Drawing.color`](#drawingcolor),
 [`Drawing.fill`](#drawingfill), [`Drawing.lineWidth`](#drawinglinewidth)). And what is shown besides the shapes
 ([`Drawing.preview`](#drawingpreview), [`Drawing.redraw`](#drawingredraw)).
- Hear what changed on this drawing: [`Drawing.onChange`](#drawingonchange).

Each member works on its own: it needs no other member to be called first, and acts only on
what you pass it. [`Drawing.update`](#drawingupdate) changes the shapes it names, selected or not, and
[`Drawing.select`](#drawingselect) changes only the selection.

A shape is named by its id, a string that stays the same for as long as the shape is in the
drawing, whatever changes: keep it for as long as you like. A method that takes ids skips one
that is not in the drawing, and says so in what it returns. To hit-test the shapes, use
[`shapeAt`](#shapeat).

#### `Drawing.active`

```ts
readonly active: boolean;
```

`true` while a drag is in progress

#### `Drawing.cancel`

```ts
cancel(): void;
```

Cancels the drag in progress and clears the preview. Nothing the drag did stays in the drawing or in the undo history

#### `Drawing.canRedo`

```ts
readonly canRedo: boolean;
```

`true` if there is something to redo. Read it in [`Drawing.onChange`](#drawingonchange) to disable a Redo button

#### `Drawing.canUndo`

```ts
readonly canUndo: boolean;
```

`true` if there is something to undo. Read it in [`Drawing.onChange`](#drawingonchange) to disable an Undo button

#### `Drawing.changeCanvas`

```ts
changeCanvas(change: CanvasChange): void;
```

Changes how the canvas shows the drawing: the fit, the zoom and the scrolled place, in one
call.

It is only the view: the shapes, the selection, the tool, the preview and the undo history stay
as they are, and no undo step is made. It needs nothing else to be called first.
[`Drawing.onChange`](#drawingonchange) gets `view: true` once if the view changed. On a sheet, the view never
shows anything outside the drawing, unless [`DrawOptions.panMargin`](#drawoptionspanmargin) lets it; an infinite
canvas has no outside.
```ts
drawing.changeCanvas({ zoom: 2 }); // around the middle of the view
drawing.changeCanvas({ zoom: drawing.view.zoom * 1.25, at: drawing.pointOf(event) }); // around the pointer
drawing.changeCanvas({ scrollBy: { x: 0, y: 400 } }); // 400 CSS pixels further down
drawing.changeCanvas({ fit: "width" });
drawing.changeCanvas({ reset: true }); // zoom 1, back where it starts
```

The tool and the pen ([`Drawing.tool`](#drawingtool), [`Drawing.color`](#drawingcolor), [`Drawing.fill`](#drawingfill),
[`Drawing.lineWidth`](#drawinglinewidth)) are not part of it: they say what the next press draws, not how the
canvas shows the drawing, so each keeps a property of its own.

| Parameter | |
| --- | --- |
| `change` | What to change: only the properties given change (see [`CanvasChange`](#canvaschange)). |

**Throws:**

- `TypeError`, and changes nothing, if `change` is not an object, `reset` is not a
  boolean, `fit` has another form, `at` or `scrollBy` is not an object, or a number of `zoom`,
  `at` or `scrollBy` is not a number
- `RangeError`, and changes nothing, if such a number is not finite, a `fit` width is
  not greater than zero, or `fit` is `"contain"` or `"width"` on an infinite canvas

#### `Drawing.color`

```ts
color: string;
```

The color of the next line (a CSS color) that `penTool`, `lineTool`, `polylineTool` and
`shapeTool` draw, unless the tool was made with its own `strokeStyle`. Default `"#000"`. The
line being drawn and the shapes already drawn keep their color, and setting it makes no undo
step and no call of [`Drawing.onChange`](#drawingonchange). To recolor a shape, use [`Drawing.update`](#drawingupdate).

**Throws:**

- `TypeError` when set to something that is not a string
- `RangeError` when the string is longer than 200 characters

#### `Drawing.destroy`

```ts
destroy(): void;
```

Removes the listeners and observers. After `destroy()`, setters and mutating methods are
no-ops, and the listeners of [`Drawing.onChange`](#drawingonchange) are not called again.

It takes back everything [`draw`](#draw) did to the canvas. Call it before you drop the canvas, or
to attach another drawing to the same canvas.

#### `Drawing.duplicate`

```ts
duplicate(ids: readonly string[], options?: {
    offset?: {
      x: number;
      y: number;
    };
  }): string[];
```

Adds a copy of each of the shapes, as one undo step, with one call of
[`Drawing.onChange`](#drawingonchange). The copies get new ids and are put together just above the topmost
of the shapes, in the same order as the shapes.

A copy has everything the shape has (the path, the style, the text or the image, the motion,
and whether it is hidden or locked) but its id and its place. The selection does not change.

The copy of a whole group ([`Drawing.group`](#drawinggroup)) is a new group, and so are the groups inside
it, with the same motions; its hidden and locked shapes are copied too. The copy of a part of a
group is in that group, and moves with it.
```ts
// duplicate what is selected, and select the copies
drawing.select(drawing.duplicate(drawing.selection.ids));
```

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups to copy, in any order. An id that is not in the drawing is skipped. |
| `options` | `offset` is how far from its shape each copy is put, in drawing units. Default `{ x: 16, y: 16 }`, to the right and down. |

**Returns:** The ids of the copies, bottom to top. It is empty, with no undo step and no call of
`onChange`, when no shape was copied, and for a drawing that is destroyed

**Throws:**

- `TypeError`, and writes nothing, if `ids` is not an array of strings, or `offset` is
  not an object with two numbers
- `RangeError`, and writes nothing, if a number of `offset` is not finite

#### `Drawing.fill`

```ts
fill: string | null;
```

The fill color (a CSS color) of the next line or shape that `penTool`, `polylineTool` and
`shapeTool` (unless made with its own `fillStyle`) draw, or `null` for no fill. Default
`null`. A line that does not end where it starts is filled the way the canvas and SVG fill an
open path: as if its last point were joined to its first by a line that is not drawn. The line itself
stays open. `lineTool` draws one straight piece, which has no inside, and does not read it.
Shapes already drawn and shapes being drawn keep their fill, and setting it makes no undo
step and no call of [`Drawing.onChange`](#drawingonchange). To recolor a shape, use [`Drawing.update`](#drawingupdate).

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

#### `Drawing.getByIds`

```ts
getByIds(ids: readonly string[]): ShapeData[];
```

The shapes with these ids, in the order of `ids`: to read a shape a row of a list stands for,
or the shapes another part of your UI keeps the ids of.

An id that is not in the drawing is left out, so `getByIds([id])[0]` is `undefined` for a
shape that is gone. The shapes are the same objects as in [`Drawing.shapes`](#drawingshapes). The id of a
group ([`Drawing.group`](#drawinggroup)) gives its shapes, bottom to top, the hidden and locked ones too.

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups, in the order you want them. |

**Returns:** The shapes that are in the drawing, in the order of `ids`

**Throws:** `TypeError` if `ids` is not an array of strings

#### `Drawing.group`

```ts
group(ids: readonly string[]): string | null;
```

Puts the shapes in one new group. Returns its id, or null when there is nothing to group. One
undo step, with one call of [`Drawing.onChange`](#drawingonchange); the selection does not change.

[`moveTool`](#movetool) selects the shapes of a group together, so they are moved and resized
together. In code, the id of a group stands for the ids of its shapes in
[`Drawing.select`](#drawingselect), [`Drawing.update`](#drawingupdate), [`Drawing.remove`](#drawingremove),
[`Drawing.duplicate`](#drawingduplicate), [`Drawing.getByIds`](#drawinggetbyids) and here.

- The group is only the [`ShapeData.groups`](#shapedata) of its shapes: it is saved, undone and sent
 with them, and is gone with the last of them.
- A group whose shapes are all given stays, inside the new one. A shape of a group given only
 in part leaves that group. If all the shapes are inside one group, the new one is made
 inside it.
- The hidden and locked shapes of a group come along when all its other shapes are given.
- The shapes are put together in the stack, right below the topmost of them, in the order they
 have.
```ts
const word = drawing.group(drawing.selection.ids);
if (word) {
  drawing.update([{ id: word, transformBy: new DOMMatrix().translate(40, 0) }]); // move it
  drawing.select(drawing.duplicate([word])); // copy it, and select the copy
  drawing.ungroup([word]); // loose shapes again
}
```

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups, in any order. An id that is not in the drawing is skipped. |

**Returns:** The id of the new group. When the shapes are one whole group already, nothing is
written, and it is the id of that group. `null`, with nothing written, for fewer than two
shapes, and for a drawing that is destroyed

**Throws:**

- `TypeError`, and writes nothing, if `ids` is not an array of strings
- An error that `isValidationError` recognizes, and writes nothing, if a shape would be
  in more than 32 groups

#### `Drawing.height`

```ts
readonly height: number;
```

The height of the drawing, in drawing units. `Infinity` for an infinite canvas

#### `Drawing.lineWidth`

```ts
lineWidth: number;
```

The width of the next line, in drawing units. It works like [`Drawing.color`](#drawingcolor), with the
tool's own `lineWidth` instead of `strokeStyle`. Default 2.

**Throws:**

- `TypeError` when set to something that is not a number
- `RangeError` when set to something that is not a finite number greater than 0

#### `Drawing.onChange`

```ts
onChange(listener: (change: DrawingChange) => void): () => void;
```

Calls `listener` after the drawing changed here, with what changed ([`DrawingChange`](#drawingchange)):
after a tool drew, erased, moved or selected, after [`Drawing.update`](#drawingupdate),
[`Drawing.remove`](#drawingremove), [`Drawing.duplicate`](#drawingduplicate), [`Drawing.select`](#drawingselect), `undo()` and `redo()`, and after the view
changed ([`Drawing.changeCanvas`](#drawingchangecanvas), or a gesture of [`zoomGestures`](#zoomgestures)). Returns a
function that stops the calls.

Use it to keep your UI in step (the Undo button, a list of the shapes, the color of the
selected shape, the zoom shown), to save after each change, and to send the changed shapes to
the other copies of the drawing.
```ts
const stop = drawing.onChange((change) => {
  undoButton.disabled = !drawing.canUndo;
  if (!drawing.active && Object.keys(change.shapes).length > 0) save(JSON.stringify(drawing));
  if (change.selection) showSelection(drawing.selection);
  if (change.view) showZoom(drawing.view.zoom);
});
```

- It is called for what is done on this drawing, by the person at it or by your code.
- While a tool is pressed ([`Drawing.active`](#drawingactive) is `true`) it is also called, each time the
 canvas is drawn (once a frame; a resize or [`Drawing.redraw`](#drawingredraw) draws it again), when the
 shapes the canvas shows change: with those shapes, by id, as the canvas shows them. A line the pen is drawing is the straight lines between its points; moved shapes
 have their new `transform`, and shapes being erased are `null`. Meanwhile
 [`Drawing.shapes`](#drawingshapes), [`Drawing.getByIds`](#drawinggetbyids), `toJSON()` and the undo history stay as
 they were before the press, so do not save or send these calls as they are: skip them with
 `drawing.active`, as the example does, or draw them on the canvas of the others only.
- When the press ends (`active` is `false` again), one call tells all the changes the press
 made, as saved (a pen line is its smooth curve), and the shapes told while it was pressed
 that did not end up changed (a shape moved back to where it was, or a draft that came to
 nothing) with their saved value, or `null` if the shape is not in the drawing. A press that
 is cancelled (`pointercancel`, or a change of `tool`) makes one call with the shapes told
 while it was pressed, back as they are (and the ones your code wrote meanwhile), and none
 if there are none. So a call when `active` is `false` may tell a shape as it already was:
 compare it with what you have, if you must know. The selection and the view come when they
 change.
- [`Drawing.update`](#drawingupdate), [`Drawing.remove`](#drawingremove), [`Drawing.duplicate`](#drawingduplicate), `undo()` and `redo()` called while a tool is
 pressed change the drawing at once, but `onChange` tells their shapes in the call made when
 the press ends.
- Something that changed nothing makes no call, and setting the tool, the pen or a preview
 makes none. It is not called at once: read the drawing yourself to set up your UI.
- The listener may call the methods of the drawing.

| Parameter | |
| --- | --- |
| `listener` | Called with what changed. |

**Returns:** A function that stops the calls. Calling it again does nothing

**Throws:** `TypeError` if `listener` is not a function

#### `Drawing.pointOf`

```ts
pointOf(event: Readonly<{
    clientX: number;
    clientY: number;
  }>): DOMPoint;
```

Converts viewport coordinates (such as a `MouseEvent`, `PointerEvent`, `Touch`, or `{ clientX, clientY }`) to a point in the drawing's coordinates, through the zoom

| Parameter | |
| --- | --- |
| `event` | The event, touch or object that has the `clientX` and `clientY` of the point. |

**Returns:** The point in the drawing's coordinates

#### `Drawing.preview`

```ts
preview(shape: ShapeDraft): void;
preview(shape: null): void;
```

Shows one shape on top without adding it (not in `shapes`, no undo step, no call of
[`Drawing.onChange`](#drawingonchange)): the draft of a tool of your own while it is dragged (see
[`Tool`](#tool)). The next `preview`, `preview(null)` or `cancel()` replaces it.

| Parameter | |
| --- | --- |
| `shape` | What to draw ([`ShapeDraft`](#shapedraft)): `d`, and any of `style` and `transform`, as for a new shape of [`Drawing.update`](#drawingupdate) but with no `id`. `z`, `hidden` and `locked` are not read. |

**Returns:** Nothing: a preview is not a shape, so it has no id.

**Throws:**

- An error that `isValidationError` recognizes, for invalid path data, style or transform.
- `TypeError` if `shape` is neither an object with a `d` nor `null`

Clears the preview. Does nothing if there is none

| Parameter | |
| --- | --- |
| `shape` | `null`, to clear the preview. |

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
remove(ids: readonly string[]): string[];
```

Removes the shapes with these ids, as one undo step, with one call of [`Drawing.onChange`](#drawingonchange).

It needs nothing else to be called first: a shape is removed whether or not it is selected,
and the tool and a preview stay as they are (a removed shape leaves the selection). It is one
undo step of its own, also while a tool is pressed, and `undo()` brings the shapes back with
the same ids and the same place in the stack.
```ts
drawing.remove([id]);
drawing.remove(drawing.shapes.map((shape) => shape.id)); // every shape
```

When a whole group is removed, by its id or by the ids of all its shapes that are not hidden or
locked, its hidden and locked shapes go with it.

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups to remove, in any order. |

**Returns:** The ids of the shapes removed. An id that no shape in the drawing has is left out, and
a call that removes nothing makes no undo step and no call of `onChange`

**Throws:** `TypeError`, and removes nothing, if `ids` is not an array of strings

#### `Drawing.select`

```ts
select(ids: readonly string[]): boolean;
```

Selects these shapes and no others; `[]` selects nothing. It changes only the selection:
nothing is written, no undo step is made, and no other member needs it to have been called.
[`Drawing.onChange`](#drawingonchange) gets `selection: true` if the selection changed.

An id that cannot be selected is left out, and the others are selected: an id that no shape
in the drawing has, and the id of a hidden or locked shape. An id named twice counts once.
The id of a group ([`Drawing.group`](#drawinggroup)) selects its shapes that are not hidden or locked; it
is left out when there are none.

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups, in any order. |

**Returns:** `true` if every id was selected, `false` if some were left out

**Throws:** `TypeError` if `ids` is not an array of strings

#### `Drawing.selection`

```ts
readonly selection: ShapeSelection;
```

The selected shapes: their ids, the shapes themselves and the box around them. Read it to
show the selection. [`moveTool`](#movetool) and [`editTool`](#edittool) select the shapes that are pressed,
and [`Drawing.select`](#drawingselect) selects from your code.

No other member reads it: [`Drawing.update`](#drawingupdate) and the others take the ids they act on, so a
shape can be changed whether or not it is selected.

The selection belongs to the drawing, not to the tool, and stays when you change the tool. A
shape leaves it when it is removed, hidden or locked; the other shapes stay selected. It is
not saved, not sent and not an undo step, so it is not a property of [`ShapeData`](#shapedata).
[`moveTool`](#movetool) and [`editTool`](#edittool) draw a dashed frame around it; with another tool, or
none, nothing marks it, so mark it your own way (see [`DrawOptions.afterDraw`](#drawoptionsafterdraw)).

#### `Drawing.shapes`

```ts
readonly shapes: readonly ShapeData[];
```

Every shape of the drawing, bottom to top: what is drawn, as plain JSON ([`ShapeData`](#shapedata)).
Read it to show the shapes in your own way (a list of layers: `[...shapes].reverse()` is top
to bottom), to tell whether the drawing is empty (`shapes.length === 0`), and to download or
send the whole drawing.

The order is the order of `z`: the place of a shape in the stack is its `z`, not its index
here, so moving a shape changes its own `z` alone, and a list needs no sort. It is the same
array until the drawing changes, and a shape that did not change is the same object in the
next array. A line that a tool is still drawing is not in it until the drag ends. To read the
shapes you name, use [`Drawing.getByIds`](#drawinggetbyids); what is selected is [`Drawing.selection`](#drawingselection).

#### `Drawing.toBlob`

```ts
toBlob(options?: ToBlobOptions): Promise<Blob>;
```

The drawing as an image. PNG unless `options.type` says otherwise.

It follows `canvas.toBlob`, and uses `OffscreenCanvas` where the browser has it. An image
cannot be loaded back into a drawing: to edit a drawing again later, save it with
[`Drawing.toJSON`](#drawingtojson). To have a picture under the lines in the image, pass the same function
as [`DrawOptions.beforeDraw`](#drawoptionsbeforedraw) to `beforeDraw` here.

A very large image is made smaller to fit what browsers can draw: when the image (the width
and height of the drawing × `scale`) would have more than 16,777,216 pixels, or more than
16,384 pixels on a side, `scale` is lowered until it fits. The image is then smaller than the
drawing × `scale`. The SVG of [`Drawing.toSVG`](#drawingtosvg) has no such limit.

| Parameter | |
| --- | --- |
| `options` | The names follow `canvas.toBlob`. `type`: the image format (a MIME type; default `"image/png"`; a format the browser cannot produce falls back to PNG). `quality`: 0 to 1, for lossy formats such as JPEG and WebP. `scale`: the pixel scale factor (default 1); the image is the drawing's width and height × `scale` pixels (on an infinite canvas, those of what is drawn, as for [`Drawing.toSVG`](#drawingtosvg)). `beforeDraw`: called after the background and before the shapes, as on the screen. |

**Returns:** A promise of the image, a `Blob`

#### `Drawing.toJSON`

```ts
toJSON(): DrawingData;
```

The drawing as plain data, for saving: the size, the background and the shapes.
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

The browser makes the SVG (`XMLSerializer`), so the same drawing can be written a little
differently in another browser: compare drawings with [`Drawing.toJSON`](#drawingtojson). A hidden shape is not in it. The
shadow, the blur and the adjusted colors of a shape are a `<filter>` (SVG 1.1), whose id is
`p2d-` and the id of the shape. An SVG
cannot be loaded back into a drawing: to edit a drawing again later, save it with
[`Drawing.toJSON`](#drawingtojson).

A sheet is exported at its size. An infinite canvas is exported as what is drawn: the box
around the shapes that are not hidden, as they are drawn (line widths, shadows and blurs included), with 16
drawing units more on each side, rounded out to whole units. That box is the `viewBox` (its origin can be negative), and
the background fills it. With no shapes, it is 1 × 1 unit at `(0, 0)`. [`Drawing.toBlob`](#drawingtoblob)
gives the same part.

| Parameter | |
| --- | --- |
| `options` | `precision`: the number of decimal places for numbers (0 to 20, default 6); path data is written as is, without rounding. `theme`: the colors for a light or a dark background, or for both. `background: false`: without the background. |

**Returns:** The SVG text of the drawing

**Throws:**

- `RangeError` if `precision` is not an integer from 0 to 20
- `TypeError` if `theme` or `background` is another value

#### `Drawing.undo`

```ts
undo(): void;
```

Undoes the last step. Does nothing if there is nothing to undo.

One drag of a tool, one [`Drawing.update`](#drawingupdate), one [`Drawing.remove`](#drawingremove) and one
[`Drawing.duplicate`](#drawingduplicate) are each one undo step, however many shapes they change; 200 steps are kept unless
[`DrawOptions.historyLimit`](#drawoptionshistorylimit) says otherwise. Undo brings back what was removed, with the
same ids. The canvas is redrawn at most once per animation frame, so call
[`Drawing.redraw`](#drawingredraw) right after if you read pixels at once.

#### `Drawing.ungroup`

```ts
ungroup(ids: readonly string[]): string[];
```

Undoes the outermost group of the shapes. Returns the ids of the groups it undid. One undo
step, with one call of [`Drawing.onChange`](#drawingonchange); the selection does not change.

It undoes one level of each group that is given whole, by its id or by the ids of all its
shapes that are not hidden or locked. The groups inside it stay groups, and the groups around
it keep its shapes. Groups inside each other that have exactly the same shapes are undone
together. A group given only in part, or with one shape left, is left as it is. The motion of a
group goes away with it; those of its shapes and of the groups inside it stay.

| Parameter | |
| --- | --- |
| `ids` | The ids of the shapes or groups, in any order. An id that is not in the drawing is skipped. |

**Returns:** The ids of the groups undone. It is empty, with no undo step and no call of
`onChange`, when there was none, and for a drawing that is destroyed

**Throws:** `TypeError`, and writes nothing, if `ids` is not an array of strings

#### `Drawing.update`

```ts
update(shapes: readonly (ShapeUpdate | ShapeDraft)[]): string[];
```

Writes shapes, as one undo step, with one call of [`Drawing.onChange`](#drawingonchange): each item with an
`id` is merged into the shape with that id, or added as a new shape if no shape has that id
yet, and each item without an `id` is added as a new shape with an id the drawing makes. The
items are the shapes as you want them: each one is a [`ShapeData`](#shapedata) with only the
properties to change. To remove shapes, use [`Drawing.remove`](#drawingremove).

- The shape with the item's `id` gets the properties the item names, and keeps the others.
 A [`ShapeData`](#shapedata) can be passed as it is.
- If no shape has the `id`, a new shape is added with it: on top unless the item has a `z`,
 not hidden and not locked unless it says so, and with no `transform` unless it has one. It
 needs `d`. You can choose the id: any string of 1 to 64 letters, digits, `_` or `-` that no
 other shape has, such as `crypto.randomUUID()`.
- An item without an `id` (a [`ShapeDraft`](#shapedraft)) is always a new shape, with the same
 defaults, and needs `d`. Its id is made by the drawing, as for the shapes a tool draws; the
 return value has it. Items with and without ids can be mixed in one call.
- `z` moves a shape in the stack: `{ above: id }` or `{ below: id }`.
- `transformBy` moves, resizes or turns a shape from where it is.
- An item with the `id` of a group ([`Drawing.group`](#drawinggroup)) takes `transformBy`, `style`,
 `hidden` and `locked`, and writes them to every shape of the group, the hidden and locked
 ones too. Its `motion` moves the group as one ([`ShapeMotion`](#shapemotion)), and leaves the motions
 of its shapes. An id that a shape has always means the shape.

It needs nothing else to be called first, and changes nothing but the shapes it names: a shape
changes whether or not it is selected, and the selection, the tool and a preview stay as they
are. It is one undo step of its own, also while a tool is pressed. The items are written in
their order, so an item can name a shape that an earlier one added or moved, and a shape that
two items move with `transformBy` (by its own id and by its group, say) moves twice. If a shape
already is as asked, nothing happens for it, and a call that changes nothing makes no undo
step and no call of `onChange`.
```ts
const id = crypto.randomUUID();
drawing.update([{ id, d: "M10 10h80v60h-80z", style: { strokeStyle: "#000" } }]); // adds it
const [made] = drawing.update([{ d: "M0 0L50 50", style: { strokeStyle: "#000" } }]); // adds it with an id of the drawing's
drawing.update([{ id, style: { fillStyle: "red" } }, { id: otherId, style: { fillStyle: "red" } }]);
drawing.update([{ id, transform: [1, 0, 0, 1, 40, 0] }]); // 40 to the right of its path data
drawing.update([{ id, transformBy: [1, 0, 0, 1, 40, 0] }]); // 40 to the right of where it is
drawing.update([{ id, transformBy: new DOMMatrix().scale(2, 2, 1, x, y) }]); // twice the size, around x, y
drawing.update([{ id, z: { below: otherId } }]);
```

| Parameter | |
| --- | --- |
| `shapes` | The shapes to write: each with its `id` ([`ShapeUpdate`](#shapeupdate)), or without one ([`ShapeDraft`](#shapedraft)) to add it as a new shape. |

**Returns:** The ids of the shapes written, in the order of `shapes`: the `id` of an item that has
one, the id the drawing made for an item that has none. It has one id for every item, also for
a shape that was already as asked. It is empty for a drawing that is destroyed.

**Throws:**

- An error that `isValidationError` recognizes (its `name` is `"ValidationError"`), and
  writes nothing, if an id, a path data, a style or a `z` string is invalid. Its message names
  the item (such as `shapes[1]`) and says what is wrong, and its `issues` have the same for code
  (for path data, the `offset` of the character)
- `RangeError`, and writes nothing, for a `transform` or `transformBy` with a number
  that is not finite, or a `z` of `{ above }` or `{ below }` that names no shape in the drawing
- `TypeError`, and writes nothing, if `shapes` is not an array of objects, an `id` is not
  a string, an item without an `id` or for a shape that is not in the drawing has no `d`, or a
  property has another type than [`ShapeProps`](#shapeprops) gives it (a `d` that is neither a string nor a function, such as
  a `Path2D`; a `style` that is not an object; a `transform` that is not 6 numbers; a `z` of
  another form; a `hidden` or `locked` that is not a boolean), an item has both `transform` and
  `transformBy`, or an item for a group has a property a group does not take. Its message names
  the item too

#### `Drawing.view`

```ts
readonly view: CanvasView;
```

How the canvas shows the drawing now: the fit, the zoom and the largest zoom. Read it to show
the zoom (`` `${Math.round(drawing.view.zoom * 100)}%` ``) or to disable a button at the
largest zoom. Change it with [`Drawing.changeCanvas`](#drawingchangecanvas).

#### `Drawing.width`

```ts
readonly width: number;
```

The width of the drawing, in drawing units. `Infinity` for an infinite canvas:
`Number.isFinite(drawing.width)` tells a sheet from an infinite canvas

### `DrawingChange`

```ts
interface DrawingChange { … }
```

What changed, for the listener of [`Drawing.onChange`](#drawingonchange): the shapes, the selection and the
view, as they were changed on this drawing (by the person at it, or by your code).

| Member | Type | |
| --- | --- | --- |
| `selection` | `boolean` | `true` if the selection changed (which shapes are selected, or a selected shape): read [`Drawing.selection`](#drawingselection) again |
| `shapes` | `ShapeChanges` | The shapes that changed, by id: a shape that was added or changed, whole, or `null` for one that is gone. Empty when no shape changed. Save them, or send them to the other copies of the drawing, when [`Drawing.active`](#drawingactive) is `false`: while a tool is pressed they are the shapes as the canvas shows them, which the press has not saved yet |
| `view` | `boolean` | `true` if the zoom, the fit or the scrolled place of the view changed: read [`Drawing.view`](#drawingview) again |

### `DrawingData`

```ts
interface DrawingData { … }
```

**Examples:** [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](../../../../demo/examples/open-in-dialog/main.ts)), [react](../../../../demo/examples/react/DrawingApp.tsx)

A saved drawing: what [`Drawing.toJSON`](#drawingtojson) returns, and what the `data` option of [`draw`](#draw)
takes.

`JSON.stringify(drawing)` gives the drawing as text (it calls `toJSON()`), and `data` starts a
drawing from it again. Keep it wherever text goes: `localStorage`, a file, a database. To save
after every change, save in [`Drawing.onChange`](#drawingonchange) when a shape changed and no tool is pressed
(`!drawing.active && Object.keys(change.shapes).length > 0`): a stroke that is still being drawn
comes when it ends, and a change of the selection or the view alone has no shapes.

It is plain JSON (`JSON.stringify` and `JSON.parse` keep all of it) with a `schema` number, the
number of the format. It holds the size (or that the drawing is an infinite canvas), the
background and every shape, each with its style, its place and its flags. It does not hold the
undo history, a line a tool is still drawing or the preview. A loaded drawing starts with nothing
to undo, and uses its own size and background, not the `width`, `height` and `background`
options: data saved with a size opens as a sheet of that size, and data of an infinite canvas
opens as an infinite canvas.

What is in it is described by a JSON Schema, `drawingSchema` of
`path2draw/schema/drawing/v2`, which checks a drawing without a canvas. Only `schema` is part of
this type: to change a drawing, use [`Drawing.update`](#drawingupdate). `JSON.parse(text) as DrawingData` is
a safe cast, because `draw` checks the value.

Data saved by one version of path2draw is read by every later version: when the format changes,
`schema` goes up, and the older numbers are still read. An older version is not promised to read
data from a newer one. `toJSON()` writes `schema: 2`, also for a drawing loaded from
`schema: 1` (what 0.0.10 and earlier save). 0.0.10 and earlier do not read `schema: 2`. A pen
line kept as points (`"stroke"`) by an earlier version is read as the path the pen writes now:
its points become path data, and its pressures are dropped.

Data you do not trust can be passed in. `draw` checks all of it before it touches the canvas, and
throws a [`ValidationError`](#validationerror) if something is wrong. Loading runs no code and puts no string
of the data into the page. It does not limit the size, so limit the length of the text yourself
where that matters. `data` is an option of `draw`, so to load another drawing into the same
canvas, call [`Drawing.destroy`](#drawingdestroy) and attach again.

| Member | Type | |
| --- | --- | --- |
| `schema` | `number` | The number of the format the data is in: `2` from `toJSON()`, and `1` or `2` read |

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

To outline the selected shapes in your own way (for example with `moveTool({ frame: false })`),
read [`Drawing.selection`](#drawingselection) here. This function first runs inside `draw`, before `draw`
returns, so keep the drawing in a `let` and draw nothing while it is unset. Then, for each of
the selected `shapes`, apply its `transform` with `ctx.transform(...transform)` if there is
one, and call `ctx.stroke(new Path2D(d))`. It runs after every redraw, so the outline follows
a shape while it is dragged.

| Parameter | |
| --- | --- |
| `ctx` | The context to draw on, in drawing coordinates. |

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

| Parameter | |
| --- | --- |
| `ctx` | The context to draw on, in drawing coordinates. |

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

How the drawing fits the canvas at zoom 1, as for the `fit` of [`CanvasChange`](#canvaschange). Default
`"contain"` for a sheet, and one drawing unit per CSS pixel for an infinite canvas, where only
`{ width }` can be given

#### `DrawOptions.height`

```ts
height?: number;
```

The height of the drawing, in drawing units, given with `width`

#### `DrawOptions.historyLimit`

```ts
historyLimit?: number;
```

The number of undo steps kept (an integer of 0 or more). Default 200. One drag, one `update` and one `remove` are each one step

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

The largest zoom [`Drawing.changeCanvas`](#drawingchangecanvas) allows (a finite number of at least 1).
Default 8, or `zoomGestures({ max })` if that is larger and `maxZoom` is omitted

#### `DrawOptions.panMargin`

```ts
panMargin?: number;
```

How far the view may be scrolled past the edges of the drawing: a number from 0 to 1. Default:
none, so the view never leaves the drawing, and a drawing smaller than the view sits at the
left or top.

It is for a canvas that is larger than the drawing and shows it like a sheet of paper on a
desk, with `fit: { width }`. With a number, on each axis:

- A drawing smaller than the view starts in the middle of the canvas instead of at the left or
 top (also with 0).
- [`Drawing.changeCanvas`](#drawingchangecanvas) (`scrollBy`, and `zoom` with `at`), two fingers, and a drag with
 the middle button or with Space held down may move the view past each edge of the drawing
 by this fraction of the view or of the drawing, whichever is shorter. With 0.5, an edge of
 the drawing can come to the middle of the canvas and no further, so part of the drawing is
 always in view. With 0, a drawing smaller than the view stays in the middle.
- The wheel of [`zoomGestures`](#zoomgestures) still stops at the edges of the drawing.

Until the view is zoomed or scrolled, it follows the canvas: when the canvas is resized or
the fit is changed, the drawing is put back where it starts (in the middle, when it is
smaller). `changeCanvas({ reset: true })` goes back to that state. Nothing is drawn outside the
drawing but the frame and the handles of the selection.

It needs a sheet: on an infinite canvas (no `width` and `height`), which has no edges, it is a
`RangeError`.

#### `DrawOptions.tool`

```ts
tool?: Tool | null;
```

The tool that handles the next press. `null` (the default) means the canvas only displays

#### `DrawOptions.width`

```ts
width?: number;
```

The width of the drawing, in drawing units: with `height`, the drawing is a sheet of paper of
that size. Without both, it is an infinite canvas (see [`draw`](#draw)). The drawing starts blank,
unless `data` is given

#### `DrawOptions.zoom`

```ts
zoom?: ZoomGestures | null;
```

Gestures that zoom and scroll the view: pass `zoomGestures()` for Ctrl or ⌘ + wheel, a pinch
and two-finger scrolling. Default: none (`drawing.changeCanvas` still works)

### `EditToolOptions`

```ts
interface EditToolOptions { … }
```

What `editTool` takes. Every option has a default, so `editTool()` works.

| Member | Type | |
| --- | --- | --- |
| `color?` | `string` | The color of the point handles, control points, chosen segments and the dashed frame around the selected shape (a CSS color). Unlike `moveTool`'s `frame`, it cannot be turned off because the handles are required to edit points. Default `"#2563eb"` |
| `textLabel?` | `string` | The accessible name of the text field that a double click on a text opens, which screen readers say. Default `"Text"` |
| `tolerance?` | `number \| ((event: PointerEvent) => number)` | How far from a shape a press still selects it (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 |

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

| Member | Type | |
| --- | --- | --- |
| `frame?` | `string \| false` | The color of the dashed frame the tool draws around the selection, and of the box around each shape while several are selected (a CSS color), or `false` for neither, when you show the selection yourself. Unlike `editTool`'s `color` (which also colors the point handles and cannot be turned off), `frame` controls only the selection outline. Default `"#2563eb"` |
| `resize?` | `boolean` | `false` leaves out the handles at the corners of the selection that resize it, and the two-finger resize of `zoomGestures`. Default `true` |
| `rotate?` | `boolean` | `false` leaves out the round handle above the selection that rotates it. It is also left out with `frame: false`. Default `true` |
| `tolerance?` | `number \| ((event: PointerEvent) => number)` | How far from a shape still counts as a hit (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 |

### `PathStyle`

```ts
interface PathStyle { … }
```

**Examples:** [color-and-width](https://kmk2t.github.io/path2draw/examples/color-and-width/) ([source](../../../../demo/examples/color-and-width/main.ts))

How a shape is painted. The names and values follow `CanvasRenderingContext2D` (`lineDash` is
what `setLineDash` takes, `fillRule` what `fill` takes).

A shape with neither `fillStyle` nor `strokeStyle` draws nothing and cannot be hit.

A shape has one shadow, of all that is drawn of it (the fill, the line, the words or the
picture). The shadow and the blur are in drawing units, whatever the `transform` of the shape: a
shape that is turned or made larger keeps its shadow in the same direction and at the same
distance. A shadow with no `shadowBlur` and no offset is right behind the shape, and is not
drawn. A blurred shape throws a blurred shadow. Neither changes where the shape is hit: it is
hit as it is without them. They are on the canvas, in [`Drawing.toBlob`](#drawingtoblob) and in
[`Drawing.toSVG`](#drawingtosvg) alike.

[`Drawing.update`](#drawingupdate) and [`Drawing.preview`](#drawingpreview) take an object literal
without this type. Name the type when you keep a style in a variable, because TypeScript widens
`lineCap: "round"` to `string`, and those methods reject it: `const style: PathStyle = { lineCap:
"round" }`, or `{ lineCap: "round" } satisfies PathStyle`.

| Member | Type | |
| --- | --- | --- |
| `blur?` | `number` | How soft the shape itself is, in drawing units, 0 or more, as the length of `blur()` in CSS. Default 0, a sharp shape |
| `fillRule?` | `"nonzero" \| "evenodd"` | Which parts count as inside when filling. Default `"nonzero"` |
| `fillStyle?` | `string` | The fill color (a CSS color). Without it the shape is not filled |
| `globalAlpha?` | `number` | Opacity, from 0 to 1. Default 1 |
| `lineCap?` | `"butt" \| "round" \| "square"` | The shape of the line ends. Default `"butt"` |
| `lineDash?` | `readonly number[]` | Lengths of dashes and gaps in turn, in drawing units, as for `setLineDash`. Default `[]`, a solid line |
| `lineDashOffset?` | `number` | Where the dash pattern starts along the line. Default 0 |
| `lineJoin?` | `"bevel" \| "round" \| "miter"` | The shape of the corners. Default `"miter"` |
| `lineWidth?` | `number` | The line width, in drawing units. Default 1 |
| `miterLimit?` | `number` | How far a `"miter"` corner may extend before it is cut off. Default 10 |
| `shadowBlur?` | `number` | How soft the edge of the shadow is, in drawing units, 0 or more. Default 0, a sharp edge |
| `shadowColor?` | `string` | The color of the shadow (a CSS color, with its opacity). Without it the shape has no shadow |
| `shadowOffsetX?` | `number` | How far to the right the shadow is, in drawing units; negative for the left. Default 0 |
| `shadowOffsetY?` | `number` | How far down the shadow is, in drawing units; negative for up. Default 0 |
| `strokeStyle?` | `string` | The line color (a CSS color). Without it the outline is not drawn |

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

### `ShapeAlignment`

```ts
type ShapeAlignment = "left" | "center" | "right" | "top" | "middle" | "bottom" | "spaceHorizontally" | "spaceVertically";
```

How [`alignShapes`](#alignshapes) lines shapes up.

- `"left"`, `"center"`, `"right"`: their left edges, their middles or their right edges on one
 vertical line.
- `"top"`, `"middle"`, `"bottom"`: their top edges, their middles or their bottom edges on one
 horizontal line.
- `"spaceHorizontally"`, `"spaceVertically"`: equal gaps between them, from left to right or from
 top to bottom.

### `ShapeChanges`

```ts
type ShapeChanges = Readonly<Record<string, ShapeData | null>>;
```

Shapes by id, to carry changes between copies of a drawing: a [`ShapeData`](#shapedata) for a shape as
it is now, `null` for one that is gone; a shape not named did not change. Plain JSON.
[`DrawingChange.shapes`](#drawingchange) is one.

### `ShapeData`

```ts
interface ShapeData { … }
```

**Examples:** [readme-heading](https://kmk2t.github.io/path2draw/examples/readme-heading/) ([source](../../../../demo/examples/readme-heading/heading.ts))

One shape, as plain JSON: how you read a shape, and (with the same property names) how you
write one.

You read it in [`Drawing.shapes`](#drawingshapes) (every shape), [`Drawing.getByIds`](#drawinggetbyids) (the shapes you
name), [`ShapeSelection.shapes`](#shapeselection) (the selected ones) and [`DrawingChange.shapes`](#drawingchange) (the
ones that changed), and write it with [`Drawing.update`](#drawingupdate). It holds what the saved data holds
for a shape, so it can be saved or sent as it is. Every shape is SVG path data (a pen line too,
once the pen is lifted), so no property says what kind of shape it is; a text shape also has
`text` and an image shape `image`, and the path data of each is its box. The object is frozen, and
stays the same object until the shape changes, so `===` tells what changed.

| Member | Type | |
| --- | --- | --- |
| `d` | `string` | The SVG path data, before `transform` (a move or a resize is not in its numbers). `new Path2D(d)` draws or hit-tests it on a context of your own, after `transform` |
| `filter?` | `readonly ShapeFilter[]` | What is done to the drawn shape while `animate` of `path2draw/animate` plays it and in the SVG of `toAnimatedSVG`, the first one first; left out, and never empty, for a shape with no filter. Everywhere else the shape is drawn as it is. See [`ShapeFilter`](#shapefilter) |
| `groupFilters?` | `Readonly<Record<string, readonly ShapeFilter[]>>` | What is done to the groups of the shape, by the id of the group, as [`ShapeData.groupMotions`](#shapedata): the shapes of the group are one picture. Write it with the id of the group: `drawing.update([{ id: group, filter }])` |
| `groupMotions?` | `Readonly<Record<string, ShapeMotion>>` | How the groups of the shape move, by the id of the group: only groups that are in [`ShapeData.groups`](#shapedata); left out when none of them moves. Never empty. Every shape of the group has the same motion of it, and the group moves as one ([`ShapeMotion`](#shapemotion)). Write it with the id of the group: `drawing.update([{ id: group, motion }])` |
| `groups?` | `readonly string[]` | The ids of the groups the shape is in, the outermost first; left out for a shape in no group. Never empty. Two shapes are in the same group when their lists start the same way down to it. [`Drawing.group`](#drawinggroup) makes a group, and its id stands for its shapes in the methods that take ids of shapes. A group with one shape left counts as that shape |
| `hidden?` | `true` | `true` while the shape is hidden: not drawn, exported, hit or selected. Never `false` |
| `id` | `string` | The id of the shape: what [`Drawing.update`](#drawingupdate), [`Drawing.remove`](#drawingremove), [`Drawing.getByIds`](#drawinggetbyids) and [`Drawing.select`](#drawingselect) take. You choose it when you add a shape with [`Drawing.update`](#drawingupdate) (`crypto.randomUUID()` fits); a tool's shape gets one the drawing makes. It stays the same while the shape is in the drawing, whatever changes, also through `undo()` and `redo()`. 1 to 64 letters, digits, `_` or `-` |
| `image?` | `ShapeImage` | The picture of an image shape; left out for every other shape. An image shape is drawn as the picture stretched to its box, and `d` is that box (`M0 0H<width>V<height>H0Z`), which is what is hit, selected and moved. See [`ShapeImage`](#shapeimage) |
| `locked?` | `true` | `true` while the shape is locked: drawn and exported, but not hit or selected. Never `false` |
| `motion?` | `ShapeMotion` | How the shape moves when the drawing is played with `animate` of `path2draw/animate`, and in the SVG of `toAnimatedSVG`; left out for a shape that does not move. Everywhere else the shape is drawn at rest, as if it had none. See [`ShapeMotion`](#shapemotion) |
| `style` | `PathStyle` | How the shape is painted |
| `text?` | `ShapeText` | The words of a text shape; left out for every other shape. A text shape is drawn as its words, in `style.fillStyle`, and `d` is its box (`M0 0H<width>V<height>H0Z`), which is what is hit, selected and moved. See [`ShapeText`](#shapetext) |
| `transform?` | `readonly [number, number, number, number, number, number]` | Where the shape is drawn, as the `a, b, c, d, e, f` of a `DOMMatrix`; left out while it is drawn where its path data is. `ctx.transform(...transform)` applies it, and `new DOMMatrix(transform?.slice())` makes a `DOMMatrix` of it |
| `z` | `string` | The place of the shape in the stack: shapes are drawn from the smallest `z` to the largest (as strings; the same `z` in the order of the ids). It is a key that sorts between the keys of the shapes around it, not a count, so moving a shape changes its own `z` alone. Move a shape with a `z` of `{ above: id }` or `{ below: id }` in [`Drawing.update`](#drawingupdate) |

### `ShapeDraft`

```ts
interface ShapeDraft extends ShapeProps { … }
```

**Examples:** [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts))

A shape with no `id`: what [`Drawing.preview`](#drawingpreview) draws (a shape that is not in the drawing),
and an item of [`Drawing.update`](#drawingupdate) that adds a new shape with an id the drawing makes.

| Member | Type | |
| --- | --- | --- |
| `d` | `string \| ((path: CanvasPath) => void)` | The path data to draw, or a function that draws it (see [`ShapeProps.d`](#shapeprops)) |

### `ShapeFilter`

```ts
type ShapeFilter = {
  readonly type: "glitch" | "mosaic";
  readonly amount?: number;
  readonly to?: "in" | "out" | "in-out";
  readonly stay?: number;
  readonly duration: number;
  readonly delay?: number;
  readonly repeat?: "once" | "loop" | "alternate";
  readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
};
```

One thing that is done to a shape ([`ShapeData.filter`](#shapedata)) or a group
([`ShapeData.groupFilters`](#shapedata)) after it is drawn, with its shadow and its blur, while the
drawing plays. At rest, in `toSVG` and in `toBlob` the shape is as it is.

Every `type` takes the same fields, and the times mean what they do in a [`ShapeMotion`](#shapemotion).
A filter goes with any motion: the motion says where and in which form the shape is drawn, and the
filter works on that picture. Of several filters, each works on the picture that the one before
leaves; each `type` can be there once. The bands of a glitch and the squares of a mosaic stay level
when the shape turns.

A filter shows 12 pictures in a second, and the same ones each time it plays. A glitch breaks the
picture up in short bursts, never more than three in a second. A person who asked for less motion
sees the SVG of `toAnimatedSVG` with no filter.

#### Example

```ts
import { draw } from "path2draw";
import { animate } from "path2draw/animate";

const drawing = draw(canvas, { width: 800, height: 600 });
drawing.update([{ id: "logo", d: "M100 100H300V200H100Z", style: { fillStyle: "#e33" } }]);

// Comes out of coarse squares
drawing.update([
  { id: "logo", filter: [{ type: "mosaic", amount: 32, to: "in", duration: 1.5 }] },
]);
animate(drawing).play();

// Breaks up again and again
drawing.update([
  { id: "logo", filter: [{ type: "glitch", amount: 12, duration: 2, repeat: "loop" }] },
]);
drawing.update([{ id: "logo", filter: null }]); // takes it away
```

### `ShapeImage`

```ts
interface ShapeImage { … }
```

The picture of an image shape ([`ShapeData.image`](#shapedata)), kept in the shape as a `data:` URL, so
that the saved drawing, `toSVG` and `toBlob` need no file or request of their own.

`src` is a base64 `data:` URL of a PNG, JPEG, WebP or GIF (`data:image/png;base64,…`); an SVG
image, a URL that is fetched, and any other value are refused with a `ValidationError`, so that
a drawing never loads anything over the network. `width` and `height` are the size, in the
units of the shape (before `transform`), of the box the picture is stretched to: whoever writes
the image also writes its box as `d` (`M0 0H<width>V<height>H0Z`). An image has no fill and no
outline: `fillStyle` and `strokeStyle` are not drawn, and `globalAlpha` is its opacity. A shape
is a text or an image, not both. [`Drawing.toSVG`](#drawingtosvg) writes it as an `<image>`,
[`Drawing.toBlob`](#drawingtoblob) waits until it is decoded and draws it as the canvas does (a picture
that cannot be decoded is left out, and the export goes on). The erasers remove an image
whole. A large picture makes the saved drawing large: it is in `toJSON()` once as text, about a
third larger than the file.

`grayscale`, `sepia`, `brightness` and `contrast` adjust its colors, in this order, as the
filter functions of CSS with the same names do. `src` stays as it is, so leaving them out
brings the colors back.

| Member | Type | |
| --- | --- | --- |
| `brightness?` | `number` | How bright the picture is, 0 or more: 0 is black, 1 (the default) is unchanged, 2 is twice as bright |
| `contrast?` | `number` | How much contrast the picture has, 0 or more: 0 is an even gray, 1 (the default) is unchanged |
| `grayscale?` | `number` | How gray the picture is, from 0 (its own colors, the default) to 1 (only grays) |
| `height` | `number` | The height of the box the picture is stretched to, in the units of the shape; a finite number greater than 0 |
| `sepia?` | `number` | How brown the picture is, as an old photo, from 0 (its own colors, the default) to 1 |
| `src` | `string` | A base64 `data:` URL of a PNG, JPEG, WebP or GIF picture |
| `width` | `number` | The width of the box the picture is stretched to, in the units of the shape; a finite number greater than 0 |

### `ShapeMotion`

```ts
type ShapeMotion = {
  readonly duration: number;
  readonly delay?: number;
  readonly repeat?: "once" | "loop" | "alternate";
  readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
} & ({
  readonly type: "move";
  readonly x: number;
  readonly y: number;
} | {
  readonly type: "rotate";
  readonly turns: number;
} | {
  readonly type: "scale";
  readonly scale: number;
} | {
  readonly type: "fade";
  readonly to: "in" | "out" | "in-out";
  readonly stay?: number;
} | {
  readonly type: "blink";
} | {
  readonly type: "draw";
  readonly to?: "in" | "out" | "in-out";
  readonly stay?: number;
  readonly order?: "sequence" | "together";
} | {
  readonly type: "morph";
  readonly d?: string;
  readonly to?: "in" | "out" | "in-out";
  readonly stay?: number;
});
```

How a shape ([`ShapeData.motion`](#shapedata)) or a group ([`ShapeData.groupMotions`](#shapedata)) moves: one kind
of motion, how much, and when.

`path2draw` checks the motion and keeps it with the shape: it is saved, undone, and sent through
`path2draw/room`. The code that plays it is in `path2draw/animate` (`animate` and
`toAnimatedSVG`), so a page that does not import it carries none of it. A shape has one motion at
most, and so has a group. A wrong value is a `ValidationError`.

The motion starts slowly and ends slowly (`ease-in-out` of CSS), and `"draw"` keeps an even pace;
`easing` changes that.
The kinds are:

- `"move"`: from where the shape is, by `x` and `y` in drawing units.
- `"rotate"`: `turns` times around the middle of the box of the shape, clockwise, or the other
 way when it is negative. Half a turn is `0.5`.
- `"scale"`: from its size to `scale` times its size (0 or more), around the middle of its box.
- `"fade"`: `to: "in"` from invisible to how it is, `to: "out"` the other way. A shape that
 fades in is invisible during its `delay`. `to: "in-out"` makes it appear, stay for `stay` seconds
 and disappear.
- `"blink"`: away and back once in each `duration`.
- `"draw"`: drawn as if by a pen. A line grows from its start to its end, one line of the path
 after the other, and then its fill comes into sight from left to right. A text comes into sight
 from left to right, line by line, and so does an image. The shape is invisible during its
 `delay`. With `to: "out"` all of this goes backwards: the shape is whole during its `delay`,
 and what was drawn last is taken away first. `to: "in-out"` draws it, leaves it for `stay`
 seconds, and takes it away.
- `"morph"`: one form turns into another. For a group of two shapes, the lower one turns into the
 upper one: its form and place, its colors, line width and opacity. A fill that only one of them has
 comes into sight or fades away, and a line that only one of them has grows from no width or shrinks
 to none; the rest of the style is that of the lower one. Both stay shapes of the drawing, which can be changed as any other. While nothing
 plays, only the lower one is drawn (also by `toSVG` and `toBlob`) and can be pressed, and while one
 of the two alone is selected, the canvas shows that one, and the other one faintly. Without the
 motion both are drawn again. The motions of the two themselves do not play. A group that has not exactly two shapes, or has a text, an image or a
 hidden shape in it, is drawn as without the motion. For a shape alone: from its form to the form `d`. With `to: "in"` the other way: the shape
 has the form `d` during its `delay`, and ends as it is, so that it is the end that a PNG,
 `toSVG` and a person who asked for less motion see. `to: "in-out"` comes from `d`, stays as it is
 for `stay` seconds, and goes back to `d`. The lines of the two that are closest in
 place and size go together; a line or a hole that the other form does not have shrinks to a
 point, or grows from one. With a `d` only the form changes, not the colors or the line width. Not for a
 text or an image: a `ValidationError` there.

The shadow of a shape moves with it and does not turn.

A group ([`Drawing.group`](#drawinggroup)) moves as one: it turns and grows around the middle of the box of
all its shapes that are drawn (a hidden shape does not count), and it fades as one picture, so
what lies under a shape of the group does not show through it. Where another shape lies between
the shapes of a group, each side of it fades on its own. With `"draw"` its shapes are drawn one
after the other, from the bottom to the top, all in one `duration`: a letter whose strokes are
a group is written stroke by stroke. With `order: "together"` they are all drawn at the same time. A `"draw"` or a `"morph"` of a shape in it, or a `"draw"` of a group in it, does nothing then.
The shapes and the groups in the group
keep their own motions, and move with the group on top of them. A shape that comes into the group
later moves with it too.
```ts
drawing.update([
  { id: "sun", motion: { type: "rotate", turns: 1, duration: 4, repeat: "loop" } },
  { id: "title", motion: { type: "fade", to: "in", duration: 1, delay: 0.5 } },
  { id: "car", motion: { type: "move", x: 300, y: 0, duration: 2, repeat: "alternate" } },
  { id: "box", motion: { type: "morph", d: "M50 0L100 100H0Z", duration: 1 } },
]);
drawing.update([{ id: "sun", motion: null }]); // takes it away

const pair = drawing.group(["star", "heart"]);
if (pair) drawing.update([{ id: pair, motion: { type: "morph", duration: 1 } }]); // the star turns into the heart

const group = drawing.group(["body", "wheel"]);
if (group) drawing.update([{ id: group, motion: { type: "move", x: 300, y: 0, duration: 2 } }]);
```

### `ShapeProps`

```ts
interface ShapeProps { … }
```

The properties of a [`ShapeData`](#shapedata) that [`Drawing.update`](#drawingupdate) writes: the same names with
the same meaning, each optional; only the ones named change. Each also takes a form easier to
write than the one a [`ShapeData`](#shapedata) has.

| Member | Type | |
| --- | --- | --- |
| `d?` | `string \| ((path: CanvasPath) => void)` | New path data, before `transform` (the shape keeps its transform unless the item gives one too). Or a function that draws on the `CanvasPath` it is given (`moveTo`, `arc`, `bezierCurveTo`, …), called once: the shape gets the path data of what it drew. Not a `Path2D` |
| `filter?` | `readonly ShapeFilter[] \| null` | What is done to the drawn shape while it is played ([`ShapeFilter`](#shapefilter)), in place of all its filters. `null` or `[]` takes them away. With the id of a group, it is done to the group as one picture. [`Drawing.preview`](#drawingpreview) does not use it |
| `groupFilters?` | `Readonly<Record<string, readonly ShapeFilter[]>>` | The filters of the groups the shape is in, by the id of the group, in place of those it has: as [`ShapeProps.groupMotions`](#shapeprops), for a shape read elsewhere |
| `groupMotions?` | `Readonly<Record<string, ShapeMotion>>` | The motions of the groups the shape is in, by the id of the group, in place of those it has: for a shape read elsewhere. To give a group a motion, or to take it away, write `motion` with the id of the group. A shape that leaves a group with `groups` loses the motion of that group, also one given here. [`Drawing.preview`](#drawingpreview) does not use it |
| `groups?` | `readonly string[]` | The groups the shape is in, the outermost first, in place of those it has; `[]` takes it out of all. At most 32 ids, none twice, each 1 to 64 letters, digits, `_` or `-`. [`Drawing.group`](#drawinggroup) and [`Drawing.ungroup`](#drawingungroup) write it for you. [`Drawing.preview`](#drawingpreview) does not use it |
| `hidden?` | `boolean` | Hide (`true`) or show (`false`) the shape |
| `image?` | `ShapeImage` | The picture of an image shape, with all its properties: they replace the image the shape has, so `{ ...shape.image, grayscale: 1 }` changes one of them. Give its box as `d` with it, when its size changes ([`ShapeImage`](#shapeimage)) |
| `locked?` | `boolean` | Lock (`true`) or unlock (`false`) the shape |
| `motion?` | `ShapeMotion \| null` | How the shape moves when it is played ([`ShapeMotion`](#shapemotion)), with all its properties: it replaces the motion the shape has. `null` takes the motion away. [`Drawing.preview`](#drawingpreview) does not use it |
| `style?` | `PathStyle` | Laid over the current style: the properties named are replaced, the others stay, and one set to `undefined` is removed |
| `text?` | `ShapeText` | The words of a text shape, all three properties: they replace the text the shape has. Give its box as `d` with it, when the words or the size change ([`ShapeText`](#shapetext)) |
| `transform?` | `readonly [number, number, number, number, number, number] \| DOMMatrix2DInit` | Where the shape is drawn: the 6 numbers of [`ShapeData`](#shapedata), or an object with `a` to `f` such as a `DOMMatrix`. Any finite numbers (move, resize, rotate, skew, flip; the line is transformed too). The identity is kept as no `transform` |
| `z?` | `string \| { readonly above: string; } \| { readonly below: string; }` | The place in the stack. `{ above: id }` puts the shape just above the shape with that id, `{ below: id }` just below it: to move it one step, to the top or bottom, or to where a row of a list was dropped. A string is a `z` as [`ShapeData`](#shapedata) has it (a shape read elsewhere). Left out: a shape stays where it is, and a new shape goes on top |

### `ShapeSelection`

```ts
interface ShapeSelection { … }
```

What is selected, for the parts of a UI that show or act on the selection: which shapes, the
shapes themselves, and the box around them. [`Drawing.selection`](#drawingselection) has it.

It is the same object until the selection or a selected shape changes, and
[`Drawing.onChange`](#drawingonchange) then gets `selection: true`. It is not part of [`ShapeData`](#shapedata): it is
not saved, sent or undone.

Its `shapes` are the same objects as in [`Drawing.shapes`](#drawingshapes), except while a tool is pressed.
Then they are the selected shapes as the canvas draws them: a shape that [`moveTool`](#movetool) or
[`editTool`](#edittool) is moving, resizing or reshaping follows the pointer here (in its `transform` or
its `d`, and in `bounds`), so an outline drawn in [`DrawOptions.afterDraw`](#drawoptionsafterdraw) follows it too.
Following the pointer does not change [`Drawing.shapes`](#drawingshapes) or [`Drawing.getByIds`](#drawinggetbyids): they
get the change once, when the press ends, and a press that is cancelled puts the shapes back.
[`Drawing.onChange`](#drawingonchange) tells the change as it is shown, once a frame (see there), and again
as saved when the press ends.

| Member | Type | |
| --- | --- | --- |
| `bounds` | `DOMRectReadOnly \| null` | The box around the selected shapes as the canvas shows them (with their transforms; the curves, not the line widths), in drawing units: to resize the selection around its center, and to show the position and the size of the selected shape. `null` while nothing is selected. Worked out when it is read |
| `ids` | `readonly string[]` | The ids of the selected shapes, bottom to top; empty while nothing is selected |
| `shapes` | `readonly ShapeData[]` | The selected shapes, in the order of `ids`: to show their values, and to write a value made from each one's own (move each from where it is). While a tool is pressed, as they are drawn (see [`ShapeSelection`](#shapeselection)) |

### `ShapeText`

```ts
interface ShapeText { … }
```

The words of a text shape ([`ShapeData.text`](#shapedata)): several lines, in one size and one family
of fonts, in the color of `style.fillStyle`.

The lines are drawn from the origin of the shape (the top-left of its box, before `transform`),
left-aligned, with no wrapping: each line is `1.2 × size` high, and its baseline is
`0.95 × size` below its top. [`Drawing.toSVG`](#drawingtosvg) writes the text as a `<text>` with a
`<tspan>` for each line, and [`Drawing.toBlob`](#drawingtoblob) draws it as the canvas does. The fonts are
those of the device (the generic family), so the letters can look a little different on
another device and in an SVG opened elsewhere. A text has no outline: `strokeStyle` is not
drawn, and without `fillStyle` the text is not drawn.

`d` is not made from the text: whoever writes the text also writes its box (with
`measureText` of a canvas context, for one). The erasers remove a text whole.

| Member | Type | |
| --- | --- | --- |
| `family` | `"sans-serif" \| "serif" \| "monospace"` | The family of the font: one of the generic families, with the fonts of the device |
| `size` | `number` | The size of the font in the units of the shape (before `transform`); a finite number greater than 0 |
| `value` | `string` | The words. A line break (`\\n`, also `\\r\\n` or `\\r`) starts a new line |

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

### `ShapeUpdate`

```ts
interface ShapeUpdate extends ShapeProps { … }
```

**Examples:** [groups](https://kmk2t.github.io/path2draw/examples/groups/) ([source](../../../../demo/examples/groups/main.ts))

An item of [`Drawing.update`](#drawingupdate): the shape with this `id`, merged into the shape that has it,
or added if none has it (then `d` is needed). A [`ShapeData`](#shapedata) fits as it is. To add a copy
of a shape you read, give it a new `id` (and leave out its `z`, to put the copy on top), or
pass it as a [`ShapeDraft`](#shapedraft) with no `id` to let the drawing make one (leave out its `z`
there too).

| Member | Type | |
| --- | --- | --- |
| `id` | `string` | The id of the shape to write: the shape that has it changes, or a new shape gets it. For a new shape, choose one that no other shape has (`crypto.randomUUID()` fits). Or the id of a group ([`Drawing.group`](#drawinggroup)): then the item takes `transformBy`, `style`, `hidden` and `locked`, and writes them to every shape of the group, and `motion`, which is the motion of the group |
| `transformBy?` | `readonly [number, number, number, number, number, number] \| DOMMatrix2DInit` | Moves, resizes or turns the shape, or every shape of the group, from where it is now: laid over the `transform` it has, as `ctx.transform()` does, while `transform` replaces it, as `ctx.setTransform()` does. Not both in one item. It is not kept: the shape gets the `transform` that comes out |

### `TextToolOptions`

```ts
interface TextToolOptions { … }
```

**Examples:** [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts))

What `textTool` takes. Every option has a default, so `textTool()` works.

| Member | Type | |
| --- | --- | --- |
| `family?` | `"sans-serif" \| "serif" \| "monospace"` | The family of the font: one of the generic families, with the fonts of the device. Default `"sans-serif"` |
| `fillStyle?` | `string` | The color of the words (a CSS color). Default: `drawing.color` when a text starts |
| `label?` | `string` | The accessible name of the text field, which screen readers say. Default `"Text"` |
| `size?` | `number` | The size of the font, in drawing units (a finite number greater than 0). Default 20 |
| `sizeByDrag?` | `boolean` | `true` lets a drag set the size: the text gets the size at which one line is as high as the drag, and starts at the top left of it. A press without a drag takes `size`. With `false`, a drag is the same as a press. Default `false` |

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

| Parameter | |
| --- | --- |
| `ctx` | The context to draw on, in drawing coordinates. |

#### `ToBlobOptions.quality`

```ts
readonly quality?: number;
```

0 to 1. Affects only lossy formats such as JPEG and WebP

#### `ToBlobOptions.scale`

```ts
readonly scale?: number;
```

Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1. An image of over 16,777,216 pixels, or over 16,384 pixels on a side, is made smaller by lowering the scale until it fits

#### `ToBlobOptions.type`

```ts
readonly type?: string;
```

Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG

### `Tool`

```ts
interface Tool { … }
```

**Examples:** [images](https://kmk2t.github.io/path2draw/examples/images/) ([source](../../../../demo/examples/images/main.ts)), [text](https://kmk2t.github.io/path2draw/examples/text/) ([source](../../../../demo/examples/text/main.ts)), [tools](https://kmk2t.github.io/path2draw/examples/tools/) ([source](../../../../demo/examples/tools/main.ts))

A tool for [`Drawing.tool`](#drawingtool): it decides what a press and drag on the canvas do. Make one with
[`penTool`](#pentool), [`lineTool`](#linetool), [`polylineTool`](#polylinetool), [`shapeTool`](#shapetool), [`textTool`](#texttool),
[`eraserTool`](#erasertool), [`moveTool`](#movetool) or [`editTool`](#edittool).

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
- [`textTool`](#texttool): a text field where the canvas is pressed; what is typed becomes a text.
- [`eraserTool`](#erasertool): removes every shape it touches; with `part: true` it erases the part of a
 line it touches and leaves the rest.
- [`moveTool`](#movetool): selects the pressed shape and moves it; its corner handles resize it, and the
 round handle above it rotates it.
- [`editTool`](#edittool): selects the pressed shape and shows its points as handles to drag; a double
 click on a text edits its words.

The color, the fill and the width of the next shape are [`Drawing.color`](#drawingcolor),
[`Drawing.fill`](#drawingfill) and [`Drawing.lineWidth`](#drawinglinewidth). Set them from your color picker; there is no
need to make the tool again. A tool made with its own `strokeStyle`, `fillStyle` or `lineWidth`
uses that instead. The sizes in tool options are in drawing units, except where an option says
CSS pixels.

A tool of your own is ordinary pointer code. Set `drawing.tool = null` so that no built-in tool
reacts, listen to the canvas, convert each event with [`Drawing.pointOf`](#drawingpointof), show a draft with
[`Drawing.preview`](#drawingpreview) on `pointermove` (it is not in `shapes`, is not an undo step and calls no
`onChange`), and finish on `pointerup` with `preview(null)` and [`Drawing.update`](#drawingupdate) of an item
with a new `id`, which adds the shape as one undo step. Call `canvas.setPointerCapture` on
`pointerdown` so that the drag goes on outside the canvas. To put your own tool in the drawing
app, see [`AppTool`](path2draw-ui.md#apptool).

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
| `background?` | `boolean \| undefined` | `false` leaves the `background` of the drawing out, so that what is behind the SVG shows. The default is `true` |
| `precision?` | `number` | Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding |
| `theme?` | `"light" \| "dark" \| "auto" \| undefined` | The background the colors are for. Left out, every color is as it was drawn (the `theme` of the drawing app is `"auto"` when left out).<br><br>A drawing was made for the light theme, or for the dark one when its background is dark. In the theme it was made for, the colors are as drawn. In the other one, black, white and the grays change places, the background with them, and another color changes only when it could hardly be seen on the new background. Pictures and shadows keep their colors. A color is read when it is a hex color, `rgb()` or a common name such as `"black"`; any other stays as it is.<br><br>`"auto"` has both: the SVG follows `prefers-color-scheme`, also as an `<img>`. The colors for the other theme are CSS in a `<style>`, so a program that reads no CSS shows the drawing as it was drawn. |

### `ValidationError`

```ts
class ValidationError extends Error
```

Thrown by [`Drawing.update`](#drawingupdate), [`Drawing.preview`](#drawingpreview) and [`draw`](#draw)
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
| `max?` | `number` | The largest zoom the gestures go to. Default: `drawing.view.maxZoom` (8 unless `draw` was given another `maxZoom`) |
| `pinchResizesSelection?` | `boolean` | Under `moveTool` or `editTool`, two fingers that both go down inside the frame of the selection resize the selected shapes instead of zooming: they grow and shrink around the point between the fingers, as one undo step written when a finger lifts. `false` makes two fingers always zoom. Default `true` |

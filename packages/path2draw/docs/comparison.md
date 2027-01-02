# Compared with other libraries

path2draw is a part. It adds drawing by hand, with undo, to a canvas of your own page. The UI is yours, or the ready-made app of [`path2draw/ui`](reference/path2draw-ui.md). The libraries below (signature_pad, perfect-freehand, Konva, Fabric.js, Excalidraw and tldraw) do a different job, and for some needs one of them is the better choice.

| Library                                                                   | What it is                                                                           | min + gzip                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| **path2draw**                                                             | Drawing by hand and fixing what was drawn, with undo, hit testing, export and saving | <!-- generated:size-all-tools -->46 kB<!-- /generated:size-all-tools --> |
| [perfect-freehand](https://github.com/steveruizok/perfect-freehand) 1.2.3 | The outline of a pressure-sensitive stroke. Input, rendering and undo are yours      | 2.0 kB                                                                   |
| [signature_pad](https://github.com/szimek/signature_pad) 5.1.8            | Smooth signatures on a canvas, with image and SVG export                             | 4.7 kB                                                                   |
| [Konva](https://github.com/konvajs/konva) 10.13.0                         | A 2D canvas framework: a scene graph with events, dragging and animation             | 57.7 kB                                                                  |
| [Fabric.js](https://github.com/fabricjs/fabric.js) 7.4.0                  | A canvas object model: shapes, scale and rotate controls, brushes, filters           | 91.9 kB                                                                  |
| [Excalidraw](https://github.com/excalidraw/excalidraw) 0.18.1             | A whole whiteboard editor with a hand-drawn style, as a React component              | 352.7 kB                                                                 |
| [tldraw](https://github.com/tldraw/tldraw) 5.7.0                          | An SDK for infinite-canvas apps in React, with a whiteboard as its default           | 570.6 kB                                                                 |

The sizes of the other libraries are what [bundlephobia](https://bundlephobia.com) reported for the whole package on 2026-12-06. The size of path2draw is for a page with all seven tools; with only the pen and the eraser it is <!-- generated:size-quick-start -->37 kB<!-- /generated:size-quick-start --> ([Size](reference/README.md#size)). All of them are MIT licensed except tldraw, which has [its own license](https://github.com/tldraw/tldraw/blob/main/LICENSE.md): using it in production needs a license key.

How path2draw differs:

- **It is a layer above perfect-freehand and signature_pad.** Besides the stroke, it has the input handling, undo and redo, the erasers, the editing of points, hit testing and export.
- **It is smaller and narrower than Konva and Fabric.js.** It moves a shape, edits its points, resizes and rotates it, lines it up with others and changes its color or width, and stops there. It is not the base of a general shape editor.
- **It draws on a sheet or on an infinite canvas.** With `width` and `height`, the drawing is a sheet of that size; without them, it has no edges, scrolls in every direction, zooms out to 10%, and exports what is drawn ([`draw`](reference/path2draw.md#draw)).
- **It is not a finished whiteboard** like Excalidraw or tldraw, and it does not need React. Its app (`/ui`) is a drawing pad you put in your page, not a whiteboard product: it places pictures (a file, a paste or a drop) but has no connectors or frames, and its room carries the shapes and the cursors but does not follow where someone else is looking.
- **Its shapes are plain data**: each one is SVG path data, a style and a transform, under an id you choose. `drawing.shapes` and `onChange` give them as they are, ready to save or send.

## When to use something else

- **The look of the stroke is the point**: ink whose width changes along the line with the pressure. The pen of path2draw gives a line one width, from its average pressure. Use perfect-freehand, alone or together with path2draw.
- **You only collect signatures.** signature_pad is made for that, and it is smaller.
- **You need to crop images, filters of your own, or handles that stretch and skew shapes.** path2draw moves, resizes and rotates shapes, one or several at once ([`moveTool`](reference/path2draw.md#movetool)), lines them up ([`alignShapes`](reference/path2draw.md#alignshapes)), edits the points of a shape ([`editTool`](reference/path2draw.md#edittool)), writes text in one size and one font ([`textTool`](reference/path2draw.md#texttool)), and places a picture as a shape that is moved and resized, with adjusted colors, but not cropped ([`imageShape`](reference/path2draw.md#imageshape)). Shape editors such as Konva and Fabric.js are made for the rest.
- **You want a whiteboard product**: connectors, frames, and following where the others look. Use Excalidraw or tldraw.
- **You need an eraser that rubs out pixels**, also inside a filled shape. `eraserTool({ part: true })` cuts lines of straight segments, curves, arcs and pen lines, but leaves a fill whole, because every shape stays a path. For a pixel eraser, paint on a plain canvas.
- **You draw on a server.** path2draw draws only in a browser (`Path2D`, `PointerEvent`, `canvas`). A server can check the drawings it receives with [their JSON Schema](format.md#check-a-drawing-without-a-canvas), but it paints nothing.

## What is not here

- **Guides that a shape snaps to while it is dragged, and a grid.** Shapes are lined up after they are drawn, with a button or with `alignShapes`.
- **Rotating a shape around another point by hand.** The handle rotates around the center of the selection; a `transform` written with `drawing.update` can use any point.
- **Rich text.** A text has one size, one color and one family of the fonts of the device (sans-serif, serif or monospace): no bold, italic, alignment, automatic wrapping or web fonts.
- **Loading into a drawing that is already attached.** `data` is an option of `draw`: call `destroy()` and attach again.
- **A connection, or a merge, between pages or users.** `path2draw/room` passes each change on as a JSON message and shows the cursors and selections of the others, but it connects to nothing, does not merge two changes to one shape, and does not catch up someone who comes in later. Bring the connection, and a CRDT if you need one.
- **A stable scene format.** Only what `drawing.toJSON()` saves is promised to stay readable ([`DrawingData`](reference/path2draw.md#drawingdata)). [The format of a saved drawing](format.md) says what is in it.

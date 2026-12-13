# Compared with other libraries

path2draw is a part. It adds drawing by hand, with undo, to a canvas of your own page. The UI is yours, or the ready-made app of [`path2draw/ui`](reference/path2draw-ui.md). The libraries below do a different job, and for some needs one of them is the better choice.

| Library                                                                   | What it is                                                                           | min + gzip                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| **path2draw**                                                             | Drawing by hand and fixing what was drawn, with undo, hit testing, export and saving | <!-- generated:size-all-tools -->29 kB<!-- /generated:size-all-tools --> |
| [perfect-freehand](https://github.com/steveruizok/perfect-freehand) 1.2.3 | The outline of a pressure-sensitive stroke. Input, rendering and undo are yours      | 2.0 kB                                                                   |
| [signature_pad](https://github.com/szimek/signature_pad) 5.1.8            | Smooth signatures on a canvas, with image and SVG export                             | 4.7 kB                                                                   |
| [Konva](https://github.com/konvajs/konva) 10.13.0                         | A 2D canvas framework: a scene graph with events, dragging and animation             | 57.7 kB                                                                  |
| [Fabric.js](https://github.com/fabricjs/fabric.js) 7.4.0                  | A canvas object model: shapes, scale and rotate controls, brushes, filters           | 91.9 kB                                                                  |
| [Excalidraw](https://github.com/excalidraw/excalidraw) 0.18.1             | A whole whiteboard editor with a hand-drawn style, as a React component              | 352.7 kB                                                                 |
| [tldraw](https://github.com/tldraw/tldraw) 5.7.0                          | An SDK for infinite-canvas apps in React, with a whiteboard as its default           | 570.6 kB                                                                 |

The sizes of the other libraries are what [bundlephobia](https://bundlephobia.com) reported for the whole package on 2026-12-06. The size of path2draw is for a page with all seven tools; with only the pen and the eraser it is <!-- generated:size-quick-start -->22 kB<!-- /generated:size-quick-start --> ([Size](reference/README.md#size)). A bundler may leave out what you do not use, from any of them. All of them are MIT licensed except tldraw, which has [its own license](https://github.com/tldraw/tldraw/blob/main/LICENSE.md): using it in production needs a license key.

How path2draw differs:

- **It is a layer above perfect-freehand and signature_pad.** Besides the stroke, it has the input handling, undo and redo, the erasers, the editing of points, hit testing and export.
- **It is smaller and narrower than Konva and Fabric.js.** It moves a shape, edits its points, resizes it and changes its color or width, and stops there. It is not the base of a general shape editor.
- **It is not a finished whiteboard** like Excalidraw or tldraw, and it does not need React. Its app (`/ui`) is a drawing pad you put in your page, not a whiteboard product.
- **Its shapes are `Path2D` objects**, the browser's own type, not objects of the library.

## When to use something else

- **The look of the stroke is the point**: ink whose width changes along the line with the pressure. The pen of path2draw gives a line one width, from its average pressure. Use perfect-freehand, alone or together with path2draw.
- **You only collect signatures.** signature_pad is made for that, and it is smaller.
- **You need to rotate shapes, to select several at once, or to edit text and images.** path2draw moves a shape, edits its points, resizes it and changes its color or width ([`editTool`](reference/path2draw.md#edittool)). Shape editors such as Konva and Fabric.js are made for the rest.
- **You want a whiteboard with menus, text and collaboration.** Use Excalidraw or tldraw.
- **You need an eraser that rubs out pixels**, also inside a filled shape. `eraserTool({ part: true })` cuts lines of straight segments, curves, arcs and pen lines, but leaves a fill whole, because every shape stays a path. For a pixel eraser, paint on a plain canvas.
- **You draw on a server.** path2draw needs a browser (`Path2D`, `PointerEvent`, `canvas`), and has no entry for Node.

## What is not here

- **Text, several selected shapes at once, and rotating a shape.**
- **Loading into a drawing that is already attached.** `data` is an option of `draw`: call `destroy()` and attach again.
- **A server, or a way to send changes.** path2draw sends nothing. To keep two pages or users in step, send the changes yourself: the `"change"` event tells which shapes changed ([`DrawingChangeEvent`](reference/path2draw.md#drawingchangeevent)), and [`drawing.apply`](reference/path2draw.md#drawingapply) writes them in the other copy without adding to its undo history ([example](https://kmk2t.github.io/path2draw/examples/apply/)). A shape is written whole, so when two people change the same shape at once, the last write wins.
- **Editing the saved data in place.** What `drawing.toJSON()` saves is promised to stay readable, and its shapes have a type you can read ([`DrawingData`](reference/path2draw.md#drawingdata), [`ShapeData`](reference/path2draw.md#shapedata)). To change a drawing, use its methods.

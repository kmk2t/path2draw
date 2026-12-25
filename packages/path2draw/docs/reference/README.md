# Every name of path2draw

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

The pages below list every function and type the package exports, with its signature and what its doc comment says, and the example pages that use it. They are made from the public interface of the package (`src/publicInterface.ts`, with `bun run api`), and the checks fail when they are out of date (`bun run api:check`), so they are what the code has. Start with `draw` of `path2draw`, which draws on your canvas with the tools you give it, or `mountDrawingApp` of `path2draw/ui`, the whole drawing app in one call. `createRoom` of `path2draw/room` joins copies of one drawing over a connection you bring, `registerDrawingTools` of `path2draw/agent` gives an AI agent tools to read and change a drawing, `traceImage` of `path2draw/trace` turns a picture into shapes, and `animate` of `path2draw/animate` plays the motions of the shapes. How to save, export, handle errors and more is in [the guides](../../../../README.md#docs). Every example page is in [the list of examples](https://kmk2t.github.io/path2draw/examples/).

| Import | Names | For |
| --- | --- | --- |
| [`path2draw`](path2draw.md) | 43 | Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export. |
| [`path2draw/ui`](path2draw-ui.md) | 10 | The whole drawing app in one call, its CSS included, with `mountDrawingApp` or `openDrawingAppDialog`. |
| [`path2draw/room`](path2draw-room.md) | 5 | A room for a drawing, with `createRoom`. |
| [`path2draw/agent`](path2draw-agent.md) | 4 | Tools for an AI agent to read and change a drawing, with `registerDrawingTools`. |
| [`path2draw/trace`](path2draw-trace.md) | 2 | Turning a picture into shapes, with `traceImage`. |
| [`path2draw/animate`](path2draw-animate.md) | 3 | Shapes that move. |
| [`path2draw/schema/drawing/v2`](path2draw-schema-drawing-v2.md) | 1 | The JSON Schema of a saved drawing, to check a drawing without a canvas. |

## `path2draw`

Functions: [`draw`](path2draw.md#draw), [`editTool`](path2draw.md#edittool), [`eraserTool`](path2draw.md#erasertool), [`imageShape`](path2draw.md#imageshape), [`isValidationError`](path2draw.md#isvalidationerror), [`lineTool`](path2draw.md#linetool), [`moveTool`](path2draw.md#movetool), [`penTool`](path2draw.md#pentool), [`polylineTool`](path2draw.md#polylinetool), [`shapeAt`](path2draw.md#shapeat), [`shapeTool`](path2draw.md#shapetool), [`textTool`](path2draw.md#texttool), [`zoomGestures`](path2draw.md#zoomgestures)

Types: [`CanvasChange`](path2draw.md#canvaschange), [`CanvasView`](path2draw.md#canvasview), [`Drawing`](path2draw.md#drawing), [`DrawingChange`](path2draw.md#drawingchange), [`DrawingData`](path2draw.md#drawingdata), [`DrawOptions`](path2draw.md#drawoptions), [`EditToolOptions`](path2draw.md#edittooloptions), [`EraserToolOptions`](path2draw.md#erasertooloptions), [`LineToolOptions`](path2draw.md#linetooloptions), [`MoveToolOptions`](path2draw.md#movetooloptions), [`PathStyle`](path2draw.md#pathstyle), [`PenToolOptions`](path2draw.md#pentooloptions), [`ShapeChanges`](path2draw.md#shapechanges), [`ShapeData`](path2draw.md#shapedata), [`ShapeDraft`](path2draw.md#shapedraft), [`ShapeImage`](path2draw.md#shapeimage), [`ShapeMotion`](path2draw.md#shapemotion), [`ShapeProps`](path2draw.md#shapeprops), [`ShapeSelection`](path2draw.md#shapeselection), [`ShapeText`](path2draw.md#shapetext), [`ShapeToolOptions`](path2draw.md#shapetooloptions), [`ShapeUpdate`](path2draw.md#shapeupdate), [`TextToolOptions`](path2draw.md#texttooloptions), [`ToBlobOptions`](path2draw.md#tobloboptions), [`Tool`](path2draw.md#tool), [`ToSVGOptions`](path2draw.md#tosvgoptions), [`ValidationError`](path2draw.md#validationerror), [`ValidationIssue`](path2draw.md#validationissue), [`ZoomGestures`](path2draw.md#zoomgestures), [`ZoomGesturesOptions`](path2draw.md#zoomgesturesoptions)

## `path2draw/ui`

Functions: [`mountDrawingApp`](path2draw-ui.md#mountdrawingapp), [`openDrawingAppDialog`](path2draw-ui.md#opendrawingappdialog)

Types: [`AppTool`](path2draw-ui.md#apptool), [`DrawingApp`](path2draw-ui.md#drawingapp), [`DrawingAppDialogOptions`](path2draw-ui.md#drawingappdialogoptions), [`DrawingAppDialogResult`](path2draw-ui.md#drawingappdialogresult), [`DrawingAppOptions`](path2draw-ui.md#drawingappoptions), [`ExportedFile`](path2draw-ui.md#exportedfile), [`Labels`](path2draw-ui.md#labels), [`ToolName`](path2draw-ui.md#toolname)

## `path2draw/room`

Functions: [`createRoom`](path2draw-room.md#createroom)

Types: [`Room`](path2draw-room.md#room), [`RoomMember`](path2draw-room.md#roommember), [`RoomMessage`](path2draw-room.md#roommessage), [`RoomOptions`](path2draw-room.md#roomoptions)

## `path2draw/agent`

Functions: [`registerDrawingTools`](path2draw-agent.md#registerdrawingtools)

Types: [`DrawingToolInfo`](path2draw-agent.md#drawingtoolinfo), [`DrawingTools`](path2draw-agent.md#drawingtools), [`DrawingToolsSurface`](path2draw-agent.md#drawingtoolssurface)

## `path2draw/trace`

Functions: [`traceImage`](path2draw-trace.md#traceimage)

Types: [`TraceImageOptions`](path2draw-trace.md#traceimageoptions)

## `path2draw/animate`

Functions: [`animate`](path2draw-animate.md#animate), [`toAnimatedSVG`](path2draw-animate.md#toanimatedsvg)

Types: [`DrawingPlayer`](path2draw-animate.md#drawingplayer)

## `path2draw/schema/drawing/v2`

Constants: [`drawingSchema`](path2draw-schema-drawing-v2.md#drawingschema)

## Size

`bun run size` bundles small pages with Vite, minified, and measures them; 1 kB is 1000 bytes. CI fails when a page that imports only `path2draw` has any code or CSS of `path2draw/ui`, and when the gzip of a page is over 100 kB (150 kB for a page of `path2draw/ui`); it warns over 34 kB (37 kB for the pages with five and with all seven tools, 90 kB for a page of `path2draw/ui`, 35 kB for a page of `path2draw/agent` or `path2draw/animate`, 50 kB for a page of `path2draw/trace`).

<!-- generated:size-pages -->

| Page                                                                   | Minified | Gzip   |
| ---------------------------------------------------------------------- | -------- | ------ |
| `draw`, `penTool`, `eraserTool`                                        | 79 kB    | 30 kB  |
| All seven tools                                                        | 104 kB   | 40 kB  |
| `mountDrawingApp` of `path2draw/ui`, with its CSS                      | 142 kB   | 51 kB  |
| `openDrawingAppDialog` of `path2draw/ui`, with its CSS                 | 148 kB   | 53 kB  |
| The rest of the app, which it loads by itself once it is on the screen | +161 kB  | +57 kB |
| **Convert to shapes** of the app, loaded when it is pressed            | +59 kB   | +24 kB |
| `mountDrawingApp` with all that it loads later                         | 361 kB   | 132 kB |

<!-- /generated:size-pages -->

The app of `path2draw/ui` shows itself and draws with the pen from what it loads at the start. The rest (the other tools, the colors, the list of shapes, Style, the bar beside a selection) is a file of its own, which the app loads with `import()` when the page has nothing else to do. What is pressed before that happens when the file is there: a shape drawn with a tool that is still loading is kept. When the file cannot be loaded, a notice under the canvas says so, what is there goes on working, and the next press tries again.

A bundler that splits code keeps these files apart. When your build puts everything into one file, turn code splitting off (`build.rolldownOptions.output.codeSplitting: false` in Vite 8), so that they are in it.

Each tool is a function of its own, so a page carries only the tools it imports. A tool with an option that picks what it does carries all of it: `eraserTool` has the part eraser whether `part` is used or not, and `shapeTool` has its three shapes.

<!-- generated:size-tools -->

| Tool                                                 | Added to                                        | Gzip    |
| ---------------------------------------------------- | ----------------------------------------------- | ------- |
| `lineTool`                                           | the pen and the eraser                          | +0.3 kB |
| `polylineTool`                                       | the pen and the eraser                          | +0.7 kB |
| `textTool`                                           | the pen and the eraser                          | +2.6 kB |
| `imageShape`                                         | the pen and the eraser                          | +1.3 kB |
| `zoomGestures`                                       | the pen and the eraser                          | +1.8 kB |
| `createRoom` of `path2draw/room`                     | the pen and the eraser                          | +2.7 kB |
| `registerDrawingTools` of `path2draw/agent`          | the pen and the eraser                          | +7.8 kB |
| `traceImage` of `path2draw/trace`                    | the pen and the eraser                          | +18 kB  |
| `animate` and `toAnimatedSVG` of `path2draw/animate` | the pen and the eraser                          | +3.2 kB |
| `editTool`                                           | the pen, the eraser, `moveTool` and `shapeTool` | +5.0 kB |

<!-- /generated:size-tools -->

The app of `path2draw/ui` adds <!-- generated:size-app-added -->11 kB<!-- /generated:size-app-added --> of gzip at the start, CSS included, to a page with all seven tools, and <!-- generated:size-app-added-in-all -->92 kB<!-- /generated:size-app-added-in-all --> with all that it loads later. It picks its tools by name, so every tool is always in it.

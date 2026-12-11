# Every name of path2draw

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

The pages below list every function and type the package exports, with its signature and what its doc comment says. They are made from the public interface of the package (`src/publicInterface.ts`, with `bun run api`), and the checks fail when they are out of date (`bun run api:check`), so they are what the code has. To learn how to use the package, read [the drawing API](../api.md) and [the drawing app](../ui.md).

| Import | Names | For |
| --- | --- | --- |
| [`path2draw`](path2draw.md) | 30 | Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export. |
| [`path2draw/ui`](path2draw-ui.md) | 10 | The whole drawing app in one call, its CSS included, with `mountDrawingApp` or `openDrawingAppDialog`. |

## `path2draw`

Functions: [`draw`](path2draw.md#draw), [`editTool`](path2draw.md#edittool), [`eraserTool`](path2draw.md#erasertool), [`isValidationError`](path2draw.md#isvalidationerror), [`lineTool`](path2draw.md#linetool), [`moveTool`](path2draw.md#movetool), [`penTool`](path2draw.md#pentool), [`polylineTool`](path2draw.md#polylinetool), [`shapeTool`](path2draw.md#shapetool), [`zoomGestures`](path2draw.md#zoomgestures)

Types: [`Drawing`](path2draw.md#drawing), [`DrawingData`](path2draw.md#drawingdata), [`DrawOptions`](path2draw.md#drawoptions), [`EditToolOptions`](path2draw.md#edittooloptions), [`EraserToolOptions`](path2draw.md#erasertooloptions), [`LineToolOptions`](path2draw.md#linetooloptions), [`MoveToolOptions`](path2draw.md#movetooloptions), [`PathInfo`](path2draw.md#pathinfo), [`PathStyle`](path2draw.md#pathstyle), [`PathUpdate`](path2draw.md#pathupdate), [`PenToolOptions`](path2draw.md#pentooloptions), [`ShapeInput`](path2draw.md#shapeinput), [`ShapeToolOptions`](path2draw.md#shapetooloptions), [`ToBlobOptions`](path2draw.md#tobloboptions), [`Tool`](path2draw.md#tool), [`ToSVGOptions`](path2draw.md#tosvgoptions), [`ValidationError`](path2draw.md#validationerror), [`ValidationIssue`](path2draw.md#validationissue), [`ZoomGestures`](path2draw.md#zoomgestures), [`ZoomGesturesOptions`](path2draw.md#zoomgesturesoptions)

## `path2draw/ui`

Functions: [`mountDrawingApp`](path2draw-ui.md#mountdrawingapp), [`openDrawingAppDialog`](path2draw-ui.md#opendrawingappdialog)

Types: [`AppTool`](path2draw-ui.md#apptool), [`DrawingApp`](path2draw-ui.md#drawingapp), [`DrawingAppDialogOptions`](path2draw-ui.md#drawingappdialogoptions), [`DrawingAppDialogResult`](path2draw-ui.md#drawingappdialogresult), [`DrawingAppOptions`](path2draw-ui.md#drawingappoptions), [`ExportedFile`](path2draw-ui.md#exportedfile), [`Labels`](path2draw-ui.md#labels), [`ToolName`](path2draw-ui.md#toolname)

# Changelog

What changed in each version of `path2draw`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The package is 0.x, so the API may change in any release; a change that breaks existing code is marked **Breaking**. Saved drawings are the exception: what one version saves with `drawing.toJSON()`, every later version reads.

## [Unreleased]

- `path2draw`: the saved drawing has a type you can read. `DrawingData` has `width`, `height`, `background` and `shapes`, each shape a `ShapeData` (`type: "path"` with `d`, or `type: "stroke"` with `points`); skip a `type` you do not know, as more kinds may come. The saved format itself is the same. **Breaking (TypeScript):** `DrawingData` now requires `width`, `height` and `shapes`, so two things no longer compile. An object you wrote yourself with only `schema`, such as `{ schema: 1 }`, is not a `DrawingData` (`draw` already rejected it at run time). A JSON file you `import` and pass as `data` needs a cast, `data: saved as DrawingData`, because TypeScript reads its `"type": "path"` as `string`; the cast is safe, since `draw` checks the value, and the file is read as before. What `toJSON()` and `JSON.parse` return compiles as before.
- `path2draw`: the `"change"` event is a `DrawingChangeEvent`. Its `shapes` has the shapes that changed since the last `"change"` event, by id (`null` for one that is gone), so you can save or send only those. While a tool is pressed it is empty, and the event when the press ends has all that changed during the press. Its `applied` tells whether `apply` made the change. A listener that takes an `Event` still works.
- `path2draw`: `drawing.get` also takes the id of a shape, `drawing.get(id)`, and what it returns has the `id`.
- `path2draw`: `drawing.apply(shapes)` writes shapes by id (`null` removes one), to show what another copy of the drawing changed: pass it the `shapes` of that copy's `"change"` event. It is not an undo step, and undo, redo and cancelling a press leave what it wrote. It shows at once, also while a tool is pressed, and fires a `"change"` event with `applied: true`. A shape that is not valid is skipped, and `apply` returns `false`. The new [example page](https://kmk2t.github.io/path2draw/examples/apply/) keeps two canvases in step this way.
- `path2draw`: `draw` sizes the canvas bitmap to the pixels the browser shows the canvas with, so a canvas whose CSS size has a fraction (such as 300.4px) or a device pixel ratio such as 1.25 or 2.625 no longer looks slightly stretched and blurred. Safari does not report that box, so there the bitmap is the fractional CSS size times the ratio, rounded.

## [0.0.5] - 2026-12-13

- Docs: what `docs/api.md`, `docs/ui.md` and `docs/recipes.md` explained is now in the doc comments of the type definitions, so your editor shows it, and in the [reference](./docs/reference/README.md) made from them. The recipes are now [example pages](https://kmk2t.github.io/path2draw/examples/). The code and the API are the same as in 0.0.4.

## [0.0.4] - 2026-12-12

- **Breaking:** the `p2d` command and the Claude Code plugin rakugaki are no longer part of path2draw. `p2d` is still in 0.0.3 on npm (`npm i -g path2draw@0.0.3`).

## [0.0.3] - 2026-12-12

- `path2draw`: `fit` also takes `{ width: n }` to show a fixed number of drawing units across the canvas at 100% and scroll on either axis. **Breaking (TypeScript):** the type of `drawing.fit` now includes this object, so code that expects a string needs to narrow the type.
- `path2draw/ui`: `scrollBeyond` keeps large drawings at a reference scale with horizontal and vertical scroll bars. Scroll bars are easier to grab on touch screens.
- `p2d`: a `--size` bigger than 1280×960 (960×1280 when it is taller than wide) is no longer shrunk to fit the screen: it is shown at the scale of that size and scrolls both ways (two fingers, the wheel or the scroll bars).
- `p2d`: the person who draws can swap the width and the height of the paper and type a size (100 to 4000 on each side) on the page. Not with `--size` or `--image`. Without them, `p2d` accepts a drawing of any size in that range (it used to accept any size up to 1280×960).
  Without `--size` or `--image`, 1280×960 is the starting paper size. The returned image uses the dimensions selected on the page.

## [0.0.2] - 2026-12-11

- The `package.json` in the package has only what a user needs: no `scripts`, `devDependencies` (0.0.1 had one with a `workspace:*` version), `packageManager` or `devEngines`.

## [0.0.1]

The first version on npm.

- `path2draw`: `draw(canvas)` turns a `<canvas>` into a drawing whose shapes are standard `Path2D` objects, with seven tools (`penTool`, `lineTool`, `polylineTool`, `shapeTool` for rectangles, rounded rectangles and ellipses, `eraserTool` with a part eraser, `moveTool` and `editTool` for the points and curves of a shape), undo and redo, zoom and pan, hit testing, saving and reading with `drawing.toJSON()` and the `data` option, and export to SVG and PNG. Shapes are added from SVG path data or from a function that draws on a `CanvasPath` (`drawing.add`). See the [reference](./docs/reference/path2draw.md).
- `path2draw/ui`: a whole drawing app in one call, `mountDrawingApp(el)`, or in a dialog, `openDrawingAppDialog()`, with its CSS included: the tools, colors and widths, the details of the selected shape, a list of shapes, downloads, light and dark themes, English and Japanese, and a layout for phones. See the [reference](./docs/reference/path2draw-ui.md).
- `p2d`: a command (Node 22 or later, no dependencies) that serves a drawing page on the local network, waits until someone draws and presses Done, and saves a PNG (and an SVG with `--format both`). `--image` shows a screenshot under the pen to mark it up.
- No runtime dependencies, ESM only, with type definitions.

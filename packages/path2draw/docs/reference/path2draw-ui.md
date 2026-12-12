# `path2draw/ui`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

The whole drawing app in one call, its CSS included, with `mountDrawingApp` or
`openDrawingAppDialog`. `mountDrawingApp` puts the app in a container, and
`openDrawingAppDialog` opens it in a dialog. Their options turn the parts on and off and take the
changes and the files. The drawing itself is the one of `path2draw`.

```ts
import { … } from "path2draw/ui";
```

| Functions | |
| --- | --- |
| [`mountDrawingApp`](#mountdrawingapp) | Adds a whole drawing app to the container, in one call. |
| [`openDrawingAppDialog`](#opendrawingappdialog) | Opens the drawing app in a modal dialog over the page, in one call. |

| Types | |
| --- | --- |
| [`AppTool`](#apptool) | A tool of the toolbar, as `tools` takes it. |
| [`DrawingApp`](#drawingapp) | What [`mountDrawingApp`](#mountdrawingapp) returns. |
| [`DrawingAppDialogOptions`](#drawingappdialogoptions) | The options of [`openDrawingAppDialog`](#opendrawingappdialog). |
| [`DrawingAppDialogResult`](#drawingappdialogresult) | What [`openDrawingAppDialog`](#opendrawingappdialog) resolves with after "Done". |
| [`DrawingAppOptions`](#drawingappoptions) | The options of [`mountDrawingApp`](#mountdrawingapp). |
| [`ExportedFile`](#exportedfile) | A file of the drawing, made by the Download control (SVG or PNG) of [`mountDrawingApp`](#mountdrawingapp). |
| [`Labels`](#labels) | The words the app shows and the screen readers read. |
| [`ToolName`](#toolname) | The name of a tool that comes with the app. |

## Functions

### `mountDrawingApp`

```ts
function mountDrawingApp(container: Element, options?: DrawingAppOptions): DrawingApp;
```

**Examples:** [annotate-image](https://kmk2t.github.io/path2draw/examples/annotate-image/) ([source](../../../../demo/examples/annotate-image/main.ts)), [export-and-upload](https://kmk2t.github.io/path2draw/examples/export-and-upload/) ([source](../../../../demo/examples/export-and-upload/main.ts)), [japanese-dark](https://kmk2t.github.io/path2draw/examples/japanese-dark/) ([source](../../../../demo/examples/japanese-dark/main.ts)), [react](../../../../demo/examples/react/DrawingApp.tsx), [save-and-restore](https://kmk2t.github.io/path2draw/examples/save-and-restore/) ([source](../../../../demo/examples/save-and-restore/main.ts)), [sign-and-send](https://kmk2t.github.io/path2draw/examples/sign-and-send/) ([source](../../../../demo/examples/sign-and-send/main.ts))

Adds a whole drawing app to the container, in one call: a canvas, the tools, the colors and the
widths, Undo, Redo and Clear, Download (SVG and PNG), the list of shapes with the details of the
selected one, the keys and the CSS. The options
turn parts off and take the changes and the files. The app fills the container (at least 320px
high). When the container is 640px wide or more, the tools are on the left and the list of
shapes on the right; when it is narrower (a phone), the tools are under the canvas and the list
of shapes opens from the bottom.

### `openDrawingAppDialog`

```ts
function openDrawingAppDialog(options?: DrawingAppDialogOptions): Promise<DrawingAppDialogResult | null>;
```

**Examples:** [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](../../../../demo/examples/open-in-dialog/main.ts))

Opens the drawing app in a modal dialog over the page, in one call. Resolves with the drawing
after "Done", or with null after Cancel, Escape, the back gesture, a click outside, or `signal`.
While it is open, another call returns the same promise. A `backgroundImage` that has not loaded
rejects with a `TypeError`, and no dialog opens.

## Types

### `AppTool`

```ts
type AppTool = {
  readonly id: ToolName;
  readonly paints?: boolean;
  readonly selects?: boolean;
  readonly icon?: string | (() => SVGElement);
  readonly label?: string;
  readonly key?: string;
  readonly group?: string;
  make?(context: {
    readonly reach: (event: PointerEvent) => number;
  }): Tool;
} | {
  readonly id: string & {};
  readonly paints: boolean;
  readonly selects: boolean;
  readonly icon: string | (() => SVGElement);
  readonly label: string;
  readonly key?: string;
  readonly group?: string;
  make(context: {
    readonly reach: (event: PointerEvent) => number;
  }): Tool;
};
```

A tool of the toolbar, as `tools` takes it.

- With the `id` of a built-in tool ([`ToolName`](#toolname): `"pen"`, `"eraser"`, …), every other field
 is optional and overrides that tool's defaults:
 `{ id: "eraser", make: () => eraserTool({ radius: 30 }) }`.
- With an `id` of its own, it adds a custom button on the toolbar and requires `paints`,
 `selects`, `icon`, `label` and `make` (missing fields are a compile-time error and throw a
 `TypeError` at runtime).

`icon` may be an SVG string (inserted as HTML, so it must not come from untrusted users) or a
factory `() => SVGElement` (recommended under Strict Trusted Types CSP).

### `DrawingApp`

```ts
interface DrawingApp { … }
```

What [`mountDrawingApp`](#mountdrawingapp) returns.

#### `DrawingApp.destroy`

```ts
destroy(): void;
```

Takes the app away: the drawing, the parts and the keys. The container is as it was.

#### `DrawingApp.disabled`

```ts
disabled: boolean;
```

True stops drawing and disables every button (while sending the drawing, for example).

#### `DrawingApp.drawing`

```ts
readonly drawing: Drawing;
```

The drawing of path2draw on the canvas: `toJSON()`, `toSVG()`, `toBlob()`, `undo()`, events…

Use [`DrawingApp.tool`](#drawingapptool) and [`DrawingApp.theme`](#drawingapptheme) to switch tools or themes from host
code. Changing `drawing.tool`, `drawing.color` or `drawing.lineWidth` directly bypasses the
app's toolbar and paint controls and will leave their displayed state out of sync.

#### `DrawingApp.theme`

```ts
theme: "auto" | "light" | "dark";
```

The current theme: `"auto"`, `"light"` or `"dark"`. Setting it switches the app's theme
without remounting.

**Throws:** `TypeError` when set to anything other than `"auto"`, `"light"` or `"dark"`

#### `DrawingApp.tool`

```ts
get tool(): string;

set tool(id: ToolName | (string & {}));
```

The id of the current tool. Setting it switches the active tool and keeps the toolbar and
selection in sync (no-op while [`DrawingApp.disabled`](#drawingappdisabled) is true).

**Throws:** `TypeError` when set to an id that is not in the app's `tools`

### `DrawingAppDialogOptions`

```ts
interface DrawingAppDialogOptions extends DrawingAppOptions { … }
```

The options of [`openDrawingAppDialog`](#opendrawingappdialog): those of [`mountDrawingApp`](#mountdrawingapp), with the same
defaults, and five of the dialog. "Done" gives the files, so `export: false` is a way to leave
the Download button out.

| Member | Type | |
| --- | --- | --- |
| `anchor?` | `Element` | With `size: "small"`, the element to open next to (the button that opened it, for example). |
| `confirmCancel?` | `() => boolean \| Promise<boolean>` | Asked before Cancel, Escape, the back gesture or a click outside closes a drawing that changed since it opened. Return false (or a promise of false) to keep drawing. |
| `signal?` | `AbortSignal` | Aborting it closes the dialog as Cancel does, without `confirmCancel` (on a route change, for example). |
| `size?` | `"full" \| "small"` | `"full"` (the default) fills the screen. `"small"` is a box of up to 400 × 480 px, like a popover: next to `anchor`, or in the middle; a sheet from the bottom on screens narrower than 640px. |
| `title?` | `string` | The heading of the dialog. The default is the `drawing` label ("Drawing"). |

### `DrawingAppDialogResult`

```ts
interface DrawingAppDialogResult { … }
```

What [`openDrawingAppDialog`](#opendrawingappdialog) resolves with after "Done".

| Member | Type | |
| --- | --- | --- |
| `data` | `DrawingData` | `drawing.toJSON()`. Pass it as `data` to continue next time. |
| `empty` | `boolean` | True when there is no shape (a blank signature, for example). |
| `png` | `Blob` | The PNG, as the Download PNG option makes it: twice the pixels of the drawing, or, with a `backgroundImage`, `background`, white, the picture and the lines as the canvas stacks them, one pixel per drawing unit. |
| `svg` | `string` | The SVG text, as the Download SVG option makes it (coordinates rounded to 2 digits). |

### `DrawingAppOptions`

```ts
interface DrawingAppOptions { … }
```

The options of [`mountDrawingApp`](#mountdrawingapp). Every part is on by default.

| Member | Type | |
| --- | --- | --- |
| `background?` | `string` | The color behind the shapes, also in the exported files. The default is `"#fff"`, or none with `backgroundImage`. |
| `backgroundImage?` | `CanvasImageSource` | A picture to draw on, such as a screenshot: an `<img>` after `await img.decode()`, an `ImageBitmap` or a canvas. It must have loaded; one that has not throws a TypeError.<br><br>It is drawn on white at `(0, 0)`, as large as the drawing, and zooms and scrolls with the lines. Without `width` and `height`, the drawing is the size of the picture: one drawing unit is one pixel of it. With only one of them, the other keeps the picture's aspect ratio.<br><br>The picture is not part of the drawing: `toJSON`, `toSVG`, `toBlob` and the SVG export give the lines only, on no background unless `background` is given. The PNG export stacks them as the canvas does, one pixel per drawing unit: `background`, white, the picture and the lines (so `background` is hidden under the white). The hint on an empty drawing is not shown. |
| `clear?` | `boolean` | False leaves out the button that removes every shape. The default is true. |
| `color?` | `string` | The first color. The default is the first color. |
| `colors?` | `readonly (string \| { readonly value: string; readonly label: string; })[] \| false` | The colors to pick from: a CSS color, or a color with the name that screen readers read and tooltips show (`{ value, label }`). The default is black, red, orange, green and blue. False leaves them out: lines are drawn in `color`. |
| `confirmClear?` | `() => boolean \| Promise<boolean>` | Asked before Clear. Return false (or a promise of false) to keep the drawing. Without it, Clear removes every shape at once, and a notice under the canvas offers Undo for 6 seconds. |
| `customColor?` | `boolean` | False leaves out the swatch with a rainbow ring after the colors, which opens the color picker of the browser so that any color can be picked, and the folded details of a color (its opacity, HEX, RGB and HSL, and the recent colors) in the panel and in the details of the selected shape. The default is true; with `colors: false` there is no swatch. |
| `customLineWidth?` | `boolean` | False leaves out the slider under the widths, which picks any width from 1 to 40 (or up to twice the widest of `lineWidths`, if that is more). The default is true; with `lineWidths: false` there is none. |
| `data?` | `DrawingData` | The drawing to start from, what `drawing.toJSON()` returned. It wins over the saved drawing of `storageKey`. |
| `export?` | `boolean \| readonly ("svg" \| "png")[]` | The Download control: true (the default) shows a Download menu for SVG and PNG, false leaves it out, or pass the formats in their order (one format becomes a direct button). |
| `fileName?` | `string` | The name of the exported file, without the extension. The default is `"drawing"`. |
| `fill?` | `string \| null` | The first fill color, or `null` for no fill. The default is `null`. |
| `fit?` | `"contain" \| "width" \| "auto"` | How the drawing fits the room of the canvas.<br><br>- `"contain"` (the default): the whole drawing, as large as the room lets it be. - `"width"`: the width of the drawing, one CSS pixel per drawing unit or narrower, and as tall  as the room. A taller drawing scrolls up and down: the wheel, two fingers, the scroll bar at  the right, PageUp, PageDown, Home and End. For a long page, such as a full-page screenshot. - `"auto"`: `"width"` when the whole drawing would be narrower than 45% of the room, and  `"contain"` otherwise. It chooses again when the room changes size (a window resized or a  phone turned), and keeps the drawing and Undo.<br><br>100% on the zoom bar is the drawing as it fits. |
| `height?` | `number` | The height of a new drawing, in drawing units. The default is the height the canvas has room for, or the height of `backgroundImage`. |
| `inspector?` | `boolean` | False leaves out the details of the selected shape under the list of shapes: its line and fill colors (any CSS color), its width, its opacity, its dash, line ends, corners and fill rule, and its path data. The default is true; without `layers` there are none. |
| `labels?` | `Partial<Labels>` | The words to change, over those of `lang`: `{ pen: "Brush", drawHere: "Sign here" }`. |
| `lang?` | `"en" \| "ja"` | The language of the words: `"en"` (the default) or `"ja"`. |
| `layers?` | `boolean` | False leaves out the list of shapes and its button. The default is true. |
| `lineWidth?` | `number` | The first line width. The default is the width in the middle of `lineWidths`. |
| `lineWidths?` | `readonly (number \| { readonly value: number; readonly label: string; })[] \| false` | The line widths to pick from. The default is 2, 5 and 12. False leaves them out: lines are drawn `lineWidth` wide. |
| `onChange?` | `(data: DrawingData) => void` | Called with `drawing.toJSON()` after every change: a stroke that ended, Undo, Redo, Clear, and every change in the list of shapes. Not in the middle of a stroke, and not for the drawing the app starts with. |
| `onExport?` | `(file: ExportedFile) => void \| Promise<void>` | Gets the file from the Download menu or button instead of downloading it. While the promise it returns is pending, the Download control is disabled. |
| `paintPopover?` | `boolean` | False lays the colors and the widths out next to the tools, each one press away. The default is true: one button shows the color and the width in use, and opens a panel with the colors and the widths. |
| `scrollBeyond?` | `{ width: number; height: number; }` | The reference size, in drawing units, for scrolling at 100%. If the drawing would need a smaller scale than this reference size to fit the room, the app keeps the reference scale and lets you scroll the drawing on any overflowing axis. It recalculates when the room resizes, keeping the drawing, Undo and zoom.<br><br>Both dimensions must be finite numbers greater than zero. Use with the default `fit: "contain"`. |
| `shortcuts?` | `boolean \| "window"` | The keys. True (the default) hears them while the focus is in the app; `"window"` hears them on the whole page; false binds none. |
| `storageKey?` | `string` | Keeps the drawing in `localStorage` under this key: it is saved 300 ms after the last change (at once when the page is hidden or the app is destroyed), and loaded the next time. A saved drawing that cannot be read is left out, and the drawing starts blank. A drawing without shapes removes the key. |
| `theme?` | `"auto" \| "light" \| "dark"` | `"light"` or `"dark"` fixes the colors; `"auto"` (the default) follows the system. |
| `tool?` | `ToolName \| (string & {})` | The id of the first tool. The default is the first tool. |
| `tools?` | `readonly (ToolName \| AppTool)[]` | The tools, in the order of the toolbar: the names of the tools that come with the app, a name with some fields changed (`{ id: "eraser", make }`), or a whole tool with an id of its own. The default is all nine. A name that is not a tool, two tools with the same id, no tool, or a new tool that misses a field throws a TypeError. |
| `undo?` | `boolean` | False leaves out Undo and Redo, and their keys. The default is true. |
| `width?` | `number` | The width of a new drawing, in drawing units. The default is the width the canvas has room for, or the width of `backgroundImage`. |
| `zoom?` | `boolean` | False leaves out the zoom bar, the keys that zoom (`+`, `-`, `0`) and the gestures (pinch, Ctrl or ⌘ + wheel, two-finger scrolling). The keys that resize and move the selected shape stay. The default is true. |

### `ExportedFile`

```ts
interface ExportedFile { … }
```

A file of the drawing, made by the Download control (SVG or PNG) of [`mountDrawingApp`](#mountdrawingapp).

| Member | Type | |
| --- | --- | --- |
| `blob` | `Blob` | The file: an SVG of the lines with the coordinates rounded to 2 digits, or a PNG of twice the pixels of the drawing. With a `backgroundImage`, the PNG is `background`, white, the picture and the lines as the canvas stacks them, one pixel per drawing unit. |
| `fileName` | `string` | Its name with the extension, such as `"drawing.png"`. |
| `format` | `"svg" \| "png"` | Which format was exported. |

### `Labels`

```ts
interface Labels { … }
```

The words the app shows and the screen readers read. `lang` picks the language, and `labels`
takes an object with only the words you want to change.

When authoring custom translations or overrides, type them as `Partial<Labels>` rather than
`Labels`: new keys may be added in future minor releases, and omitted keys automatically fall
back to the base dictionary chosen by `lang`.

| Member | Type | |
| --- | --- | --- |
| `apply` | `string` | The name of the button that gives the shape the path data that was typed. |
| `black` | `string` | The name of the default color black. |
| `blue` | `string` | The name of the default color blue. |
| `cancel` | `string` | The button of [`openDrawingAppDialog`](#opendrawingappdialog) that closes the dialog without the drawing. |
| `capButt` | `string` | The line cap that ends exactly at the end point. |
| `capRound` | `string` | The line cap with a half circle at the end. |
| `capSquare` | `string` | The line cap that goes half the width past the end point. |
| `clear` | `string` | The name of the button that removes every shape. |
| `cleared` | `string` | What the notice under the canvas says after Clear. Its button is named by `undo`. |
| `close` | `string` | The name of the button that closes the list of shapes when it opens as a sheet. |
| `closePath` | `string` | The name of the button that closes an open path with a line from its end to its start. |
| `colorAlpha` | `string` | The name of the slider of the opacity of a color. |
| `colorDetails` | `string` | The name of the button that unfolds the sliders and the numbers of a color. |
| `colorFormat` | `string` | The name of the list that picks how a color is typed: HEX, RGB or HSL. |
| `colors` | `string` | The name of the group of color swatches (the legend of the palette). |
| `cornerRadius` | `string` | The name of the field for how round the corners of a rectangle are. |
| `customColor` | `string` | The name of the color input that opens the color picker of the browser. |
| `customLineWidth` | `string` | The name of the slider that picks any line width. |
| `dash` | `string` | The name of the dash pattern of the selected shape. |
| `dashCustom` | `string` | The dash preset for numbers typed by hand. |
| `dashDashed` | `string` | The dash preset of long dashes. |
| `dashDot` | `string` | The dash preset that alternates a dash and a dot. |
| `dashDotted` | `string` | The dash preset of dots. |
| `dashOffset` | `string` | The name of the field for where the dash pattern starts. |
| `dashSolid` | `string` | The dash preset with no gaps. |
| `delete` | `string` | The name of the button that removes a shape. |
| `done` | `string` | The button of [`openDrawingAppDialog`](#opendrawingappdialog) that closes the dialog with the drawing. |
| `download` | `string` | The name of the group of download buttons. |
| `downloadPng` | `string` | The name of the button that downloads the drawing as a PNG file. |
| `downloadSvg` | `string` | The name of the button that downloads the drawing as an SVG file. |
| `drawHere` | `string` | The hint on an empty drawing. |
| `drawing` | `string` | The name of the canvas, which screen readers read. |
| `edit` | `string` | The name of the edit tool, which moves the points of a shape. |
| `editPoints` | `string` | The name of the button that switches to the edit tool to drag the points on the canvas. |
| `ellipse` | `string` | The name of the ellipse tool, and of an ellipse in the list of shapes. |
| `eraser` | `string` | The name of the eraser, which removes every shape it touches. |
| `erasers` | `string` | The name of the ▾ button of the toolbar that opens the menu of the erasers (the eraser and the part eraser), and of the menu. |
| `fill` | `string` | The name of the fill color of the selected shape. |
| `fillEvenodd` | `string` | The fill rule that leaves a hole where the path crosses itself. |
| `fillNonzero` | `string` | The fill rule that fills everything inside the path. |
| `fillRule` | `string` | The name of the rule that decides which parts of a crossing path are filled. |
| `green` | `string` | The name of the default color green. |
| `hide` | `string` | The name of the button that hides a shape (pressed while the shape is hidden). |
| `history` | `string` | The name of the group of undo, redo and clear buttons. |
| `invalidDash` | `string` | What says that the typed dash pattern is not a list of numbers of 0 or more. |
| `invalidPath` | `string` | What the path data field says when the text is not path data. `{at}` is the number of the character where it goes wrong, counted from 1, and `{reason}` what is wrong there. |
| `joinBevel` | `string` | The corner that is cut flat. |
| `joinMiter` | `string` | The corner that ends in a point. |
| `joinRound` | `string` | The corner that is rounded. |
| `layers` | `string` | The title of the list of shapes. |
| `line` | `string` | The name of the line tool, and of a straight line in the list of shapes. |
| `lineCap` | `string` | The name of the shape of the ends of a line. |
| `lineColor` | `string` | The name of the line color of the selected shape, in the details under the list of shapes. |
| `lineJoin` | `string` | The name of the shape of the corners of a line. |
| `lock` | `string` | The name of the button that locks a shape (pressed while the shape is locked). |
| `lockAspect` | `string` | The name of the button that keeps the width and the height in proportion. |
| `medium` | `string` | The name of the default width 5. |
| `miterLimit` | `string` | The name of the limit on how long a sharp corner can get. |
| `move` | `string` | The name of the move tool. |
| `moved` | `string` | What screen readers read after a shape moved in the list. `{name}` is the name it had, `{position}` where it is now, counted from the top of the list, and `{count}` the number of shapes. |
| `needStrokeOrFill` | `string` | What says that the last line or fill of the selected shape cannot be taken away. |
| `none` | `string` | The name of the box that takes the line or the fill away. |
| `noShapes` | `string` | What the list of shapes shows while there is no shape. |
| `notAColor` | `string` | What a color field says when its text is not a CSS color. |
| `opacity` | `string` | The name of the opacity slider of the selected shape. |
| `openPath` | `string` | The name of the button that opens a closed path. |
| `orange` | `string` | The name of the default color orange. |
| `paint` | `string` | The name of the button that shows the current color and width and opens the colors and the widths, and of what it opens. |
| `paintTarget` | `string` | The name of the toggle between line color and fill color in the palette. |
| `partEraser` | `string` | The name of the part eraser, which erases only the part of a line it touches. |
| `pathData` | `string` | The name of the SVG path data of the selected shape. |
| `pen` | `string` | The name of the pen tool, and of a freehand line in the list of shapes. |
| `points` | `string` | The title of the list of the points (and control points) of the selected shape. |
| `positionAndSize` | `string` | The title of the section with the position and the size of the selected shape. |
| `recentColors` | `string` | The name of the group of the colors that were picked last. |
| `rect` | `string` | The name of the rectangle tool. |
| `red` | `string` | The name of the default color red. |
| `redo` | `string` | The name of the redo button. |
| `resetZoom` | `string` | The name of the button that shows the zoom as a percentage and puts it back to 100%. |
| `revert` | `string` | The name of the button that puts the path data of the shape back in the field. |
| `roundRect` | `string` | The name of the rounded rectangle tool. A rounded rectangle in the list of shapes is named `shapeRect`. |
| `selection` | `string` | The name of the ▾ button of the toolbar that opens the menu of the tools that select (move and edit), and of the menu. |
| `shape` | `string` | The name of a shape in the list that is not a pen line, a line, a rectangle or an ellipse. When the list has several shapes with the same name, they are numbered from the bottom: "Pen 1", "Pen 2". |
| `shapeRect` | `string` | The name of a rectangle, rounded or not, in the list (`pen` and `line` name the other kinds). |
| `shapes` | `string` | The name of the ▾ button of the toolbar that opens the menu of the shapes (the rectangle, the rounded rectangle and the ellipse), and of the menu. |
| `show` | `string` | The tooltip of the button that shows a hidden shape. |
| `showAllPoints` | `string` | The name of the button that lists all points of a long path. `{count}` is how many there are. |
| `styleDetails` | `string` | The summary of the closed details that hold the dash, the line ends and corners, and the fill rule. |
| `thick` | `string` | The name of the default width 12. |
| `thin` | `string` | The name of the default width 2. |
| `tools` | `string` | The name of the group of tool buttons (the legend of the toolbar). |
| `undo` | `string` | The name of the undo button. |
| `unlock` | `string` | The tooltip of the button that unlocks a locked shape. |
| `width` | `string` | The name of the line width of the selected shape. |
| `widths` | `string` | The name of the group of width swatches (the legend of the widths). |
| `zoomIn` | `string` | The name of the button that zooms in. |
| `zoomOut` | `string` | The name of the button that zooms out. |

### `ToolName`

```ts
type ToolName = "pen" | "line" | "rect" | "roundRect" | "ellipse" | "eraser" | "partEraser" | "move" | "edit";
```

The name of a tool that comes with the app.

`"line"` uses `polylineTool()` (one drag draws a single straight line, and further releases add
vertices to the same line; to draw one separate line per drag, add a custom [`AppTool`](#apptool) with
`make: () => lineTool()`).

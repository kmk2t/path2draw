# The drawing app: `path2draw/ui`

A whole drawing app in one call: nine tools, colors and widths, Undo and Redo, the list of shapes with the details of the selected one, SVG and PNG, the keys, and its CSS. It is an entry of the same package as [the drawing API](api.md), so there is nothing more to install, and a page that imports only `path2draw` carries none of it. The exact signature and the doc comment of every name are in [docs/reference/](reference/path2draw-ui.md), which is made from the source.

```html example=ui-quick-start
<div id="app" style="height: 100dvh"></div>
```

```ts example=ui-quick-start
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!);
```

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="images/demo.webp" width="480" alt="The drawing app on a desktop: the pen, the rounded rectangle (filled with pale blue), the move and edit tools, a color, and the trim tool, with the layers on the right"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="images/demo.png" width="150" alt="The drawing app on a phone: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
</p>

The app fills its container, so give the container a height (without one it gets 320px). For `100dvh`, also set `body { margin: 0 }`. **[Try the demo](https://kmk2t.github.io/path2draw/)**, or see [the examples](https://kmk2t.github.io/path2draw/examples/).

- [Options you will want first](#options-you-will-want-first)
- [Open it in a dialog](#open-it-in-a-dialog)
- [Draw on a picture](#draw-on-a-picture)
- [All options](#all-options)
- [Saving and exporting](#saving-and-exporting)
- [Your own tool](#your-own-tool)
- [Keys](#keys)
- [The details of the selected shape](#the-details-of-the-selected-shape)
- [Zoom](#zoom) and [a long drawing](#a-long-drawing)
- [Layout](#layout)
- [Accessibility](#accessibility)
- [Browsers and size](#browsers-and-size)

## Options you will want first

```ts example=ui-options
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, {
  storageKey: "my-drawing", // keeps the drawing in localStorage for the next visit
  onChange: (data) => console.log(JSON.stringify(data).length), // after every change
  lang: "ja", // the words in Japanese
});
```

- **`storageKey`** keeps the drawing in `localStorage` under this key, so the next visit starts from it. It is written 300 ms after the last change, and at once when the page is hidden or the app is destroyed, so a big drawing does not hold up a stroke. A drawing with no shape removes the key.
- **`onChange`** gets `drawing.toJSON()` after every line, Undo, Redo, Clear and change in the list of shapes: send it to your server. Not in the middle of a line, and not for the drawing the app starts with.
- **`lang`** is the language of the words: `"en"` (the default) or `"ja"`. **`labels`** takes the words to change, over those of `lang`: `{ pen: "Brush", drawHere: "Sign here" }`. Type custom translations as `Partial<Labels>` (not `Labels`) so future label additions remain non-breaking and fall back to `lang`.

`mountDrawingApp(container, options?)` returns:

| Field       | Meaning                                                                                |
| ----------- | -------------------------------------------------------------------------------------- |
| `drawing`   | The drawing of [the API reference](api.md): `toJSON()`, `toBlob()`, `undo()`, events…  |
| `disabled`  | `true` stops drawing and disables every button (while sending, for example)            |
| `theme`     | `"auto"`, `"light"` or `"dark"`; setting it switches the theme without remounting      |
| `tool`      | The id of the current tool; setting it switches the tool and keeps the toolbar in sync |
| `destroy()` | Takes the app away: the drawing, the parts and the keys. The container is as it was    |

Use `app.tool` and `app.theme` to control the app from host code. Changing `app.drawing.tool`, `app.drawing.color` or `app.drawing.lineWidth` directly bypasses the app's controls and leaves their displayed state out of sync.

## Open it in a dialog

`openDrawingAppDialog` opens the app over the page, in a dialog, and gives back the drawing after Done. There is no container to size:

```html example=ui-dialog
<button type="button" id="draw">Draw</button>
<img id="preview" alt="" />
```

```ts example=ui-dialog
import type { DrawingData } from "path2draw";
import { openDrawingAppDialog } from "path2draw/ui";

const preview = document.querySelector<HTMLImageElement>("#preview")!;
let last: DrawingData | undefined; // the drawing of the last Done, to go on from

document.querySelector("#draw")!.addEventListener("click", async () => {
  const result = await openDrawingAppDialog({ data: last });
  if (!result) return; // Cancel, Escape
  last = result.data;
  preview.src = URL.createObjectURL(result.png);
});
```

A small box next to the button that opened it:

```ts example=ui-dialog-small
import { openDrawingAppDialog } from "path2draw/ui";

const button = document.querySelector<HTMLButtonElement>("#sign")!;
button.addEventListener("click", async () => {
  const result = await openDrawingAppDialog({ size: "small", anchor: button });
  if (result && !result.empty) await fetch("/sign", { method: "POST", body: result.png });
});
```

| `size`             | The dialog is                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `"full"` (default) | The whole screen.                                                                                                                   |
| `"small"`          | A box of up to 400 × 480px next to `anchor` (in the middle without one); on a narrow screen (under 640px), a sheet from the bottom. |

What it resolves with after Done:

| Field   | Meaning                                                                    |
| ------- | -------------------------------------------------------------------------- |
| `data`  | `drawing.toJSON()`: pass it as `data` to go on next time                   |
| `png`   | The PNG, as the PNG button makes it (twice the pixels of the drawing)      |
| `svg`   | The SVG text, as the SVG button makes it (coordinates rounded to 2 digits) |
| `empty` | `true` when there is no shape (a blank signature)                          |

- **Done** resolves with that result.
- **Cancel, Escape, the back gesture, and with `small` a click outside** resolve with `null`. (Escape first ends a line being drawn, clears a selection or closes the sheet of shapes.)
- A line that starts inside the box and is let go outside does not close it.

The other options are those of [`mountDrawingApp`](#all-options), with the same defaults. Done gives the files, so `export: false` is a way to leave the Download button out of the dialog. `title` is the heading (default: "Drawing"). `confirmCancel` (`() => boolean` or a promise of one) is asked before a drawing that changed is thrown away; `false` keeps it open. `signal` closes the dialog as Cancel when it aborts. Called while a dialog is open, it returns that dialog's promise.

## Draw on a picture

`backgroundImage` puts a picture under the lines, such as a screenshot to mark up:

```html example=ui-picture
<img id="picture" src="screenshot.png" alt="" hidden />
<div id="app" style="height: 100dvh"></div>
```

```ts example=ui-picture
import { mountDrawingApp } from "path2draw/ui";

const picture = document.querySelector<HTMLImageElement>("#picture")!;
await picture.decode(); // the app takes a picture that has loaded

mountDrawingApp(document.querySelector("#app")!, {
  backgroundImage: picture, // the drawing is the size of the picture
  color: "#e03131",
});
```

- **The picture** must have loaded: an `<img>` after `await img.decode()`, an `ImageBitmap` or a canvas. One that has not loaded throws a `TypeError`.
- **The size**: the drawing is the size of the picture, one drawing unit to one pixel of it. `width` and `height` stretch the picture to another size; with only one of them, the other keeps its aspect ratio. A drawing from `data` or `storageKey` keeps its own size, and the picture is stretched to it.
- **Zoom**: the picture is drawn on white under the lines, in the same view, so it zooms and scrolls with them.
- **The files**: PNG (the button, and `png` of the dialog) is stacked as the canvas shows it, one pixel per drawing unit: `background`, white, the picture and the lines (so `background` is hidden under the white). SVG, `onChange`, `toJSON()`, `toSVG()` and `toBlob()` have the lines only, with no background unless you give `background`. Keep the address of the picture next to the saved data yourself.
- The hint on an empty drawing is not shown, so it does not cover the picture.

Without the app, `draw` draws a picture under the lines with [`beforeDraw`](api.md#zoom).

## All options

Every option is optional.

### What the app shows

Everything is on by default. A part that is off is gone with its keys.

| Option            | Type                  | Default                         | Meaning                                                             |
| ----------------- | --------------------- | ------------------------------- | ------------------------------------------------------------------- |
| `tools`           | array                 | all nine                        | Names, in the order of the toolbar, or [your own](#your-own-tool)   |
| `colors`          | array or `false`      | black, red, orange, green, blue | `"#e03131"` or `{ value, label }`. `false`: lines in `color`        |
| `customColor`     | boolean               | `true`                          | `false` leaves out the swatch that picks any color, and the details |
| `paintPopover`    | boolean               | `true`                          | `false` lays the colors and the widths out by the tools             |
| `lineWidths`      | array or `false`      | 2, 5, 12                        | `5` or `{ value, label }`. `false`: lines `lineWidth` wide          |
| `customLineWidth` | boolean               | `true`                          | `false` leaves out the slider that picks any width                  |
| `undo`            | boolean               | `true`                          | `false` leaves out Undo and Redo                                    |
| `clear`           | boolean               | `true`                          | `false` leaves out Clear                                            |
| `layers`          | boolean               | `true`                          | `false` leaves out the list of shapes                               |
| `inspector`       | boolean               | `true`                          | `false` leaves out the details of the selected shape                |
| `export`          | boolean or array      | `true`                          | `false` leaves out SVG and PNG; `["png"]` shows only PNG            |
| `zoom`            | boolean               | `true`                          | `false` leaves out the [zoom](#zoom) bar, its keys and the gestures |
| `shortcuts`       | boolean or `"window"` | `true`                          | The [keys](#keys): in the app, on the whole page, or none           |

The tools are `"pen"`, `"line"`, `"rect"`, `"roundRect"`, `"ellipse"`, `"eraser"`, `"partEraser"`, `"move"` and `"edit"`. Without `move` and `edit`, Delete and Escape do nothing; without `undo`, Ctrl+Z does nothing. When nothing is left in the bar on top, the bar goes too.

`"line"` draws a line of straight pieces (`polylineTool`): press and release for the first piece, then each release adds a point to the end of the same line, one point for each Undo. The line ends with a double press at its last point, with Enter or Escape, or when it is let go at its first point (it is closed, with three points or more); the next press starts a new line, as does switching to another tool and back. In the list of shapes it is named Line. To draw one separate line at a time, give `tools` a custom `AppTool` whose `make` is `() => lineTool()` (`lineTool` of the main entry; the [own tool](#your-own-tool) section shows the fields).

The tool bar has five buttons for the nine tools, because tools that do the same kind of thing share one slot: `"rect"`, `"roundRect"` and `"ellipse"` (the group `"shapes"`), `"eraser"` and `"partEraser"` (`"erasers"`), `"move"` and `"edit"` (`"selection"`). A slot shows the tool picked last (the first at the start; it is not saved). The ▾ button beside it opens a menu of its tools, each with its icon and its name: ArrowDown opens it too, the arrow keys, Home and End move in it, Enter or a click picks one, and Escape closes it. The keys of the tools (R, Shift + R, O, E, Shift + E, V, A) change the face of the slot as well. With only one tool of a group in `tools` it is an ordinary button, with no ▾, and `{ id: "edit", group: undefined }` gives a tool a button of its own again. A tool of your own joins a slot with the `group` field of its `AppTool` (the same `group` string: tools that have it share one slot); the ▾ button is named by the group, a key of `labels` (`"shapes"`, `"erasers"`, `"selection"`) or the text itself.

The colors and the widths are behind one button, which shows the line color, the fill color and the width in use (those of the selected shape while there is one). It opens a panel with a **Line / Fill** target switch, the colors (with a **None** swatch when Fill is active) and the widths; the panel stays open while you pick, and closes on Escape or on a press outside, which can be the first press of the next line. `paintPopover: false` lays the colors and the widths out next to the tools instead, each one press away.

In the panel, after the colors comes a swatch with a rainbow ring: it opens the color picker of the browser, so the person who draws can pick any color, not only the ones of `colors`. While the picker is open, the next line follows the color under the pointer; a selected shape is recolored once, when the picker gives its color (one step of Undo). The swatch shows the color picked last, and is marked while that color is in use. `customColor: false` leaves it out, for an app that must keep to its own colors.

Under the swatches is a folded **Color details** part (a `<details>`, so it needs no second popover and works the same in a Shadow DOM or a browser without the Popover API). It has the same four parts in the line and fill colors of the panel and in the line and fill colors of the selected shape:

- an **opacity** slider (0 to 100%, in steps of 1). A color that is not opaque is written as `rgba(r, g, b, a)` (and one that is opaque as `#rrggbb`), so the canvas, the SVG and the PNG show the same color. The swatches show it over a checkerboard (a plain frame in forced colors). Pick a new color with the color picker and the opacity stays.
- a list of **HEX**, **RGB** and **HSL**: HEX is a text field (`#rrggbb`, `#rrggbbaa` or any CSS color; a wrong one says "Not a color" and changes nothing), RGB is three numbers 0 to 255 and HSL is a hue 0 to 360 and a saturation and a lightness 0 to 100.
- the **recent colors**: the last six colors picked that are not in `colors`, the newest first, one press puts one on the line. They are kept as long as the editor, and are the same in the panel and in the details of the shape (`editor.recentColors`).

While nothing is selected, the next line follows the slider and the numbers as they move; a selected shape gets the color once, when the slider is let go or a number is committed (one step of Undo). `customColor: false` leaves the details and the recent colors out of the panel and of the details of the shape.

Under the widths is a slider for any width from 1 to 40 (or up to twice the widest of `lineWidths`, if that is more), in steps of 1, with a line of that width and its number beside it. While the slider moves, the next line follows it; a selected shape gets the width once, when the slider is let go (one step of Undo). A width that is not one of `lineWidths` marks none of them. `customLineWidth: false` leaves the slider out.

SVG and PNG are one Download button that opens a menu of the two; with one format (`export: ["png"]`) it is a button that downloads at once.

### Talking to your page

| Option         | Type     | Default     | Meaning                                              |
| -------------- | -------- | ----------- | ---------------------------------------------------- |
| `onChange`     | function | none        | `(data) => …` after every change                     |
| `onExport`     | function | none        | `(file) => …` instead of the download                |
| `confirmClear` | function | none        | `() => boolean` or a promise of one, before Clear    |
| `fileName`     | string   | `"drawing"` | The name of the exported file, without the extension |

While the promise of `onExport` is pending, the buttons are disabled. Clear does not ask: it removes every shape at once and shows "Everything cleared" with an Undo button under the canvas for 6 seconds, counted again from when the focus or the pointer leaves it (one Undo, or Ctrl or ⌘ + Z, brings everything back; the notice goes away at once when the drawing changes, and gives the focus it had to the app, or to the Undo button after its own Undo). Pass `confirmClear` only if you want a question first: returning `false` keeps the drawing.

### The drawing

| Option            | Type              | Default                               | Meaning                                                      |
| ----------------- | ----------------- | ------------------------------------- | ------------------------------------------------------------ |
| `width`, `height` | number            | the room the canvas has               | The size of a blank drawing, in drawing units                |
| `background`      | string            | `"#fff"`; none with `backgroundImage` | The color behind the shapes, also in the files               |
| `backgroundImage` | CanvasImageSource | none                                  | A [picture under the lines](#draw-on-a-picture), loaded      |
| `fit`             | string            | `"contain"`                           | `"width"` or `"auto"` for a [long drawing](#a-long-drawing)  |
| `scrollBeyond`    | { width, height } | none                                  | Reference size for scrolling [a big drawing](#a-big-drawing) |
| `data`            | DrawingData       | none                                  | A drawing to start from (`drawing.toJSON()`)                 |
| `storageKey`      | string            | none                                  | Keeps the drawing in `localStorage` under this key           |

`data` wins over the saved drawing of `storageKey`. A saved drawing that cannot be read is left out. A blank drawing is as big as the room the canvas has when the app starts, or as the `backgroundImage`; a saved drawing keeps its own size.

### The start, the words and the colors

| Option      | Type             | Default                    | Meaning                                            |
| ----------- | ---------------- | -------------------------- | -------------------------------------------------- |
| `tool`      | string           | the first tool             | The id of the first tool                           |
| `color`     | string           | the first color            | The first color                                    |
| `fill`      | string or `null` | `null`                     | The first fill color, or `null` for no fill        |
| `lineWidth` | number           | the middle of `lineWidths` | The first line width                               |
| `lang`      | string           | `"en"`                     | The language of the words: `"en"` or `"ja"`        |
| `labels`    | object           | none                       | The words to change, over those of `lang`          |
| `theme`     | string           | `"auto"`                   | `"light"` or `"dark"`; `"auto"` follows the system |

### Theming and CSS contract

The app's styles live in the cascade layer `@layer path2draw-ui`, so any unlayered page CSS or custom properties set on the container override them cleanly. The 11 `--p2d-*` custom properties below are the supported styling contract:

| Custom property   | Default (light)         | Default (dark)  | Used for                             |
| ----------------- | ----------------------- | --------------- | ------------------------------------ |
| `--p2d-bg`        | `#f1f3f5`               | `#15171a`       | App backdrop                         |
| `--p2d-surface`   | `#ffffff`               | `#22262b`       | Panels, popovers and buttons         |
| `--p2d-fg`        | `#1f2328`               | `#e6e8eb`       | Primary text and icons               |
| `--p2d-muted`     | `#59636e`               | `#a3acb5`       | Secondary text and hints             |
| `--p2d-border`    | `#7d8590`               | `#6e7781`       | Borders and dividers                 |
| `--p2d-accent`    | `#1971c2`               | `#4dabf7`       | Active tool, focus rings and accents |
| `--p2d-accent-fg` | `#ffffff`               | `#0b1d2e`       | Foreground on `--p2d-accent`         |
| `--p2d-radius`    | `10px`                  | `10px`          | Corner radius                        |
| `--p2d-gap`       | `4px`                   | `4px`           | Spacing between controls             |
| `--p2d-target`    | `32px` (`44px` coarse)  | `32px` (`44px`) | Minimum interactive control size     |
| `--p2d-font`      | `system-ui, sans-serif` | same            | UI font family                       |

Internal class names (`.p2d-*`) and internal variables (`--_p2d-*`) are implementation details and may change in any release.

## Saving and exporting

Send the drawing to your server after every change, and show the exported file on the page instead of downloading it:

```html example=ui-save
<div id="app" style="height: 100dvh"></div>
<img id="preview" alt="" />
```

```ts example=ui-save
import { mountDrawingApp } from "path2draw/ui";

const preview = document.querySelector<HTMLImageElement>("#preview")!;

mountDrawingApp(document.querySelector("#app")!, {
  data: await (await fetch("/drawing")).json(), // start from the saved drawing
  onChange: (data) => fetch("/drawing", { method: "PUT", body: JSON.stringify(data) }),
  onExport: ({ blob, fileName }) => {
    preview.src = URL.createObjectURL(blob);
    preview.alt = fileName;
  },
});
```

`data` is what `drawing.toJSON()` returns, so what `onChange` got starts the app again. To send it once instead (a form, a "Done" button), read `app.drawing` when you need it: `app.drawing.toJSON()`, `app.drawing.toSVG()` or `await app.drawing.toBlob()`, and set `app.disabled = true` while it is on its way.

An `ExportedFile` is `{ format: "svg" | "png", blob, fileName }`: the SVG has the coordinates rounded to 2 digits, the PNG has twice the pixels of the drawing (on a [picture](#draw-on-a-picture), one pixel per drawing unit), and `fileName` has the extension (`"drawing.png"`).

## Your own tool

A tool in `tools` is a name, a name with the fields to change, or a whole tool with an id of its own. A name with fields keeps the rest of that tool, such as a bigger eraser for fingers:

```ts example=ui-own-tool
import { eraserTool, penTool } from "path2draw";
import { type AppTool, mountDrawingApp } from "path2draw/ui";

const marker: AppTool = {
  id: "marker",
  paints: true, // uses the color and the width
  selects: false, // shows the selected shape (like move and edit)
  icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 15 8-8 3 3-8 8H9zM4 20h16"/></svg>',
  label: "Marker", // a key of Labels, or the text itself
  key: "m",
  make: () => penTool({ lineWidth: 20 }), // the color of the app, always 20 wide
};

mountDrawingApp(document.querySelector("#app")!, {
  tools: [
    "pen",
    marker,
    { id: "eraser", make: ({ reach }) => eraserTool({ radius: (e) => reach(e) * 2 }) },
  ],
});
```

`make` gets `reach(event)`: 16 for a finger, 8 for a mouse or a pen. The app calls it when the tool is picked. The color and the width the user picks are `drawing.color` and `drawing.lineWidth`, and `penTool`, `lineTool`, `polylineTool` and `shapeTool` draw with them unless you give them a `strokeStyle` or a `lineWidth`. `icon` may be an SVG string (inserted as HTML, so it must not come from untrusted users) or a factory `() => SVGElement` (recommended under Strict Trusted Types CSP).

> **Limitation:** `AppTool.make` is for customizing the options of the seven built-in `path2draw` tool functions (`penTool`, `lineTool`, `polylineTool`, `shapeTool`, `eraserTool`, `moveTool`, `editTool`), because the `Tool` return type is opaque. If you need custom pointer behavior that handles `pointerdown`/`pointermove` directly (such as pressure-sensitive variable-width ink with `perfect-freehand`, as in the example [Pen pressure](https://kmk2t.github.io/path2draw/examples/pen-pressure/)), use [`draw()`](api.md#your-own-tool) from `path2draw` instead of `path2draw/ui`.

A name that is not a tool, two tools with the same id, an empty list, or a new tool without `paints`, `selects`, `icon`, `label` or `make` throws a `TypeError` that names the tools there are.

## Keys

| Key                                      | Does                                                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Ctrl or Cmd + Z                          | Undo                                                                                               |
| Ctrl or Cmd + Shift + Z, Ctrl or Cmd + Y | Redo                                                                                               |
| Delete, Backspace                        | Remove the selected shape                                                                          |
| Escape                                   | End the line being drawn; clear the selection; close the sheet of shapes                           |
| Enter (on the canvas or the page)        | End the line being drawn                                                                           |
| P, L, R, Shift + R, O                    | Pen, Line, Rect, Rounded rect, Ellipse                                                             |
| E, Shift + E, V, A                       | Eraser, Part eraser, Move, Edit                                                                    |
| `+` or `=`, `-`, `0`                     | Zoom in, zoom out (1.25 times each), back to 100%                                                  |
| `]`, `[`                                 | Selected shape 1.1 times bigger, smaller (around its center)                                       |
| ← ↑ → ↓ (Shift: 10 times as far)         | Selected shape moves 1 unit; with nothing selected, scrolls the view 50px                          |
| PageUp, PageDown, Home, End              | Scroll vertically while showing part of a [long](#a-long-drawing) or [big drawing](#a-big-drawing) |

The keys do nothing while a text field, a select or an editable element has the focus, and while `app.disabled` is true. Each press of `]`, `[` or an arrow is one step of Undo. The arrow keys and Enter work while the focus is on the canvas, the app or the page, not on a button or in the list of shapes (Enter on a button still presses it). Escape ends a line that is being drawn wherever the focus is; with no line to end it clears the selection, closes the sheet of shapes or, in a dialog, cancels, as before. `zoom: false` leaves out `+`, `-` and `0`; the rest stay. In the list of shapes, ↑ and ↓ move the focus, Alt + ↑ and Alt + ↓ move the shape, Enter and Space select it, Delete removes it, H hides it and L locks it. In the path data of the selected shape, Ctrl or Cmd + Enter applies it and Escape puts it back.

By default the keys are heard while the focus is in the app, so the keys of the rest of your page stay as they are; the app takes the focus when you start drawing. `shortcuts: "window"` hears them on the whole page, for a page that is only the app.

## The details of the selected shape

Under the list of shapes, the app shows the selected shape: its line color, fill color, line width and opacity, and, in three folded parts, its style details, its position and size, and its path data. Each change is one step of Undo.

- **A color** (line and fill alike) is a **None** box, a swatch and a text field. The field takes any CSS color (`#e03131`, `rgb()`, `rgba()`, `hsl()`, a name), also one with an alpha, which is kept as typed; a wrong one says "Not a color" and the shape stays as it was. Pick or type a color while None is checked and it turns the line or the fill on again. A folded **Color details** under the field has the opacity slider, HEX / RGB / HSL and the recent colors ([above](#what-the-app-shows)); `customColor: false` leaves it out.
- **None** takes the line or the fill away, so a shape can be only a fill or only a line. It puts back the color the shape had before (then the other color, then the color of the editor). The last one of the two cannot be taken away: its None box is disabled ("Keep line or fill"), and emptying its text says so and changes nothing. A shape added with `drawing.add(d, {})` has neither; both boxes are checked and either can be unchecked. While there is no line, the width is disabled.
- **The line width** is a number over 0.
- **The opacity** (`globalAlpha`) is a slider from 0% to 100% with its value beside it. The value follows the slider while it moves; the shape gets it once, when the slider is let go (one step of Undo). 100% is written as no `globalAlpha`.
- **Style details** is a closed part with the rest of [`PathStyle`](api.md#shapes):
  - **Dash** is a list of Solid, Dashed (`8, 4`), Dotted (`2, 4`), Dash-dot (`10, 4, 2, 4`) and Custom, with the numbers beside it. Pick Custom and the focus goes to the numbers; type them with commas or spaces (`6 3`) and press Enter. Numbers that are not 0 or more say "Enter numbers of 0 or more" and the shape stays as it was; Escape puts back the shape's own. Empty is Solid. **Dash offset** is where the pattern starts, and is disabled while the line is solid.
  - **Line cap** (Flat, Round, Square) and **Corners** (Sharp, Round, Bevel) are radio buttons with a small picture of the shape each, so they do not rely on color. **Miter limit** is a number over 0 (10 when not set), and is disabled unless the corners are Sharp.
  - **Fill rule** (Nonzero, Even-odd) is disabled while there is no fill. While there is no line, everything about the line above is disabled.
  - A choice of the default (Flat, Sharp, Nonzero, a limit of 10, an offset of 0) is written as no value.
- **Position & size** is a closed part with the box of the shape ([`bounds`](api.md#shapes), in drawing units, two decimals). **X** and **Y** move the shape with its `transform` (the `Path2D` and the form of its path data stay), as one step of Undo. **W** and **H** resize it from its top left corner, and the lock button beside them (**Lock aspect ratio**, on at first) keeps the two in proportion; both are at least 1 (anything smaller, or not a number, goes back to what it was), and a vertical line has no W and a horizontal line no H, as they are disabled. The shape is written again with [`update`](api.md#shapes) (one step of Undo), so the scale goes into its geometry and the line stays as wide as it was drawn. A rectangle, a rounded rectangle and an ellipse are written again in the form `editTool` has handles for, so they keep them; any other path is scaled point by point (an arc becomes the scaled ellipse). **Corner radius** shows for a rectangle and a rounded rectangle written as `shapeTool` writes them (`M L L L Z` and `M L A L A L A L A Z`): 0 is a rectangle, more is a rounded rectangle, up to half of the shorter side.
- **The path** part (named Path data) has two buttons and a closed **Points** list above the path data:
  - **Close path** / **Open path** adds or takes away the closing `Z` of one line of `M L Q C` (two sides or more, or one curve), as one step of Undo. It is not there for a rectangle, a rounded rectangle, an ellipse, a path with an arc or with more than one line. A closed line is filled and has its last side stroked.
  - **Edit on canvas** switches to the edit tool and keeps the shape selected (`aria-pressed` while the edit tool is in use). It is there only when the app has the edit tool.
  - **Points** has a row for each command (`M L Q C A`, not `Z`) with a badge of its letter and a number field for each coordinate: **X** and **Y** of its end point, **C1 X/Y** and **C2 X/Y** of a `C`, **Q X/Y** of a `Q`, and **RX** and **RY** (more than 0) of an `A`. Enter or leaving the field writes it with [`update`](api.md#shapes) as one step of Undo; a value that is not a number goes back. The path is not fitted or thinned again: only that command changes, and with an end point also the control points that hang on it (the second of a `C` that ends there, the first of the `C` that starts there, both ends of a closed line that ends where it starts) move by the same amount, as `editTool` does, so a curve of the pen (`c`) can go between the list and `editTool` and keep its shape. The path is then written as absolute `M L Q C A Z`, which `editTool` reads and writes back as `c`. At most 30 rows are made at first; a longer path has a **Show all N points** button, and another shape starts with 30 again.
- **The path data** is checked 150 ms after you stop typing, and the message says at which character it is wrong. Apply (or Ctrl or Cmd + Enter, or leaving the field) writes it with [`update`](api.md#shapes); Revert (or Escape) puts back the shape's own. Path data that is wrong is never written.
- Nothing is selected: the details are not shown. `inspector: false` leaves them out, and so does `layers: false`.

## Zoom

A small bar over the corner of the canvas (bottom right; top right when the app is narrower than 640px): **−**, the zoom (press it to go back to 100%) and **+**. Each press is 1.25 times, around the middle of the view; the zoom goes from 100% to 800%. The zoom is only the view: it is not saved, not exported and not an undo step. The app also turns on the gestures of [`zoomGestures()`](api.md#zoom) (pinch, Ctrl or ⌘ + wheel, two-finger scrolling), and screen readers hear the zoom (`aria-live`). `zoom: false` takes the bar, the keys and the gestures away.

### A long drawing

A tall drawing, such as a screenshot of a whole page, is a thin strip when all of it fits the room. `mountDrawingApp(app, { backgroundImage: screenshot, fit: "auto" })` shows it by its width instead and scrolls it up and down:

- **`"width"`**: the paper is as tall as the room and as wide as the room or the drawing (one CSS pixel per unit at most), in the middle. The wheel, two fingers, the scroll bar at the right of the paper, PageUp, PageDown (90% of the view), Home and End scroll it. 100% on the zoom bar is the paper at this width.
- **`"auto"`**: `"width"` when the whole drawing would be narrower than 45% of the room, `"contain"` otherwise. It chooses again when the room changes (a resized window, a turned phone); the drawing and Undo stay.
- **`"contain"`** (the default): the whole drawing, as before.

The scroll bar and the page keys work with `zoom: false` too; the wheel and two fingers come with `zoom`.

### A big drawing

Set `scrollBeyond` to a reference size in drawing units, for example `{ width: 960, height: 1280 }`. If the whole drawing fits at the scale of the reference size, the app shows the whole drawing as usual. If it needs a smaller scale to fit, the app uses the reference scale at 100% zoom and lets you scroll on any axis where the drawing extends past the canvas.

Drag the scroll bars at the right and bottom of the paper, use the wheel (Shift + wheel goes sideways), or move two fingers on the canvas. One finger on the canvas draws. With the canvas or app focused, use the arrow keys with no shape selected, or PageUp, PageDown, Home and End to scroll vertically. The bars and page keys also work with `zoom: false`.

Both dimensions must be finite numbers greater than zero. Use `scrollBeyond` with the default `fit: "contain"`. The app chooses the scale again when the room changes size and keeps the drawing, Undo and zoom.

## Layout

The layout follows the width of the container, not of the window (a container query), so the app fits a column of your page too:

- **Narrower than 640px:** Undo, Redo, Clear, Download and the button of the list of shapes on top, the canvas, then the tools with the button of the colors and the widths at the end of their row (the tools take a second row when large text, or an app narrower than about 340px, makes them too wide to fit). The panel of the colors and the widths opens above its button. The list of shapes opens as a sheet from the bottom.
- **640px or wider:** the tools and, under them, the button of the colors and the widths in a column on the left, the canvas in the middle, the list of shapes on the right. The panel opens beside its button, over the canvas. The same button closes and opens the list.
- **Low and wide** (480px high or less, and at least 1.3 times as wide as high, such as a phone held sideways), at any width: the tools (by their icons; their names stay for screen readers and in their tooltips) and the button of the colors and the widths in a column on the left, the canvas in the middle with the whole height, and Undo, Redo, Clear, Download and the button of the list of shapes in a column on the right. The list of shapes starts closed and opens over the canvas from the right. The app marks this with `data-p2d-low` on its root.

The canvas keeps the aspect ratio of the drawing inside the room it has. "Draw here" shows while the drawing is empty. The app keeps clear of the notch of a phone on its sides and at the bottom (`env(safe-area-inset-*)`); a page that reaches under the notch (`viewport-fit=cover`) keeps clear of it at the top itself.

## Accessibility

- The tools, the colors and the widths are radio buttons in a `<fieldset>` with a `<legend>`: arrow keys move between them, and screen readers say "Pen, 1 of 5". The tools of a slot are one of the five: only the one the slot shows is there. Its ▾ button is named "More shapes", "More erasers" or "More ways to select" (`aria-haspopup="menu"`, `aria-expanded`); the menu is a popover with `role="menu"`, its items are `menuitemradio` with `aria-checked`, and the focus goes to the tool that is showing when it opens and back to the slot when a tool is picked (to ▾ on Escape). The ▾ button is as big as the tools, and in forced colors the tool that is picked and the open ▾ button have `Highlight`.
- The button of the colors and the widths is named "Color and width" (`aria-haspopup="dialog"`, `aria-expanded`); its panel is a popover with `role="dialog"` and the same name, and the focus goes to the color that is picked when it opens. Inside, a radio group ("Line or fill") switches between line color and fill color (showing "None" in fill mode). The Download button (`aria-haspopup="menu"`) opens a popover with `role="menu"` of two `menuitem`s. Escape in a panel or a menu closes only that, gives the focus back to its button, and leaves a dialog around the app open.
- Every button that shows only an icon has an `aria-label`, and a `title` that names its key. Hide and Lock are `aria-pressed`; the row of the selected shape is `aria-current`; the button of the sheet has `aria-expanded` and `aria-controls`.
- The focus shows as a ring (`:focus-visible`). Under a mouse, a button and a tool that is not picked get a darker background. A button is 44px on a touch screen and 32px otherwise. The colors meet WCAG AA, light and dark. The list of shapes is `role="list"`, which Safari needs to read a list without bullets as a list.
- `openDrawingAppDialog` is named by its title, a level-1 heading. The focus starts on the tool in use, where the keys of the app work. While Done makes the files or `confirmCancel` is asked, Cancel and Done are `aria-disabled` (they keep the focus and do nothing), and the focus goes back where it was when the question is answered "no". The page behind does not scroll: the dialog and its backdrop have `overscroll-behavior: contain` (a browser that ignores it on a box that does not scroll, such as Safari, may move the page a little), and the app leaves the style of the page alone.
- The sheet of the list of shapes on a narrow screen is a dialog while it is open: `role="dialog"` and `aria-modal`, named by the title of the list. The focus moves to its close button and goes round inside it with Tab, the rest of the app is `inert` (a browser before Chrome 102, Firefox 112 and Safari 15.5 ignores `inert`), and Escape or the close button gives the focus back to the button that opened it. Beside the canvas it is a plain column, as before.
- In forced colors (Windows high contrast), the tool that is picked is filled with `Highlight`, the color swatches keep their colors, the width samples are drawn, the color or width that is picked has a ring, and so has the button of the list of shapes while the list is open.
- The canvas is an image (`role="img"`) named "Drawing". The list of shapes reads where a moved shape went (`aria-live`). The zoom bar has named buttons (the one that puts the zoom back is "Reset zoom 125%", with the percentage it shows, so voice control finds it by its text), and the zoom is read aloud (`aria-live`) when it changes.
- The scroll bars have 32px-wide touch targets on a coarse pointer and stay 12px thick visually. The bars are hidden from assistive technology. When `scrollBeyond` shows part of a drawing, Tab can focus the canvas for [keyboard scrolling](#keys).
- The folded Color details are a `<details>` (the summary is a button the keyboard opens with Enter or Space). The slider is named "Color opacity" and reads its value (`aria-valuetext`, "50%"), the list is "Color format", the numbers are named by their letter (R, G, B or H, S, L), the recent colors are a group named "Recent colors" of buttons named by their color, and a wrong HEX is `aria-invalid` with its message read. In forced colors the swatches keep their colors without the checkerboard, and the recent colors keep a frame. The touch screen has 44px targets and 16px text in the fields.
- Every field of the details of the selected shape has a name. A color, a dash or path data that is wrong is `aria-invalid`, and its message is read (`aria-describedby`, `aria-live`). The style details are a `<details>` whose summary has no heading; the line cap, corners and fill rule are `radiogroup`s of native radio buttons (arrow keys move), and the one that is picked is filled and bold, and `Highlight` in forced colors.
- The tests run axe-core on the app, light and dark, and find no violation.

The drawing itself is pixels on a canvas: a screen reader cannot read what was drawn. The list of shapes gives each shape a name and the keys to reach it.

## Browsers and size

The UI runs in **Chrome 114, Edge 114, Firefox 125 and Safari 17.0** (where container queries, `color-mix()` and the Popover API all exist together; the core [`path2draw`](api.md#browsers) entry itself supports Chrome 98, Edge 98, Firefox 94 and Safari 15.4; see also the [SSR framework guide](../../../demo/examples/react/README.md)). In older browsers that lack these features, container queries fall back to the narrow layout, `color-mix()` falls back to solid surface/border colors, and the tool/color/export menus fall back to a fixed-positioned panel instead of calling the Popover API. CSS anchor positioning is used where supported, with viewport-clamped positioning elsewhere.

The app puts its CSS into the document (or the shadow root) of the container once, as a constructed style sheet, or as a `<style>` element in a browser without them (Safari before 16.4). A Content Security Policy of `style-src 'self'` does not stop the constructed style sheet; only the `<style>` element of an older Safari needs `style-src 'unsafe-inline'`.

All built-in icons are created with `document.createElementNS` rather than `innerHTML`, so the default app works under Strict Trusted Types (`Content-Security-Policy: require-trusted-types-for 'script'`). When adding a custom `AppTool` under Trusted Types, pass `icon: () => SVGElement` instead of an SVG string.

The app adds about <!-- generated:size-app-added -->36 kB<!-- /generated:size-app-added --> of gzip, CSS included, to a page with all seven tools of the main entry ([Size](api.md#size)). It picks its tools by name, so all nine are always in it.

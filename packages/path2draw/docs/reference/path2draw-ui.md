# `path2draw/ui`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

The whole drawing app in one call, its CSS included, with `mountDrawingApp` or
`openDrawingAppDialog`. `mountDrawingApp` puts the app in a container, and
`openDrawingAppDialog` opens it in a dialog. Their options turn the parts on and off and take the
changes and the files. The drawing itself is the one of `path2draw`.

It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
page that imports only `path2draw` carries none of it. The app has nine tools, colors and
widths, Undo and Redo, the list of shapes with the details of the selected one, SVG and PNG, the
keys, and its CSS. Because it picks its tools by name, every tool is always in it.

Browsers. The app runs in Chrome 114, Edge 114, Firefox 125 and Safari 17.0, where container
queries, `color-mix()` and the Popover API all exist together; the drawing API of `path2draw`
itself supports older browsers. In older browsers that lack these features, container queries
fall back to the narrow layout, `color-mix()` falls back to solid surface and border colors,
and the tool, color and export menus fall back to a fixed-positioned panel instead of calling
the Popover API. CSS anchor positioning is used where supported, with viewport-clamped
positioning elsewhere.

The app puts its CSS into the document (or the shadow root) of the container once, as a
constructed style sheet, or as a `<style>` element in a browser without them (Safari before
16.4). A Content Security Policy of `style-src 'self'` does not stop the constructed style sheet;
only the `<style>` element of an older Safari needs `style-src 'unsafe-inline'`. All built-in
icons are created with `document.createElementNS` rather than `innerHTML`, so the default app
works under Strict Trusted Types (`require-trusted-types-for 'script'`). When adding a custom
tool under Trusted Types, pass `icon: () => SVGElement` instead of an SVG string. Importing the
entry at module top level does not touch browser globals, so SSR frameworks can import it as
long as the functions are only called on the client.

```ts
import { … } from "path2draw/ui";
```

| Functions | |
| --- | --- |
| [`mountDrawingApp`](#mountdrawingapp) | Adds a whole drawing app to the container, in one call. |
| [`openDrawingAppDialog`](#opendrawingappdialog) | Opens the drawing app in a modal dialog over the page, in one call. |

| Types | |
| --- | --- |
| [`AppTool`](#apptool) | A tool of the toolbar, as [`DrawingAppOptions.tools`](#drawingappoptions) takes it. |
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

**Examples:** [annotate-image](https://kmk2t.github.io/path2draw/examples/annotate-image/) ([source](../../../../demo/examples/annotate-image/main.ts)), [app](https://kmk2t.github.io/path2draw/examples/app/) ([source](../../../../demo/examples/app/main.ts)), [app-animate](https://kmk2t.github.io/path2draw/examples/app-animate/) ([source](../../../../demo/examples/app-animate/main.ts)), [app-inspector](https://kmk2t.github.io/path2draw/examples/app-inspector/) ([source](../../../../demo/examples/app-inspector/main.ts)), [app-layers](https://kmk2t.github.io/path2draw/examples/app-layers/) ([source](../../../../demo/examples/app-layers/main.ts)), [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts)), [app-theme](https://kmk2t.github.io/path2draw/examples/app-theme/) ([source](../../../../demo/examples/app-theme/main.ts)), [app-toolbar](https://kmk2t.github.io/path2draw/examples/app-toolbar/) ([source](../../../../demo/examples/app-toolbar/main.ts)), [app-trace](https://kmk2t.github.io/path2draw/examples/app-trace/) ([source](../../../../demo/examples/app-trace/main.ts)), [app-zoom](https://kmk2t.github.io/path2draw/examples/app-zoom/) ([source](../../../../demo/examples/app-zoom/main.ts)), [groups](https://kmk2t.github.io/path2draw/examples/groups/) ([source](../../../../demo/examples/groups/main.ts)), [japanese-dark](https://kmk2t.github.io/path2draw/examples/japanese-dark/) ([source](../../../../demo/examples/japanese-dark/main.ts)), [react](../../../../demo/examples/react/DrawingApp.tsx), [sign-and-send](https://kmk2t.github.io/path2draw/examples/sign-and-send/) ([source](../../../../demo/examples/sign-and-send/main.ts))

Adds a whole drawing app to the container, in one call: a canvas, the tools, the colors and the
widths, Undo, Redo and New page, Download (SVG and PNG), the list of shapes with the details of the
selected one, the keys and the CSS. The options turn parts off and take the changes and the files.

The app fills its container, so give the container a height (without one it gets 320px). For
`100dvh`, also set `body { margin: 0 }`. It is an entry of the same package as [`draw`](path2draw.md#draw), so
there is nothing more to install, and a page that imports only `path2draw` carries none of it.
Changing `drawing.tool`, `drawing.color` or `drawing.lineWidth` of the returned app directly
leaves the controls out of sync; use [`DrawingApp.tool`](#drawingapptool) and [`DrawingApp.theme`](#drawingapptheme).

Layout. It follows the width of the container, not of the window (a container query), so the app
fits a column of your page too:

- On top are Undo and Redo, then the zoom, and at the other end New page, Insert image, Play (with `animate`), Save and the
 button of the list of shapes; at the bottom, in the middle, the tools with the button of the colors and the widths at the end of their row (they
 take a second row when large text makes them too wide to fit). The panel of the colors and the
 widths opens above its button. With `paintPopover: false`, the colors and the widths are a row
 over the tools. A part that you leave out leaves no gap, and a bar with nothing in it is not
 there.
- These bars are outside a paper, never over it. On an infinite canvas they float over the canvas,
 which takes the whole app; with `paintPopover: false` they are outside it too.
- The list of shapes starts closed. At 640px or wider it opens on the right: beside a paper, which
 is fitted into what is left, and over an infinite canvas. Narrower than that it opens as a sheet
 from the bottom. Where it opens over the selected shapes of an infinite canvas, the view
 scrolls until they are beside it, and back when it closes, unless the view was scrolled or
 zoomed in between.
- Where the list opens as a sheet, the settings of the selected shapes are a sheet of their own,
 with the tabs **Style** (colors, width, opacity, text, dashes and corners), **Effects**,
 **Motion** and **Filter** (with `animate`), and **Position** (position, size, points and path data); a tab that
 what is selected cannot use is not there. The drawing stays bright behind it, and moves up (or to
 the left of a sheet at the right) while the sheet would cover the selected shapes. Only the view
 on the screen moves: nothing is saved, and it is not a step of Undo. A press on the drawing closes
 either sheet.
- Narrower than 390px, the bars go to the edges of the app. Narrower than 350px, Insert image,
 Play and Save show their icons only; their names stay for screen readers and in their tooltips.
- Low and wide (480px high or less, and at least 1.3 times as wide as high, such as a phone held
 sideways), at any width: the tools (by their icons; their names stay for screen readers and in
 their tooltips) and the button of the colors and the widths in a column on the left, the canvas
 in the middle with the whole height, and what is on top otherwise in a column on the right. The
 list of shapes opens over the canvas from the right. The app marks this with `data-p2d-low` on its root.

The canvas fills the room it has, and the paper keeps the aspect ratio of the drawing in the
middle of it, on a desk of another color; see `zoom` for how the paper moves. An empty
drawing shows no hint; give `labels.drawHere` to show one on it.

Paper or infinite canvas. With `width` or `height`, or with a `backgroundImage`, the drawing is
a sheet of paper, as above. Without them, it is an infinite canvas: the canvas is the whole
app, with no edges and no scroll bars, and the bars float over it. A line goes on under them, and
the group of buttons at the pointer fades until the pointer is lifted. The view starts with
`(0, 0)` clear of the bars, and goes back there with "Back to 100%"; once the view was moved, a
new size of the app leaves it where it is. The canvas scrolls in every direction (the wheel, with Shift
sideways, two fingers, dragging with the middle button or with Space, and the keys), also left
of and above where it started. Faint dots every 24 CSS pixels (their spacing doubles or halves
with the zoom) show that the view moves; they are not in the exports. The zoom goes from 10% to
800%, and a zoom button after **+**, named "Show everything", zooms and scrolls so that
everything drawn is in view, clear of the bars. Downloads are the size of what is drawn, with a margin (see
[`Drawing.toSVG`](path2draw.md#drawingtosvg)). A drawing saved under `storageKey`, or given as `data`, opens in the
kind it was saved in. `fit` and `scrollBeyond` need a paper: on an infinite canvas they are a
`RangeError`. The app keeps clear of the notch of a phone on its sides and at the bottom
(`env(safe-area-inset-*)`); a page that reaches under the notch (`viewport-fit=cover`) keeps
clear of it at the top itself.

Accessibility:

- The tools, the colors and the widths are radio buttons in a `<fieldset>` with a `<legend>`:
 arrow keys move between them, and screen readers say "Pen, 1 of 5". The tools of a slot are one
 of the five: only the one the slot shows is there. Its ▾ button is named "Shapes", "Eraser" or
 "More ways to select" (`aria-haspopup="menu"`, `aria-expanded`); the menu is a
 popover with `role="menu"`, its items are `menuitemradio` with `aria-checked`, and the focus
 goes to the tool that is showing when it opens and back to the slot when a tool is picked (to
 ▾ on Escape). A press of a mouse or a finger on a slot opens its menu too; moving to a slot
 with the arrow keys does not.
- New page is a button before Insert image, disabled while there is nothing to erase. When it had the
 focus, the focus goes to the app after it, so that the keys of Undo work.
- The button of the colors and the widths is named "Color and width" (`aria-haspopup="dialog"`,
 `aria-expanded`); its panel is a popover with `role="dialog"` and the same name, and the focus
 goes to the color that is picked when it opens. While shapes are selected, this button and
 Color beside the shapes open Style in the details of the shapes instead (the tab Style of the
 sheet of settings in a narrow app), with the focus on the color that is picked; Escape gives
 the focus back to the button that opened it. Without the details (`layers: false` or
 `inspector: false`) both buttons open the panel. In the panel and in Style, a radio group
 ("Line or fill") switches between line color and fill color. The Save button (`aria-haspopup="menu"`) opens
 a popover with `role="menu"` of a `menuitem` for each output, and the zoom button (`aria-expanded`), named
 "Zoom 125%" with the zoom it shows, a popover with the zoom buttons. In the Save menu a letter
 moves to the next item that starts with it. Escape in a panel or a menu closes only that,
 gives the focus back to its button, and leaves a dialog around the app open.
- Every button that shows only an icon has an `aria-label`, and a `title` that names its key.
 Hide and Lock are `aria-pressed`; the rows of the selected shapes are `aria-current`; the button
 of the list of shapes has `aria-expanded` and `aria-controls`. The word on the button of the
 colors, of Insert image, of Play and of Save is part of its name, for voice control. Play has the
 name "Stop" while the drawing plays, and keeps the focus.
- Tab goes through the bar on top, then the tools and the colors, also when they are in columns.
- The focus shows as a ring (`:focus-visible`). A button is 44px on a touch screen and 32px
 otherwise; the ▾ is drawn on the corner of the button of its slot and is pressed with it. The colors meet WCAG AA, light and dark. The list of shapes is `role="list"`.
- The sheet of the list of shapes (in an app that is narrow, or low and wide) is a dialog while it is open:
 `role="dialog"` and `aria-modal`, named by the title of the list. The focus moves to its close
 button and goes round inside it with Tab, the rest of the app is `inert` (a browser before
 Chrome 102, Firefox 112 and Safari 15.5 ignores `inert`), and Escape or the close button gives
 the focus back to the button that opened it.
- The sheet of settings is a dialog in the same way, named by what is selected ("Shape 3",
 "Group"). Its tabs are a `tablist` with one `tabpanel`: the arrow keys, Home and End move between
 them and show their settings. The focus starts at the first field, or at the tab when the button
 under the list opened the sheet. The button of the list of shapes has `aria-expanded="true"` only
 while the list itself shows. The sheet closes when nothing is selected any more.
- The panel of Convert to shapes (see `trace`) is a dialog named by its title (`role="dialog"`,
 `aria-modal`). The focus goes to the method that is picked and round inside the panel with Tab,
 and the bars and the list of shapes are `inert`. The methods are a radio group ("Method"), which
 the arrow keys change. The colors that were found are a group ("Color") of color inputs named
 "Color 1", "Color 2" and so on. The sliders read their values (`aria-valuetext`: "5 colors",
 "50%"), and the number of shapes or images and what went
 wrong are read aloud (`role="status"`). Enter converts and Escape cancels, also after a press on
 the canvas; the focus then goes to the canvas, or back to the button.
- In forced colors (Windows high contrast), the bars and their buttons have borders, the tool that is
 picked is filled with `Highlight`,
 the color swatches keep their colors, the width samples are drawn, and the color or width that
 is picked has a ring.
- The canvas is an image (`role="img"`) named "Drawing". The list of shapes reads where a moved
 shape went (`aria-live`). The zoom is read aloud (`aria-live`) when it changes, also by
 a key or a pinch.
- The scroll bars have 32px-wide touch targets on a coarse pointer and stay 12px thick visually;
 they are hidden from assistive technology.
- In the details of the color, the slider is named "Color opacity" and reads its value
 (`aria-valuetext`), the numbers are named by their letter (R, G, B or H, S, L), the recent
 colors are a group named "Recent colors" of buttons named by their color, and a wrong HEX is
 `aria-invalid` with its message read. Every field of the details of the selected shape has a
 name; a color, a dash or path data that is wrong is `aria-invalid`, and its message is read
 (`aria-describedby`, `aria-live`).
- The tests run axe-core on the app, light and dark, and find no violation.

The drawing itself is pixels on a canvas: a screen reader cannot read what was drawn. The list
of shapes gives each shape a name and the keys to reach it.

| Parameter | |
| --- | --- |
| `container` | The element to add the app to. |
| `options` | The options of the app (see [`DrawingAppOptions`](#drawingappoptions)). All of them are optional. |

**Returns:** The [`DrawingApp`](#drawingapp), to switch its tool or theme and to take it away with `destroy()`

### `openDrawingAppDialog`

```ts
function openDrawingAppDialog(options?: DrawingAppDialogOptions): Promise<DrawingAppDialogResult | null>;
```

**Examples:** [open-in-dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](../../../../demo/examples/open-in-dialog/main.ts))

Opens the drawing app in a modal dialog over the page, in one call. Resolves with the drawing
after "Done", or with null after Cancel, Escape, the back gesture, a click outside, or `signal`.

Done resolves with a [`DrawingAppDialogResult`](#drawingappdialogresult). Cancel, Escape, the back gesture, and with
`size: "small"` a click outside resolve with `null`; Escape first ends a line being drawn,
clears a selection or closes the sheet of shapes. A line that starts inside the box and is let
go outside does not close it. While it is open, another call returns the same promise. A
`backgroundImage` that has not loaded rejects with a `TypeError`, and no dialog opens.

The focus starts on the tool in use, where the keys of the app work. While Done makes the files
or `confirmCancel` is asked, Cancel and Done are `aria-disabled` (they keep the focus and do
nothing), and the focus goes back where it was when the question is answered "no". The question
of the dialog itself is an `alertdialog` over the app, with the focus on **Keep drawing**. The page
behind does not scroll: the dialog and its backdrop have `overscroll-behavior: contain` (a
browser that ignores it on a box that does not scroll, such as Safari, may move the page a
little), and the app leaves the style of the page alone.

With `storageKey`, the drawing is saved while the dialog is open, as in the app, so a reload
keeps the unfinished drawing. When the dialog resolves with `null`, what was under the key when
it opened is put back (or the key is removed); if it cannot be written, the last saved drawing
stays. If another tab saved under the key in the meantime, its last drawing is put back instead,
with any unfinished shapes that tab had already taken in.

| Parameter | |
| --- | --- |
| `options` | The options of the app and of the dialog (see [`DrawingAppDialogOptions`](#drawingappdialogoptions)). All of them are optional. |

**Returns:** A promise of a [`DrawingAppDialogResult`](#drawingappdialogresult) after "Done", or of `null` after Cancel,
Escape, the back gesture, a click outside, or `signal`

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

**Examples:** [app-own-tool](https://kmk2t.github.io/path2draw/examples/app-own-tool/) ([source](../../../../demo/examples/app-own-tool/main.ts))

A tool of the toolbar, as [`DrawingAppOptions.tools`](#drawingappoptions) takes it.

- With the `id` of a built-in tool ([`ToolName`](#toolname): `"pen"`, `"eraser"`, …), every other field
 is optional and overrides that tool's defaults:
 `{ id: "eraser", make: () => eraserTool({ radius: 30 }) }`.
- With an `id` of its own, it adds a custom button on the toolbar and requires `paints`,
 `selects`, `icon`, `label` and `make` (missing fields are a compile-time error and throw a
 `TypeError` at runtime).

`icon` may be an SVG string (inserted as HTML, so it must not come from untrusted users) or a
factory `() => SVGElement` (recommended under Strict Trusted Types CSP). The built-in icons are
created with `document.createElementNS`, so the default app works under Strict Trusted Types
(`require-trusted-types-for 'script'`).

`make` gets `reach(event)`: 16 for a finger, 8 for a mouse or a pen. The app calls it when the
tool is picked. The color and the width the user picks are [`Drawing.color`](path2draw.md#drawingcolor) and
[`Drawing.lineWidth`](path2draw.md#drawinglinewidth), and [`penTool`](path2draw.md#pentool), [`lineTool`](path2draw.md#linetool), [`polylineTool`](path2draw.md#polylinetool) and
[`shapeTool`](path2draw.md#shapetool) draw with them unless you give them a `strokeStyle` or a `lineWidth`;
[`textTool`](path2draw.md#texttool) writes in [`Drawing.color`](path2draw.md#drawingcolor) unless you give it a `fillStyle`.

`make` is for customizing the options of the eight built-in tool functions ([`penTool`](path2draw.md#pentool),
[`lineTool`](path2draw.md#linetool), [`polylineTool`](path2draw.md#polylinetool), [`shapeTool`](path2draw.md#shapetool), [`textTool`](path2draw.md#texttool), [`eraserTool`](path2draw.md#erasertool),
[`moveTool`](path2draw.md#movetool) and [`editTool`](path2draw.md#edittool)), because [`Tool`](path2draw.md#tool) is opaque. If you need pointer behavior of your own,
such as pressure-sensitive variable-width ink, use [`draw`](path2draw.md#draw) instead of the app.

A name that is not a tool, two tools with the same id, an empty list, or a new tool without
`paints`, `selects`, `icon`, `label` or `make` throws a `TypeError` that names the tools there
are.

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

The drawing of path2draw on the canvas ([`Drawing`](path2draw.md#drawing)): `shapes`, `update()`, `toJSON()`,
`toSVG()`, `toBlob()`, `undo()`, `onChange()`…

The canvas is the whole room of the app and the drawing is the paper on it, so its
fit ([`CanvasView.fit`](path2draw.md#canvasview)) is always `{ width }` (the app sets it from its own `fit`), and
[`Drawing.pointOf`](path2draw.md#drawingpointof) gives a point outside the drawing for a place beside the paper.

To send the drawing once instead of after every change (a form, a "Done" button), read it when
you need it: `app.drawing.toJSON()`, `app.drawing.toSVG()` or `await app.drawing.toBlob()`, and
set [`DrawingApp.disabled`](#drawingappdisabled) to `true` while it is on its way.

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

Where `tools` has `"select"` and not the name that is set, `"move"` sets `"select"`, and `"edit"`
sets `"select"` and shows the points of the shape that is selected alone at that moment (select
it first). Setting `"select"` or `"move"` while points show goes back to the whole shape. It
reads `"select"` in each case.

**Throws:** `TypeError` when set to an id that is not in the app's `tools`

### `DrawingAppDialogOptions`

```ts
interface DrawingAppDialogOptions extends DrawingAppOptions { … }
```

The options of [`openDrawingAppDialog`](#opendrawingappdialog): those of [`mountDrawingApp`](#mountdrawingapp), with the same
defaults, and five of the dialog. "Done" gives the files, so `export: false` is a way to leave
the Download button out.

There is no container to size: the dialog is the room. [`DrawingAppDialogOptions.title`](#drawingappdialogoptions) is
the heading, and names the dialog for screen readers.

| Member | Type | |
| --- | --- | --- |
| `anchor?` | `Element` | With `size: "small"`, the element to open next to (the button that opened it, for example). |
| `confirmCancel?` | `(() => boolean \| Promise<boolean>) \| false` | Asked before Cancel, Escape, the back gesture or a click outside closes a drawing that changed since it opened. Return false (or a promise of false) to keep drawing. Without it the dialog asks by itself ("Discard this drawing?", with **Keep drawing** and **Discard**; Escape and a click beside the question keep drawing). `false` closes without asking. |
| `signal?` | `AbortSignal` | Aborting it closes the dialog as Cancel does, without `confirmCancel` (on a route change, for example). |
| `size?` | `"full" \| "small"` | `"full"` (the default) fills the screen. `"small"` is a box of up to 400 × 480 px, like a popover: next to `anchor`, or in the middle; a sheet from the bottom on screens narrower than 640px. |
| `title?` | `string` | The heading of the dialog, a level-1 heading that names it. The default is the `drawing` label ("Drawing"). |

### `DrawingAppDialogResult`

```ts
interface DrawingAppDialogResult { … }
```

What [`openDrawingAppDialog`](#opendrawingappdialog) resolves with after "Done".

| Member | Type | |
| --- | --- | --- |
| `data` | `DrawingData` | `drawing.toJSON()`. Pass it as `data` to continue next time. |
| `empty` | `boolean` | True when there is no shape (a blank signature, for example). |
| `png` | `Blob` | The PNG, as the Download PNG option makes it: twice the pixels of the drawing (fewer for a very large drawing: see [`Drawing.toBlob`](path2draw.md#drawingtoblob)), or, with a `backgroundImage`, `background`, white, the picture and the lines as the canvas stacks them, one pixel per drawing unit. |
| `svg` | `string` | The SVG text, as the Download SVG option makes it: the coordinates rounded to 2 digits, and one that moves with `animate` and a shape or a group that has a motion. |

### `DrawingAppOptions`

```ts
interface DrawingAppOptions { … }
```

The options of [`mountDrawingApp`](#mountdrawingapp). Every part is on by default, and every option is optional.

Selection. The select tool and the list of shapes select one shape or several (see
[`ToolName`](#toolname)). What the toolbar (color, fill, width) and the keys do to the selected shape,
they do to every selected shape, as one step of Undo. While something is selected with `select`,
`move` or `edit`, a bar beside it (above it, or where there is room)
has buttons for it. They are the same for one shape and for several: one that does not work for
as many as are selected is there, but disabled. Color, which is there unless only images are selected, opens the panel of the
colors and the widths next to the bar, at the fill of a shape that has one and at the line of
one that has none; the panel ends with a button that goes on to the details of the shape (with
`paintPopover: false` or `colors: false` there is no Color in the bar). With `select` and one
shape selected, Points shows the points of the shape, as a second press on it does, and stays
pressed until another press or Escape goes back to the whole shape; for a text, Edit text opens
the field where its words are typed. Neither is there for an image,
and both are disabled for a group or several shapes. For a group with a `"morph"`, and for one of
its two shapes, there are two buttons in place of Points: Edit before shows the points of the form
the motion starts from, and Edit after those of the form it turns into. The group and its motion
stay as they are, and a second press on the button selects the group again.
Effects, for any selection, opens the list of shapes and the details under it, unfolds their part
**Effects** and puts the focus on its first control; closing them brings the focus back to the
button. It is not there with `layers: false` or `inspector: false`. With `animate`, Motion, for
one selected shape, text, image or group, or two shapes that can be a morph, does the same with the part **Motion**. In an app that is
narrow, or low and wide, they open a sheet with only those settings, and tabs for the others (see
the layout below); the bar is out of sight while that sheet is open.
Select more, which `edit` does not have, stays pressed: while it is on, a
press adds a shape to the selection or takes it out, as with Shift, a press on a blank place
keeps the selection, and a drag from there adds the shapes it touches. It goes off when nothing
is selected, with another tool, and when the points of a shape show. Align, with two or more
shapes or groups selected, opens a small panel with the eight ways of [`alignShapes`](path2draw.md#alignshapes); the two
for equal gaps need three. The panel stays open, so that one can follow another, until Escape or
a press outside it. Group, with two or more
shapes or groups selected, puts them in one group ([`Drawing.group`](path2draw.md#drawinggroup)); with one group
selected, the same button is Ungroup ([`Drawing.ungroup`](path2draw.md#drawingungroup)). A group with only one shape that
can be selected counts as that shape. The hidden and locked shapes of a selected group are moved,
resized, copied and removed with it. The details show the group under the name Group. Duplicate
adds a copy of the selected shapes 16px to the right and down, on the other side where the paper
ends, and selects the copies. Delete removes the selected shapes.

Keys. By default they are heard while the focus is in the app, so the keys of the rest of the
page stay as they are; the app takes the focus when you start drawing. `shortcuts: "window"` hears
them on the whole page. `Ctrl` below is `Cmd` on a Mac.

- Ctrl + Z: Undo. Ctrl + Shift + Z, Ctrl + Y: Redo.
- Delete, Backspace: remove the selected shapes, as one step of Undo.
- Ctrl + D: duplicate the selected shapes, as the button does. With nothing selected the browser
 keeps the key.
- Ctrl + G: group the selected shapes. Ctrl + Shift + G: ungroup them. With nothing selected the
 browser keeps both keys.
- Ctrl + A: select every shape that can be selected, with the select tool (with `move` in an app
 that has it, and nothing in an app without either).
- Escape: stop the motions that play; with none, end the line being drawn; with none, go back
 from the points of a shape to the whole shape; from a part of a group, select the next group around it; then clear the selection, close
 the sheet of shapes or, in a dialog, cancel.
- Enter (on the canvas or the page): end the line being drawn; with the select tool, show the
 points of the one selected shape, or open the text field of a text.
- P, L, T, R, Shift + R, O: Pen, Line, Text, Rectangle, Rounded rectangle, Circle. E, Shift + E,
 V, A: Erase whole lines, Erase where you rub, Select, and Select with the points of the one
 selected shape (as Enter does). In an app with `move` and `edit`, V and A are their keys. The
 keys of the tools change the face of a slot as well.
- While the canvas is pressed with the select tool, Escape, Enter and A do nothing.
- `+` or `=`, `-`, `0`: zoom in, zoom out (1.25 times each), back to 100% with the paper where
 it started.
- `]`, `[`: the selected shapes 1.1 times bigger, smaller (together, around the center of the
 selection). Each press is one step of Undo.
- Arrow keys (Shift: 10 times as far): the selected shapes move 1 unit (on an infinite canvas,
 about 1 pixel of the view, in a power of two of units), as one step of Undo;
 with nothing selected, the view scrolls 50px while it is zoomed in or the paper is bigger
 than the room (otherwise the page scrolls). They stop at the edges of the paper. An infinite
 canvas has no edges: the view scrolls any distance.
- PageUp, PageDown, Home, End: scroll vertically while the app shows part of a long or big
 drawing (see `fit` and `scrollBeyond`), as far as the top and the bottom of the paper. On an
 infinite canvas, PageUp and PageDown scroll 90% of the view up and down without end, and Home
 goes back to where the drawing starts (End does nothing).

The keys do nothing while a text field, a select or an editable element has the focus, and
while [`DrawingApp.disabled`](#drawingappdisabled) is true. The arrow keys and Enter work while the focus is on
the canvas, the app or the page, not on a button or in the list of shapes (Enter on a button
still presses it). Escape ends a line that is being drawn wherever the focus is. Without a tool
that selects, Delete and Escape do nothing for a selection; without `undo`, Ctrl + Z does nothing;
`zoom: false` leaves out `+`, `-` and `0`. In the list of shapes, ↑ and ↓ move the focus,
Alt + ↑ and Alt + ↓ move the shape, Enter and Space select it (with Shift, the rows from the
last pressed one to it; with Ctrl, it is added to the selection or taken out), Delete removes
it, H hides it and L locks it. In the path data of the selected shape, Ctrl + Enter applies it
and Escape puts it back.

Theming and CSS contract. The app's styles live in the cascade layer `@layer path2draw-ui`, so
any unlayered page CSS, or custom properties set on the container, override them cleanly. These
30 custom properties are the supported styling contract. Set none, and the app is as it comes;
set the first group for a look, and the others only for what the first group does not reach.

The colors (defaults light / dark):

- `--p2d-bg`: the app backdrop (`#f1f3f5` / `#15171a`).
- `--p2d-surface`: panels, popovers and buttons (`#ffffff` / `#22262b`).
- `--p2d-fg`: primary text and icons (`#1f2328` / `#e6e8eb`).
- `--p2d-muted`: secondary text and hints (`#59636e` / `#a3acb5`).
- `--p2d-border`: borders and dividers (`#7d8590` / `#6e7781`).
- `--p2d-accent`: the active tool, focus rings and accents (`#1971c2` / `#4dabf7`).
- `--p2d-accent-fg`: the foreground on `--p2d-accent` (`#ffffff` / `#0b1d2e`).
- `--p2d-danger`: an error in a field (`#cf222e` / `#ff8182`).

The sizes:

- `--p2d-radius`: the corner radius (`10px`). The smaller and larger corners follow it (0.4,
 0.6 and 1.4 times), so `0px` makes every corner square.
- `--p2d-space`: the unit of all spacing (`4px`). The padding of the parts and the room between
 them are 0.5, 1, 2, 3, 4 or 6 times it.
- `--p2d-gap`: the spacing between controls alone (the value of `--p2d-space`).
- `--p2d-target`: the minimum size of an interactive control (`32px`, `44px` on a coarse
 pointer).
- `--p2d-text`: the size of the text of a control (`0.8125rem`, which is 13px). Captions and
 headings follow it, and no text is smaller than it or than 11px, whichever is smaller.
- `--p2d-weight`: the weight of the words that are bold (`600`).
- `--p2d-icon`: the size of an icon (`22px`).
- `--p2d-shadow`: how strong the shadows of the floating parts are, as a number (`1`; `0` for
 none, `2` for twice as dark).
- `--p2d-font`: the UI font family (`system-ui, sans-serif`).

The motion. The app does not move for those who asked their device for less motion
(`prefers-reduced-motion`), whatever these say:

- `--p2d-motion`: how long all the motion of the app takes, as a number (`1`; `0` for none, `2`
 for twice as slow). It multiplies the two times below.
- `--p2d-duration-fast`: the time a control takes to go to its new colors under the pointer, when
 it is pressed and when it is chosen (`100ms`).
- `--p2d-duration-medium`: the time a menu or a panel takes to come in, and the mark of the
 chosen tool to slide to the new tool (`160ms`).
- `--p2d-ease`: how the motion eases, as a CSS easing function (`ease-out`; `linear`, or a
 `cubic-bezier()` of your own).

The states and the quiet surfaces. Each one comes from the colors above when it is not set, so
a look that sets `--p2d-accent` and `--p2d-fg` needs none of them; set one for a color of your
own design system:

- `--p2d-hover`: the background of a control under the pointer (`--p2d-fg` at 8% over
 `--p2d-surface`).
- `--p2d-pressed`: the background of a control while it is pressed (`--p2d-fg` at 16% over
 `--p2d-surface`).
- `--p2d-tint`: the background of what is chosen: the tool, the layer, the line of a menu
 (`--p2d-accent` at 18% over `--p2d-surface`).
- `--p2d-focus`: the color of the ring around the control that has the focus (the value of
 `--p2d-accent`).
- `--p2d-disabled`: the opacity of a control that cannot be pressed, as a number (`0.45`).
- `--p2d-divider`: the thin lines between the parts and around the floating ones (`--p2d-fg`
 at 14%).
- `--p2d-desk`: the room around the paper (`--p2d-fg` at 7% over `--p2d-bg`).
- `--p2d-scrim`: what dims the drawing behind the list of shapes on a narrow screen
 (`rgb(0 0 0 / 40%)`).
- `--p2d-row-actions`: with a mouse, a layer shows its buttons (hide, lock, delete) only under
 the pointer, with the focus and when it is chosen. This is their opacity at other times, as a
 number (`0`; `1` keeps them in sight on every row).

Set a few of them together for another look: `--p2d-target: 28px; --p2d-space: 3px;
--p2d-text: 0.75rem; --p2d-icon: 18px; --p2d-radius: 6px` is a compact app,
`--p2d-radius: 0px; --p2d-shadow: 0` a flat one, and `--p2d-duration-medium: 240ms; --p2d-ease:
cubic-bezier(0.2, 0, 0, 1)` a calmer one. Keep `--p2d-target` at 44px or more where fingers
press, and check the contrast of the text when you set a state color yourself: the app does not.

Internal class names (`.p2d-*`) and internal variables (`--_p2d-*`) are implementation details
and may change in any release. The app puts its CSS into the document (or the shadow root) of
the container once, as a constructed style sheet, or as a `<style>` element in a browser without
them (Safari before 16.4). A Content Security Policy of `style-src 'self'` does not stop the
constructed style sheet; only the `<style>` element of an older Safari needs
`style-src 'unsafe-inline'`.

| Member | Type | |
| --- | --- | --- |
| `animate?` | `typeof animate` | Motions: pass [`animate`](path2draw-animate.md#animate) of `path2draw/animate`, and the app gets a **Play** button and the part **Motion** in the details of the selected shape or group. Without it, the app shows and loads nothing of them. ```ts import { animate } from "path2draw/animate"; import { mountDrawingApp } from "path2draw/ui";<br><br>mountDrawingApp(element, { animate }); ```<br><br>What has a motion or a filter moves on the canvas from the start, while the drawing is edited. The selected shapes, and the groups they are in, stand still where they are in the drawing, and move on when they are no longer selected. A press selects a shape where it is seen. The motions that play once play again and again, all together, one second after the last has ended. While the tool that erases a part of a shape is on, nothing moves.<br><br>**Stop** (between Insert image and Save) stops all of it, and is **Play** then, which starts it again. It is disabled while nothing has a motion or a filter. For a person who asked for less motion (`prefers-reduced-motion`) nothing moves until Play is pressed. `animate(app.drawing).stop()` stops it from code, and nothing moves while [`DrawingApp.disabled`](#drawingappdisabled) is true.<br><br>When your code calls `animate(app.drawing).play()`, the whole drawing plays as often as each **Repeat** says. Meanwhile the tools, the details and the other buttons are disabled, as with `disabled` (which stays `false`); the wheel and two fingers still zoom and scroll. Stop ends it, and so does Escape, after which the drawing moves as before.<br><br>**Motion** is a closed part under **Effects**, which Motion beside the selected shape opens. It can be set while one shape or one whole group is selected. **Kind** is None, Move, Rotate, Scale, Fade, Blink or Draw, and the fields under it are those of the kind: **X** and **Y** in drawing units, **Turns**, **Scale**, or **In** and **Out**, and **Order** for a group that is drawn. **Duration** and **Delay** are in seconds, and **Repeat** is Once, Loop or Back & forth. Another kind starts with amounts of its own and keeps the duration, the delay and the repeat. Each change is one step of Undo, and writes the [`ShapeData.motion`](path2draw.md#shapedata) of the shape, or the motion of the group ([`ShapeData.groupMotions`](path2draw.md#shapedata)); the motions of the shapes in it stay. While a shape is the only one left in a group that moves, they show the motion of the group, until it is taken away. **Preview** plays the motion of the selected shape or group once, there and back when it goes back and forth; Escape or a press ends it, and nothing is disabled meanwhile. On a narrow app the sheet of the settings is out of sight while it plays. **Remove** takes the motion away. With `inspector: false` or `layers: false` there is no Motion part, and the motions that your code gives are shown.<br><br>With `animate`, **Save as SVG** and `svg` of [`DrawingAppDialogResult`](#drawingappdialogresult) are the SVG that moves ([`toAnimatedSVG`](path2draw-animate.md#toanimatedsvg)) when a shape or a group has a motion, unless the person chooses the SVG without it. The PNG is the drawing at rest. |
| `background?` | `string` | The color behind the shapes, also in the exported files. The default is `"#fff"`, or none with `backgroundImage`. |
| `backgroundImage?` | `CanvasImageSource` | A picture to draw on, such as a screenshot: an `<img>` after `await img.decode()`, an `ImageBitmap` or a canvas. It must have loaded; one that has not throws a TypeError.<br><br>It is drawn on white at `(0, 0)`, as large as the drawing, and zooms and scrolls with the lines. Without `width` and `height`, the drawing is the size of the picture: one drawing unit is one pixel of it. With only one of them, the other keeps the picture's aspect ratio. `width` and `height` stretch the picture to another size. A drawing from `data` or `storageKey` keeps its own size, and the picture is stretched to it.<br><br>The picture is not part of the drawing: `toJSON`, `toSVG`, `toBlob` and the SVG export give the lines only, on no background unless `background` is given. The PNG export stacks them as the canvas does, one pixel per drawing unit: `background`, white, the picture and the lines (so `background` is hidden under the white). The hint on an empty drawing is not shown. Keep the address of the picture next to the saved data yourself. |
| `clear?` | `boolean` | False leaves out New page, the button before Insert image that removes every shape. The default is true. It is one step of Undo; see `confirmClear`.<br><br>The paper keeps its size and background, and the tool and the color stay as they are. |
| `color?` | `string` | The first color. The default is the first color. |
| `colors?` | `readonly (string \| { readonly value: string; readonly label: string; })[] \| false` | The colors to pick from: a CSS color such as `"#e03131"`, or a color with the name that screen readers read and tooltips show (`{ value, label }`). The default is black, red, orange, green and blue. False leaves them out: lines are drawn in `color`. |
| `confirmClear?` | `() => boolean \| Promise<boolean>` | Asked before New page removes every shape. Return false (or a promise of false) to keep the drawing. Without it, New page removes every shape at once, and a notice under the canvas offers Undo for 6 seconds.<br><br>The notice says "Started a new page" with an Undo button. The 6 seconds are counted again from when the focus or the pointer leaves it. One Undo, or Ctrl + Z, brings everything back; the notice goes away at once when the drawing changes, and gives the focus it had to the app, or to the Undo button after its own Undo. Pass `confirmClear` only if you want a question first. |
| `customColor?` | `boolean` | False leaves out the swatch with a rainbow ring after the colors, which opens the color picker of the browser so that any color can be picked, and the folded details of a color (its opacity, HEX, RGB and HSL, and the recent colors) in the panel and in the details of the selected shape. The default is true; with `colors: false` there is no swatch.<br><br>While the picker is open, the next line follows the color under the pointer; a selected shape is recolored once, when the picker gives its color (one step of Undo). The swatch shows the color picked last, and is marked while that color is in use. Use `false` for an app that must keep to its own colors.<br><br>The folded **Color details** part (a `<details>`, so it needs no second popover and works in a Shadow DOM or a browser without the Popover API) has the same four parts for the line and fill colors of the panel and of the selected shape:<br><br>- An opacity slider (0 to 100%, in steps of 1). A color that is not opaque is written as  `rgba(r, g, b, a)` (and one that is opaque as `#rrggbb`), so the canvas, the SVG and the PNG  show the same color. The swatches show it over a checkerboard. Pick a new color with the  color picker and the opacity stays. - A choice of HEX, RGB and HSL: HEX is a text field (`#rrggbb`, `#rrggbbaa` or any CSS color;  a wrong one says "Not a color" and changes nothing), RGB is three numbers 0 to 255 and HSL  is a hue 0 to 360 and a saturation and a lightness 0 to 100. - The recent colors: the last six colors picked that are not in `colors`, the newest first,  one press puts one on the line. They are kept as long as the app, and are the same in the  panel and in the details of the shape.<br><br>While nothing is selected, the next line follows the slider and the numbers as they move; a selected shape gets the color once, when the slider is let go or a number is committed (one step of Undo). |
| `customLineWidth?` | `boolean` | False leaves out the slider under the widths, which picks any width from 1 to 40 (or up to twice the widest of `lineWidths`, if that is more). The default is true; with `lineWidths: false` there is none.<br><br>The slider goes in steps of 1, with a line of that width and its number beside it. While it moves, the next line follows it; a selected shape gets the width once, when the slider is let go (one step of Undo). A width that is not one of `lineWidths` marks none of them. |
| `data?` | `DrawingData` | The drawing to start from, what `drawing.toJSON()` returned. It wins over the saved drawing of `storageKey`. |
| `export?` | `boolean \| readonly ("svg" \| "png" \| "copy" \| "share")[]` | The Save menu: true (the default) has **Copy image**, **Share…**, **Save as PNG image** and **Save as SVG**, false leaves it out, or pass what it has in its order, such as `["png", "svg"]`. One of them alone becomes a button of its own.<br><br>**Save as SVG** opens a panel with a preview, which asks how the file is to be: **Motion** (None, As set, or Repeat, which starts the whole drawing again; only with [`DrawingAppOptions.animate`](#drawingappoptions) and something that moves), **Colors** (Light, Dark, or Auto for both) and **Background** (Shown or None; only when the drawing has one). They are `loop`, `theme` and `background` of [`ToSVGOptions`](path2draw-animate.md#tosvgoptions) and [`ToAnimatedSVGOptions`](path2draw-animate.md#toanimatedsvgoptions). As the panel comes, the file is the drawing as it is. The choices stay until the app is taken away.<br><br>`"copy"` puts the drawing on the clipboard, and `"share"` opens the share sheet of the device, both as the PNG that `"png"` saves. Where the browser cannot do it, it is left out: copying needs a page on `https:` (or `localhost`), and sharing a browser that shares files, as those of phones do. When nothing is left, there is no Save button. |
| `fileName?` | `string` | The name of the exported file, without the extension. The default is `"drawing"`. |
| `fill?` | `string \| null` | The first fill color, or `null` for no fill. The default is `null`. |
| `fit?` | `"contain" \| "width" \| "auto"` | How the drawing fits the room of the canvas at 100%.<br><br>- `"contain"` (the default): the whole drawing, as large as the room lets it be, in the  middle of the room. - `"width"`: the width of the drawing, one CSS pixel per drawing unit or narrower. A taller  drawing starts at its top and scrolls up and down: the wheel, two fingers, the scroll bar  at the right of the room, PageUp, PageDown, Home and End. For a long page, such as a  full-page screenshot. - `"auto"`: `"width"` when the whole drawing would be narrower than 45% of the room, and  `"contain"` otherwise. It chooses again when the room changes size (a window resized or a  phone turned), and keeps the drawing and Undo.<br><br>A zoom of 100% is the drawing as it fits. Until the view is zoomed or moved, the paper is put back where it starts when the room changes size. The scroll bar and the page keys work with `zoom: false` too. `app.drawing.view.fit` is `{ width }` for every fit: the number of drawing units the room shows across at 100%.<br><br>It needs a paper: on an infinite canvas (an app without `width`, `height` and `backgroundImage`, or one that opens a drawing saved as an infinite canvas), giving it is a `RangeError`. |
| `height?` | `number` | The height of a new drawing, in drawing units: a sheet of paper, as `width`. Without `width` and `height`, the app is an infinite canvas. |
| `insertImage?` | `boolean` | Putting a picture in the drawing: true (the default) shows an Insert image button (before Save; its file picker offers the photos, or the camera, on a phone), and also takes a picture that is pasted (Ctrl/⌘ + V while the focus is in the app) or dropped on the app. false leaves out the button, the paste and the drop.<br><br>The picture is made into a shape by [`imageShape`](path2draw.md#imageshape) (at most 2048 px on its longer side, as large as fits in the middle of the sheet, or of the part in view on an infinite canvas), added as one step of Undo and selected. If the tool in use does not select, the app switches to the first tool that does (Select), so that the picture can be moved and resized at once. A picked or dropped file that is not a picture, or that the browser cannot decode, adds nothing and shows a notice (a paste with no picture in it is left to the page). The picture stays in the drawing as a `data:` URL, so `storageKey`, `onChange` and [`DrawingApp.drawing`](#drawingappdrawing) `toJSON()` carry it; a drawing with pictures is a larger one. One photo can take about 1 MB, so a few of them can be more than `storageKey` can keep (see there). |
| `inspector?` | `boolean` | False leaves out the details of the selected shape under the list of shapes: its line and fill colors, its width, its opacity, its dash, line ends, corners and fill rule, its effects, its position and size, and its path data. The default is true; without `layers` there are none.<br><br>Nothing selected: the details are not shown. Each change is one step of Undo.<br><br>Several shapes selected: a title says how many, and the details have the same parts as for one. A number the shapes do not share shows as **Mixed**, and no color or width is marked while they do not share it. A change is written to every selected shape it applies to, as one step of Undo. What works for one shape alone (Position & size, Shape data (SVG path)) is empty and disabled, and so are the kinds of Motion and Filter (with `animate`) unless one shape or one whole group is selected.<br><br>- **Style** starts with the colors, then the width, the opacity and the dashes. The colors are a  **Line / Fill** switch over round swatches: **None**, the `colors` of the app, and a picker for  any color (see `customColor` for the opacity and the values folded under it). One press writes  the color. It starts at the fill for a shape that has one, and at the line for a shape without. - **None** takes the line or the fill away, so a shape can be only a fill or only a line. The  last one of the two cannot be taken away: None is disabled ("Line and fill cannot both be  None"). A shape added with `drawing.update([{ id, d, style: {} }])` has neither, and either  can be given. While there is no line, the width is disabled. - A text ([`ShapeText`](path2draw.md#shapetext)) has its color (the fill) and its opacity, then its **Size** (a  number over 0) and its **Font** (Sans-serif, Serif, Monospace), and X and Y of  **Position & size**; the parts of a line (the line color, the width, Dashes and corners,  Shape data) are not there, and None cannot take the fill of a text away. Selected with other  shapes, the line color and the width are those of the shapes that have a line. The size is the one the text shows at: its `size` times the  scale of its `transform`. A new size or font writes the text with its box measured again, in  one [`Drawing.update`](path2draw.md#drawingupdate). - The line width is one of `lineWidths`, one press each, or any number over 0. The opacity (`globalAlpha`) is a slider from 0% to 100%;  the shape gets it once, when the slider is let go. 100% is written as no `globalAlpha`. - **Dashes and corners** is a closed part with the rest of [`PathStyle`](path2draw.md#pathstyle). **Line style** is  a choice of Solid, Dashed (`8, 4`), Dotted (`2, 4`), Dash-dot (`10, 4, 2, 4`) and Your own,  with the numbers beside it; type them with commas or spaces (`6 3`) and press Enter. Numbers  that are not 0 or more say "Enter numbers of 0 or more" and the shape stays as it was; Escape  puts back the shape's own. **Dash shift** is disabled while the line is solid. **Line cap**  (Flat, Round, Square) and **Corners** (Sharp, Round, Bevel) are radio buttons with a small  picture each, so they do not rely on color. **Sharpness limit** is a number over 0 (10 when  not set), and is disabled unless the corners are Sharp. **Overlaps** (Filled, Cut out) is  disabled while there is no fill. A choice of the default is written as no value. - **Effects** is a closed part, which Effects beside the selected shapes opens. **Shadow** has a box that turns it **On** (`#00000066`, with a  blur of 8 and 4 to the right and down, or as it was before it was turned off), its color,  its **Blur** and its offset, **X** and **Y**; they are disabled while there is no shadow.  **Blur** makes the shape itself soft. An image that is selected alone also has **Grayscale**  and **Sepia** (0% to 100%), and **Brightness** and **Contrast** (100% is the picture as it  is). A slider writes its value once, when it is let go, and a number with Enter. **Reset  effects** takes all of them away from every selected shape, in one step of Undo. A value of  the default is written as no value. - **Position & size** is a closed part with the box of the shape ([`ShapeSelection.bounds`](path2draw.md#shapeselection), in  drawing units, two decimals). **X** and **Y** move the shape with its `transform`. **W** and  **H** resize it from its top left corner, and the lock button beside them (**Lock aspect  ratio**, on at first) keeps the two in proportion; both are at least 1 (anything smaller,  or not a number, goes back to what it was), and a vertical line has no W and a horizontal  line no H. The shape is written again with [`Drawing.update`](path2draw.md#drawingupdate), so the scale goes into its  geometry and the line stays as wide as it was drawn. A rectangle, a rounded rectangle and an  ellipse are written again in the form [`editTool`](path2draw.md#edittool) has handles for, so they keep them;  any other path is scaled point by point (an arc becomes the scaled ellipse). **Angle** is  how far the `transform` turns the shape, in degrees clockwise, over -180 and up to 180; a  number turns it about the center of its frame to that angle. A shape written again without a  `transform` (see below) has the angle 0. **Corner  radius** shows for a rectangle and a rounded rectangle written as [`shapeTool`](path2draw.md#shapetool) writes  them: 0 is a rectangle, more is a rounded rectangle, up to half of the shorter side.  **W**, **H** and **Corner radius** of a shape whose `transform` turns it are those along its  own sides, and a change keeps the turn in the `transform`. **W** and **H** of an image change  its `transform` alone, and it has no corner radius. - The path data and the points are those of the shape as it is drawn: its `d` with its  `transform` applied. A change to any of them writes the shape again with that path data and  no `transform`, in one [`Drawing.update`](path2draw.md#drawingupdate), with the line width and the dash scaled so  that the line looks as it did. - **Shape data (SVG path)** has two buttons and a closed **Points** list above the path data.  **Close the line** / **Open the line** adds or takes away the closing `Z` of one line of `M L  Q C` (two sides or more, or one curve); it is not there for a rectangle, a rounded rectangle,  an ellipse, a path with an arc or with more than one line. **Edit points** shows the points  of the shape on the canvas with the select tool, and pressed again goes back to the whole  shape. With `edit` in `tools` it switches to that tool. It is not there without either, or  when the `make` of `select` is replaced. **Points** has a row for each command (`M L Q C A`,  not `Z`) with a number field for each coordinate: **X** and **Y** of its end point, **C1  X/Y** and **C2 X/Y** of a `C`, **Q X/Y** of a `Q`, and **RX** and **RY** (more than 0) of an  `A`. Enter or leaving the field writes it as one step of Undo; a value that is not a number  goes back. Only that command changes, and with an end point also the control points that hang  on it move by the same amount, as [`editTool`](path2draw.md#edittool) does. At most 30 rows are made at first; a  longer path has a **Show all N points** button. - The path data is checked 150 ms after you stop typing, and the message says at which  character it is wrong. Apply (or Ctrl + Enter, or leaving the field) writes it with  [`Drawing.update`](path2draw.md#drawingupdate); Revert (or Escape) puts back the shape's own. Path data that is wrong  is never written. |
| `labels?` | `Partial<Labels>` | The words to change, over those of `lang`: `{ pen: "Brush", drawHere: "Sign here" }`. Type custom translations as `Partial<Labels>`, so that new labels fall back to `lang`. |
| `lang?` | `"en" \| "ja"` | The language of the words: `"en"` (the default) or `"ja"`. |
| `layers?` | `boolean` | False leaves out the list of shapes and its button. The default is true.<br><br>The list shows each shape with a name, and lets you select, reorder, hide, lock and remove it. A press on a row selects that shape; with Shift held down it selects the rows from the last pressed one to it, and with Ctrl (Cmd on a Mac) it adds the row to the selection or takes it out. After a selection made on the canvas, Shift selects the rows from the shape selected last. Every selected row is marked. The buttons and the keys of a row (hide, lock, remove, reorder) work on the shape of that row alone. A group is one row, closed at first. Its button, or → in the list, shows the rows of its shapes one step in, and its button or ← hides them; selecting one of them alone on the canvas opens the group too. A press on the row of a group selects the whole group, and its buttons and keys work on all its shapes, as one step of Undo. A row moves only among the rows of the same group. Removing a row in a group follows [`Drawing.remove`](path2draw.md#drawingremove): when it was the last shape of the group that could be selected, the hidden and locked ones go with it. It starts closed, and the Layers button opens and closes it: beside the canvas, or as a sheet over it in an app that is narrow, or low and wide. Under the list in that sheet, while something is selected, a button opens the sheet of its settings. |
| `lineWidth?` | `number` | The first line width. The default is the width in the middle of `lineWidths`. |
| `lineWidths?` | `readonly (number \| { readonly value: number; readonly label: string; })[] \| false` | The line widths to pick from. The default is 2, 5 and 12. False leaves them out: lines are drawn `lineWidth` wide. |
| `onChange?` | `(data: DrawingData) => void` | Called with `drawing.toJSON()` after every change: a stroke that ended, Undo, Redo, New page, and every change in the list of shapes. Not in the middle of a stroke (also though the `onChange` of `app.drawing` is called then), and not for the drawing the app starts with.<br><br>Send it to your server. It is what `data` takes, so what `onChange` got starts the app again. |
| `onExport?` | `(file: ExportedFile) => void \| Promise<void>` | Gets the file from the Save menu or button instead of downloading it. While the promise it returns is pending, the Download control is disabled. If it throws or the promise rejects, a notice under the canvas says that the file could not be saved, and the error goes to `console.error`.<br><br>Use it to show the exported file on the page, or to upload it. **Copy image** and **Share…** do not call it: their picture goes to the clipboard and to the share sheet. |
| `paintPopover?` | `boolean` | False lays the colors and the widths out next to the tools, each one press away. The default is true: one button shows the color and the width in use, and opens a panel with the colors and the widths.<br><br>The button shows the line color, the fill color and the width in use (those of the selected shape while there is one). The panel has a **Line / Fill** switch, the colors (with a **None** swatch when Fill is active) and the widths; it stays open while you pick, and closes on Escape or on a press outside, which can be the first press of the next line.<br><br>While shapes are selected, the button does not open the panel: it opens **Style** in the details of the selected shapes (see `inspector`), as Color beside the shapes does. That is the one place for their colors and width. Without `layers` or `inspector` there are no details, and the panel is used for selected shapes too. |
| `scrollBeyond?` | `{ width: number; height: number; }` | The reference size, in drawing units, for scrolling at 100%. If the drawing would need a smaller scale than this reference size to fit the room, the app keeps the reference scale and lets you scroll the drawing on any overflowing axis.<br><br>Both dimensions must be finite numbers greater than zero. Use with the default `fit: "contain"`. It recalculates when the room resizes, keeping the drawing, Undo and zoom. For example `{ width: 960, height: 1280 }`. If the whole drawing fits at the scale of the reference size, the app shows the whole drawing as usual. Scroll by dragging the scroll bars at the right and bottom of the room, with the wheel (Shift + wheel goes sideways), or with two fingers on the canvas; one finger on the canvas draws. With the canvas or app focused, the arrow keys with no shape selected, PageUp, PageDown, Home and End scroll vertically. The bars and page keys also work with `zoom: false`, and Tab can focus the canvas for keyboard scrolling.<br><br>It needs a paper: on an infinite canvas, giving it is a `RangeError`. |
| `shortcuts?` | `boolean \| "window"` | The keys. True (the default) hears them while the focus is in the app; `"window"` hears them on the whole page, for a page that is only the app, but PageUp, PageDown and Home still scroll the page while the focus is not in the app; false binds none. The list of keys is in the remarks of [`DrawingAppOptions`](#drawingappoptions). |
| `storageKey?` | `string` | Keeps the drawing in `localStorage` under this key: it is saved 300 ms after the last change (at once when the page is hidden or the app is destroyed), and loaded the next time. A drawing without shapes removes the key. When the saved drawing cannot be read, the drawing starts blank, and the saved one is kept: nothing is saved over it.<br><br>A browser keeps about 5 MB of `localStorage` for all the pages of an origin, and one photo in the drawing can take about 1 MB. When the drawing cannot be saved (there is no room for it, or the browser blocks `localStorage`), the last one that was saved stays under the key, and a notice under the canvas says so: once, and again only after a save that worked. To keep larger drawings, save what `onChange` gives you somewhere else, and pass it as `data`.<br><br>A saved drawing cannot be read when a newer version of path2draw wrote something this one does not know, or when the text is not a drawing. A notice says so at the start, and the notice of a drawing that could not be saved comes after the first change; `onChange` is called as always. The version that can read the saved drawing opens it again. To give it up, remove the key (copy the text somewhere else first if you want it): the next change is saved again.<br><br>When another tab saves a drawing under the same key, this one takes in its shapes: it adds, replaces and removes shapes until both are the same, and removes them all when the key is removed. Only the shapes changed here and not saved yet stay as they are here. This is no step of Undo, `onChange` is not called, and the paper keeps its size. A drawing that cannot be read changes nothing here, and is kept as above. This is for a page that is open twice, not for drawing in two tabs at the same time: when both change the same shape within the 300 ms, the last one to save wins. For that, use a room (`createRoom` of `path2draw/room`).<br><br>In [`openDrawingAppDialog`](#opendrawingappdialog), closing without "Done" puts back what was saved when the dialog opened, or what another tab has saved since. |
| `theme?` | `"auto" \| "light" \| "dark"` | `"light"` or `"dark"` fixes the colors; `"auto"` (the default) follows the system. |
| `tool?` | `ToolName \| (string & {})` | The id of the tool that is on at the start. The default is the first of `tools`, and the pen without `tools`. `"move"` and `"edit"` mean `"select"` where only that is in `tools`. |
| `tools?` | `readonly (ToolName \| AppTool)[]` | The tools, in the order of the toolbar: the names of the tools that come with the app, a name with some fields changed (`{ id: "eraser", make }`), or a whole tool with an id of its own. The default is every [`ToolName`](#toolname) but `"move"` and `"edit"`, which `"select"` does in one. A name that is not a tool, two tools with the same id, no tool, or a new tool that misses a field throws a TypeError.<br><br>The toolbar has six buttons for the nine tools, because tools that do the same kind of thing share one slot: `"rect"`, `"roundRect"` and `"ellipse"` (the group `"shapes"`), `"eraser"` and `"partEraser"` (`"erasers"`), and `"select"`, `"move"` and `"edit"` (`"selection"`) where `tools` lists more than one of them. A slot shows the tool picked last (the first at the start; it is not saved). A press of a mouse or a finger on it picks that tool and opens a menu of its tools, each with its icon and its name; another press closes it, and so does the start of a line. The arrow keys and the shortcuts pick a tool without opening the menu: for the keyboard and screen readers the ▾ on the corner of the slot is a button, which opens it (ArrowDown does too). In the menu the arrow keys, Home and End move, Enter or a click picks, and Escape closes it. The button of the shapes and of the erasers is captioned with the name of the group ("Shapes", "Eraser"), its icon shows the tool picked, and screen readers read both ("Shapes: Circle"); the eraser is captioned so also when it is the only one. With only one tool of a group in `tools` it is an ordinary button, with no ▾, and `{ id: "partEraser", group: undefined }` gives a tool a button of its own again. A tool of your own joins a slot with the `group` field of its [`AppTool`](#apptool); the ▾ button is named by the group, a key of [`Labels`](#labels) (`"shapes"`, `"erasers"`, `"selection"`) or the text itself. When nothing is left in the bar on top, the bar goes too. |
| `trace?` | `boolean \| ((image: CanvasImageSource, options?: TraceImageOptions) => Promise<ShapeDraft[]>)` | Converting an image of the drawing into shapes: true (the default) does it with [`traceImage`](path2draw-trace.md#traceimage) of `path2draw/trace`, which you do not have to import. false leaves the button out and loads nothing. Or pass a function of your own that takes the same as `traceImage` and gives the same. ```ts import { mountDrawingApp } from "path2draw/ui";<br><br>mountDrawingApp(element, { trace: false }); ```<br><br>The panel and the tracing are files of their own next to the app, which the page loads with `import()` when the button is pressed for the first time (with a function of your own, only the panel). When they cannot be loaded, a notice under the canvas says so, and the next press tries again. A bundler that splits code keeps them apart. When your build puts everything into one HTML file, turn code splitting off so that they are in it, or pass `trace: false`: otherwise the button shows and its files are missing. A page that imports `traceImage` itself, for `trace: traceImage` for example, loads the tracing at the start.<br><br>While one image alone is selected, however it came into the drawing, the bar beside it has a **Convert to shapes** button. It opens a panel in the place of the tools and shows the shapes in the place of the image. The panel has the methods **Line art** (the one it opens with), **Cutout** and **Photo** (`"lineart"`, `"cutout"` and `"photo"` of [`traceImage`](path2draw-trace.md#traceimage)), a slider for the most colors there can be (2 to 16; 6 for line art and 8 for a photo until it is moved), the colors that were found, the one that covers most first, and a slider for the detail. A press on a color changes it in all the shapes that have it, without tracing again. It stays changed at another detail that finds nearly the same color, and goes back with another method or number of colors. For a cutout, the panel has only the methods. It opens with the same settings each time.<br><br>That preview is not in the drawing: `toJSON()`, `onChange`, downloads and the others in a room have the image until **Convert** (or Enter) replaces it with the shapes, as one step of Undo. They are selected, and take over the place, the size, the turn, the opacity, the place in the stack and the groups of the image. **Cancel** (or Escape) changes nothing.<br><br>While the panel is open, only zooming and scrolling work. It closes without converting when the image is removed, hidden, locked or no longer selected, and when `disabled`, `tool` or `destroy()` of the app is used. The function gets the image as an `<img>` that has loaded, `method`, `colors`, `detail` from 0 to 1, and a `signal` that stops it when the settings change or the panel closes. When it gives an empty list or fails, the panel says so and shows the image. When its shapes have more than 16 colors, the panel does not show the colors. |
| `undo?` | `boolean` | False leaves out Undo and Redo, and their keys. The default is true. |
| `width?` | `number` | The width of a new drawing, in drawing units: a sheet of paper. Without `width` and `height` (and without `backgroundImage`, whose picture gives the size), the app is an infinite canvas (see [`mountDrawingApp`](#mountdrawingapp)). With only one of them, the other is the size the canvas has room for. A drawing from `data` or `storageKey` keeps the kind and the size it was saved with. |
| `zoom?` | `boolean` | False leaves out the zoom button, the keys that zoom (`+`, `-`, `0`) and the gestures (pinch, Ctrl or ⌘ + wheel, moving the paper with two fingers). The paper then stays where it is. The keys that resize and move the selected shapes stay. The default is true.<br><br>The canvas is the whole room of the app, with the paper on it like a sheet on a desk. Two fingers anywhere in the room, on the paper or beside it, move the paper and pinch to zoom, also at 100% and when the whole paper is in view; one finger draws, also when it starts beside the paper (only what is on the paper shows). A line the first finger started is cancelled when the second finger arrives. The paper moves until one of its edges is in the middle of the room, so part of it is always in view. Zoomed in, the drawing fills the room. Dragging with the middle button, or with Space held down, moves the paper too; the wheel and the keys scroll only while there is more of the paper than the room shows, and stop at its edges.<br><br>One button outside the canvas shows the zoom ("100%"), and opens the buttons that change it: **−**, **100%** and **+**, which stay open while you press them. **100%** puts the view back where it starts: 100%, with the paper where it was, also when only the paper was moved; the `0` key does the same. Each press of **−** and **+** is 1.25 times, around the middle of the view; the zoom goes from 100% to 800% (from 10% on an infinite canvas, where a fourth button after **+** zooms and scrolls so that everything drawn is in view, or goes back to the start when nothing is drawn). The zoom and the place of the paper are only the view: they are not saved, not exported and not an undo step. The gestures are those of [`zoomGestures`](path2draw.md#zoomgestures), and screen readers hear the zoom (`aria-live`). The scroll bars and the page keys of `fit` and `scrollBeyond` work with `zoom: false` too; the wheel and two fingers come with `zoom`. An infinite canvas has no scroll bars, so with `zoom: false` it keeps the gestures (they are the only way to move it by pointer) and loses the button and the zoom keys. |

### `ExportedFile`

```ts
interface ExportedFile { … }
```

A file of the drawing, made by the Download control (SVG or PNG) of [`mountDrawingApp`](#mountdrawingapp).

| Member | Type | |
| --- | --- | --- |
| `blob` | `Blob` | The file: an SVG of the lines with the coordinates rounded to 2 digits (one that moves, with `animate` of [`DrawingAppOptions`](#drawingappoptions) and a shape that has a motion), or a PNG of twice the pixels of the drawing (fewer for a very large drawing: see [`Drawing.toBlob`](path2draw.md#drawingtoblob)). With a `backgroundImage`, the PNG is `background`, white, the picture and the lines as the canvas stacks them, one pixel per drawing unit. |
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
| `addToSelection` | `string` | The name of the button that stays pressed while each press on the canvas adds a shape to the selected ones or takes it out. |
| `align` | `string` | The name of the button that opens the ways to line the selected shapes up, and of the panel with them. |
| `alignBottom` | `string` | The name of the button that lines the selected shapes up at their bottom edges. |
| `alignCenter` | `string` | The name of the button that puts the selected shapes in the middle, between left and right. |
| `alignLeft` | `string` | The name of the button that lines the selected shapes up at their left edges. |
| `alignMiddle` | `string` | The name of the button that puts the selected shapes in the middle, between top and bottom. |
| `alignRight` | `string` | The name of the button that lines the selected shapes up at their right edges. |
| `alignTop` | `string` | The name of the button that lines the selected shapes up at their top edges. |
| `angle` | `string` | The name of the field for how far the selected shape is turned, in degrees. |
| `apply` | `string` | The name of the button that gives the shape the path data that was typed. |
| `black` | `string` | The name of the default color black. |
| `blackAndWhite` | `string` | Not shown any more: the slider says `colorCount` at 2 colors too. |
| `blue` | `string` | The name of the default color blue. |
| `blur` | `string` | The name of the slider for how soft the shape is, and of the one for its shadow. |
| `brightness` | `string` | The name of the slider for how bright the selected image is. |
| `cancel` | `string` | The button of [`openDrawingAppDialog`](#opendrawingappdialog) that closes the dialog without the drawing. |
| `capButt` | `string` | The line cap that ends exactly at the end point. |
| `capRound` | `string` | The line cap with a half circle at the end. |
| `capSquare` | `string` | The line cap that goes half the width past the end point. |
| `clear` | `string` | The name of New page, the button that removes every shape. |
| `cleared` | `string` | What the notice under the canvas says after New page. Its button is named by `undo`. |
| `close` | `string` | The name of the button that closes the list of shapes when it opens as a sheet. |
| `closePath` | `string` | The name of the button that closes an open path with a line from its end to its start. |
| `collapse` | `string` | The name of the button on the open row of a group in the list of shapes, which hides the shapes in it. |
| `colorAlpha` | `string` | The name of the slider of the opacity of a color. |
| `colorCount` | `string` | What that slider says. `{count}` is how many colors there can be. |
| `colorDetails` | `string` | The name of the line under the swatches that shows the code of the color, and unfolds its sliders and numbers. |
| `colorFormat` | `string` | The name of the list that picks how a color is typed: HEX, RGB or HSL. |
| `colors` | `string` | The name of the group of color swatches (the legend of the palette), and of the button beside the selected shapes that opens them. |
| `contrast` | `string` | The name of the slider for the contrast of the selected image. |
| `convert` | `string` | The name of the button of the panel that puts the shapes in the place of the image. |
| `converting` | `string` | What the panel says while the shapes are being made. |
| `convertNotLoaded` | `string` | What the notice under the canvas says when the panel or the tracing could not be loaded. The next press of the button tries again. |
| `convertToShapes` | `string` | The name of the button beside a selected image that opens the panel to convert it into shapes, and the title of the panel. The button is not there with `trace: false`. |
| `convertToShapesCaption` | `string` | The short word on that button. A word that is not in `convertToShapes` gives way to `convertToShapes`. |
| `copied` | `string` | What the notice under the canvas says when the image is on the clipboard. |
| `copyFailed` | `string` | What that notice says when the image could not be copied. |
| `copyImage` | `string` | The name of the button that copies the drawing to the clipboard as a PNG image. |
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
| `delete` | `string` | The name of the button that removes a shape, and of the one that removes the selected shapes. |
| `detail` | `string` | The name of the slider for how fine the shapes follow the image. |
| `discard` | `string` | The answer to `discardQuestion` that closes the dialog without the drawing. |
| `discardQuestion` | `string` | What [`openDrawingAppDialog`](#opendrawingappdialog) asks before it closes without a drawing that changed. |
| `done` | `string` | The button of [`openDrawingAppDialog`](#opendrawingappdialog) that closes the dialog with the drawing. |
| `download` | `string` | The name of the group of download buttons. |
| `downloadCaption` | `string` | The short word on the Save button. A word that is not in `download` gives way to `download`. |
| `downloadPng` | `string` | The name of the button that downloads the drawing as a PNG file. |
| `downloadSvg` | `string` | The name of the button that downloads the drawing as an SVG file. |
| `drawHere` | `string` | The hint on an empty drawing. It is empty in both languages, and then no hint shows; give words to show one. |
| `drawing` | `string` | The name of the canvas, which screen readers read. |
| `drawInSequence` | `string` | The choice that draws the shapes of a group one after the other (`"sequence"`). |
| `drawOrder` | `string` | The name of the choice of the order in which the shapes of a group are drawn (`order` of `"draw"`). |
| `drawTogether` | `string` | The choice that draws the shapes of a group at the same time (`"together"`). |
| `duplicate` | `string` | The name of the button that adds a copy of the selected shapes. |
| `easeIn` | `string` | The choice of a motion that starts slowly (`"ease-in"`). |
| `easeInOut` | `string` | The choice of a motion that starts and ends slowly (`"ease-in-out"`). |
| `easeLinear` | `string` | The choice of an even pace (`"linear"`). |
| `easeOut` | `string` | The choice of a motion that ends slowly (`"ease-out"`). |
| `edit` | `string` | The name of the edit tool, which moves the points of a shape. |
| `editPoints` | `string` | The name of the button that shows the points of the shape on the canvas, to drag them there. |
| `editText` | `string` | The name of the button beside the selected text that opens the field where its words are typed. |
| `effects` | `string` | The title of the section with the shadow, the blur and the colors of an image, and the name of the button beside the selected shapes that opens it. |
| `ellipse` | `string` | The name of the ellipse tool, and of an ellipse in the list of shapes. |
| `eraser` | `string` | The name of the eraser, which removes every shape it touches. |
| `erasers` | `string` | The name of the group of the erasers (the eraser and the part eraser): the caption of their button, also with one eraser only, the first half of what screen readers read on it, and the name of its ▾ button and menu. |
| `expand` | `string` | The name of the button on the closed row of a group in the list of shapes, which shows the shapes in it. |
| `fadeIn` | `string` | The choice that makes the shape appear, of a fade and of `"draw"`. |
| `fadeInOut` | `string` | The choice that makes the shape appear, stay and disappear, of a fade and of `"draw"` (`"in-out"`). |
| `fadeOut` | `string` | The choice that makes the shape disappear, of a fade and of `"draw"`. |
| `fill` | `string` | The name of the fill color of the selected shape. |
| `fillEvenodd` | `string` | The fill rule that leaves a hole where the path crosses itself. |
| `fillNonzero` | `string` | The fill rule that fills everything inside the path. |
| `fillRule` | `string` | The name of the rule that decides which parts of a crossing path are filled. |
| `filter` | `string` | The title of the part of the details with the filter of the selected shape or group ([`ShapeFilter`](path2draw.md#shapefilter)), and the name of its tab in the settings of a narrow app. It is there with `animate`. |
| `filterAmount` | `string` | The name of the field for how strong the filter is (`amount`). |
| `filterChange` | `string` | The name of the choice of how the strength changes (`to`). |
| `filterGlitch` | `string` | The choice of a filter that breaks the picture up in bands (`"glitch"`). |
| `filterMosaic` | `string` | The choice of a filter that puts the picture in squares (`"mosaic"`). |
| `filterStay` | `string` | The name of the field for how long the shape is as it is, between a filter that gets weaker and then stronger again, in seconds. |
| `filterSteady` | `string` | The choice of a strength that stays the same (without a `to`). |
| `filterStronger` | `string` | The choice of a filter that gets stronger (`"out"`). |
| `filterWeaker` | `string` | The choice of a filter that gets weaker, until the shape is as it is (`"in"`). |
| `fitAll` | `string` | The name of the button that zooms and scrolls so that everything drawn is in view (the last of the zoom buttons, in an app on an infinite canvas). |
| `font` | `string` | The name of the menu of the font of the selected text. |
| `fontMonospace` | `string` | The font of the menu `font`: the monospace fonts of the device. |
| `fontSansSerif` | `string` | The font of the menu `font`: the sans-serif fonts of the device. |
| `fontSerif` | `string` | The font of the menu `font`: the serif fonts of the device. |
| `grayscale` | `string` | The name of the slider for how gray the selected image is. |
| `green` | `string` | The name of the default color green. |
| `group` | `string` | The name of the button that puts the selected shapes in one group, and of a selected group in the details. |
| `hide` | `string` | The name of the button that hides a shape (pressed while the shape is hidden). |
| `history` | `string` | The name of the group of the Undo and Redo buttons. |
| `image` | `string` | The name of a picture in the list of shapes. |
| `imageCount` | `string` | What the panel says instead when they are images (a cutout). `{count}` is how many there are. |
| `imageFailed` | `string` | What the notice under the canvas says when a picture could not be put in (a file that is not a picture, or one the browser cannot decode). |
| `insertImage` | `string` | The name of the button that opens the file picker to put a picture in the drawing (and of its group). |
| `insertImageCaption` | `string` | The short word on that button. A word that is not in `insertImage` gives way to `insertImage`. |
| `invalidDash` | `string` | What says that the typed dash pattern is not a list of numbers of 0 or more. |
| `invalidPath` | `string` | What the path data field says when the text is not path data. `{at}` is the number of the character where it goes wrong, counted from 1, and `{reason}` what is wrong there. |
| `joinBevel` | `string` | The corner that is cut flat. |
| `joinMiter` | `string` | The corner that ends in a point. |
| `joinRound` | `string` | The corner that is rounded. |
| `keepDrawing` | `string` | The answer to `discardQuestion` that goes back to the drawing. |
| `largerText` | `string` | The name of the button that makes the text larger, while it is typed or selected. |
| `layers` | `string` | The title of the list of shapes. |
| `line` | `string` | The name of the line tool, and of a straight line in the list of shapes. |
| `lineCap` | `string` | The name of the shape of the ends of a line. |
| `lineColor` | `string` | The name of the line color of the selected shape, in the details under the list of shapes. |
| `lineJoin` | `string` | The name of the shape of the corners of a line. |
| `lock` | `string` | The name of the button that locks a shape (pressed while the shape is locked). |
| `lockAspect` | `string` | The name of the button that keeps the width and the height in proportion. |
| `makeMorph` | `string` | The name of the button that works for two selected shapes: it makes a group of them with a `"morph"`. |
| `medium` | `string` | The name of the default width 5. |
| `miterLimit` | `string` | The name of the limit on how long a sharp corner can get. |
| `mixed` | `string` | What the width and the opacity of the details show while the selected shapes do not share the value. |
| `moreStyles` | `string` | No longer shown: while shapes are selected, the button of the colors opens their settings itself. It stays so that `labels` that set it still type-check. |
| `morphAfter` | `string` | As `morphBefore`, for the form the motion turns into. |
| `morphBefore` | `string` | The name of the button that is beside a group with a `"morph"`, and beside each of its two shapes, in place of `shapePoints`: it shows the points of the form the motion starts from, and stays pressed while they show. |
| `motion` | `string` | The title of the part of the details with the motion of the selected shape or group, the name of the button beside it that opens it, and the name of the group of the Play button. |
| `motionBlink` | `string` | The choice of a motion that hides the shape and shows it again (`"blink"`). |
| `motionDelay` | `string` | The name of the field for how long the motion waits before it starts, in seconds. |
| `motionDraw` | `string` | The choice of a motion that draws the shape as if by a pen, or takes it away so (`"draw"`), and the name of the choice between the two. |
| `motionDuration` | `string` | The name of the field for how long the motion takes, in seconds. |
| `motionEasing` | `string` | The name of the choice of how the pace of the motion changes (`easing` of [`ShapeMotion`](path2draw.md#shapemotion)). |
| `motionFade` | `string` | The choice of a motion that fades the shape in or out (`"fade"`), and the name of the choice between the two. |
| `motionKind` | `string` | The name of the choice of how the shape moves. [`Labels.none`](#labels) is its first choice. |
| `motionMorph` | `string` | The kind of a motion that turns the shape into another form (`"morph"`). It can be chosen only for a group of two shapes, and for a shape that has one. |
| `motionMove` | `string` | The choice of a motion that moves the shape (`"move"` of [`ShapeMotion`](path2draw.md#shapemotion)). |
| `motionRepeat` | `string` | The name of the choice of how often the motion is played. |
| `motionRotate` | `string` | The choice of a motion that turns the shape (`"rotate"`). |
| `motionScale` | `string` | The choice of a motion that makes the shape larger or smaller (`"scale"`). |
| `motionStay` | `string` | The name of the field for how long a shape that appears and disappears stays in between, in seconds. |
| `motionTimes` | `string` | The name of the field for how many times as large the shape gets. |
| `motionTurns` | `string` | The name of the field for how many times the shape turns. |
| `move` | `string` | The name of the move tool. |
| `moved` | `string` | What screen readers read after a shape moved in the list. `{name}` is the name it had, `{position}` where it is now, counted from the top of the list, and `{count}` the number of shapes. |
| `needStrokeOrFill` | `string` | What says that the last line or fill of the selected shape cannot be taken away. |
| `none` | `string` | The name of the box that takes the line or the fill away. |
| `noShapes` | `string` | What the list of shapes shows while there is no shape. |
| `notAColor` | `string` | What a color field says when its text is not a CSS color. |
| `onlyBackground` | `string` | What the panel says when the image gives no shape. |
| `opacity` | `string` | The name of the opacity slider of the selected shape. |
| `openFailed` | `string` | What the notice under the canvas says at the start when the drawing saved under `storageKey` could not be read. |
| `openPath` | `string` | The name of the button that opens a closed path. |
| `orange` | `string` | The name of the default color orange. |
| `paint` | `string` | The name of the button that shows the current color and width and opens the colors and the widths, and of what it opens. |
| `paintCaption` | `string` | The short word on that button. A word that is not in `paint` gives way to `paint`, so that voice control finds the button by the word on it. |
| `paintTarget` | `string` | The name of the toggle between line color and fill color in the palette. |
| `partEraser` | `string` | The name of the part eraser, which erases only the part of a line it touches. |
| `pathData` | `string` | The name of the SVG path data of the selected shape. |
| `pen` | `string` | The name of the pen tool, and of a freehand line in the list of shapes. |
| `play` | `string` | The name of the button that lets the motions of the drawing play while they are stopped, and the word on it. The button is there with `animate`. |
| `points` | `string` | The title of the list of the points (and control points) of the selected shape. |
| `positionAndSize` | `string` | The title of the section with the position and the size of the selected shape. |
| `positionTab` | `string` | The tab with the position, the size, the points and the path data. |
| `previewMotion` | `string` | The name of the button that plays the motion of the selected shape or group once. |
| `recentColors` | `string` | The name of the group of the colors that were picked last. |
| `rect` | `string` | The name of the rectangle tool. |
| `red` | `string` | The name of the default color red. |
| `redo` | `string` | The name of the redo button. |
| `removeFilter` | `string` | The name of the button that takes the filter of the selected shape or group away. |
| `removeMotion` | `string` | The name of the button that takes the motion of the selected shape or group away. |
| `repeatAlternate` | `string` | The choice of a motion that goes there and back (`"alternate"`). |
| `repeatLoop` | `string` | The choice of a motion that starts again and again (`"loop"`). |
| `repeatOnce` | `string` | The choice of a motion that is played once (`"once"`). |
| `resetEffects` | `string` | The name of the button that takes every effect of the selected shapes away. |
| `resetZoom` | `string` | The name of the button that puts the zoom back to 100%. |
| `revert` | `string` | The name of the button that puts the path data of the shape back in the field. |
| `roundRect` | `string` | The name of the rounded rectangle tool. A rounded rectangle in the list of shapes is named `shapeRect`. |
| `saveFailed` | `string` | What the notice under the canvas says when the drawing could not be saved under `storageKey` (`localStorage` is full, the browser blocks it, or a saved drawing that cannot be read is kept there). |
| `saveFileFailed` | `string` | What the notice under the canvas says when the Save menu or button could not make the file, or `onExport` threw or rejected. |
| `select` | `string` | The name of the select tool. |
| `selection` | `string` | The name of the ▾ button of the toolbar that opens the menu of the tools that select, and of the menu. It is there when `tools` lists two or more of `select`, `move` and `edit`. |
| `selectionActions` | `string` | The name of the group of buttons beside the selected shapes that act on them. |
| `selectionSettings` | `string` | The button under the list of shapes that opens the settings of the selected shapes, in an app that is narrow, or low and wide, and the name of the tabs of those settings. |
| `sepia` | `string` | The name of the slider for how brown the selected image is, as an old photo. |
| `shadow` | `string` | The name of the shadow of the selected shape, and of the field of its color. |
| `shadowOn` | `string` | The name of the box that gives the shape a shadow. |
| `shape` | `string` | The name of a shape in the list that is not a pen line, a line, a rectangle or an ellipse. When the list has several shapes with the same name, they are numbered from the bottom: "Pen 1", "Pen 2". |
| `shapeCount` | `string` | What the panel says once they are made. `{count}` is how many there are. |
| `shapePoints` | `string` | The name of the button beside the selected shape that shows its points on the canvas, and stays pressed while they show. |
| `shapeRect` | `string` | The name of a rectangle, rounded or not, in the list (`pen` and `line` name the other kinds). |
| `shapes` | `string` | The name of the group of the shapes (the rectangle, the rounded rectangle and the ellipse): the caption of their button, the first half of what screen readers read on it, and the name of its ▾ button and menu. |
| `shapesSelected` | `string` | The title of the details while several shapes are selected. `{count}` is how many there are. |
| `share` | `string` | The name of the button that opens the share sheet of the device with the drawing as a PNG file. |
| `shareFailed` | `string` | What that notice says when the image could not be shared. |
| `show` | `string` | The tooltip of the button that shows a hidden shape. |
| `showAllPoints` | `string` | The name of the button that lists all points of a long path. `{count}` is how many there are. |
| `smallerText` | `string` | The name of the button that makes the text smaller, while it is typed or selected. |
| `spaceHorizontally` | `string` | The name of the button that makes the gaps between the selected shapes equal, from left to right. |
| `spaceVertically` | `string` | The name of the button that makes the gaps between the selected shapes equal, from top to bottom. |
| `splitMorph` | `string` | The name of the button that is there for a shape alone with a `"morph"`: it makes a shape of the other form, and a group of the two with the morph. |
| `stop` | `string` | The name of that button while the motions play, as they do from the start: it stops them. |
| `styleDetails` | `string` | The summary of the closed details that hold the dash, the line ends and corners, and the fill rule. |
| `styleTab` | `string` | The tab with the colors, the width, the opacity, the text, the dashes and the corners. The other tabs are [`Labels.effects`](#labels), [`Labels.motion`](#labels), [`Labels.filter`](#labels) and [`Labels.positionTab`](#labels). |
| `svgBackground` | `string` | The name of the choice whether the SVG has the background. |
| `svgBackgroundOff` | `string` | The SVG without the background. |
| `svgBackgroundOn` | `string` | The SVG with the background. |
| `svgMotionAgain` | `string` | The SVG that starts again when it has ended. |
| `svgMotionAsSet` | `string` | The SVG in which each motion plays as often as it is set to. |
| `svgMotionNone` | `string` | The SVG without the motions. |
| `svgSettings` | `string` | The title of the panel that asks how the SVG file is to be. Its button is `download`, and the name of its choice of motions `motion`. |
| `svgTheme` | `string` | The name of the choice between the colors for a light and a dark background. |
| `svgThemeAuto` | `string` | Both, as the device of the person who sees the SVG says. |
| `svgThemeDark` | `string` | The colors for a dark background. |
| `svgThemeLight` | `string` | The colors for a light background. |
| `text` | `string` | The name of the text tool, of a text in the list of shapes, and of the field where a text is typed. |
| `textSize` | `string` | The name of the field for the size of the selected text, of the button for it on the bar of the selected shapes, and of the buttons beside the field where a text is typed. |
| `thick` | `string` | The name of the default width 12. |
| `thin` | `string` | The name of the default width 2. |
| `tools` | `string` | The name of the group of tool buttons (the legend of the toolbar). |
| `traceColors` | `string` | The name of the slider for how many colors the shapes have. |
| `traceCutout` | `string` | The choice of the drawing without the paper, as images (`"cutout"`). |
| `traceLineart` | `string` | The choice of areas and lines in the colors of the drawing (`"lineart"` of [`traceImage`](path2draw-trace.md#traceimage)). |
| `traceMethod` | `string` | The name of the choice of what the image becomes: line art, a cutout or a photo. |
| `tracePhoto` | `string` | The choice of areas that cover all of the image (`"photo"`). |
| `undo` | `string` | The name of the undo button. |
| `ungroup` | `string` | The name of the button that undoes the selected group. |
| `unlock` | `string` | The tooltip of the button that unlocks a locked shape. |
| `width` | `string` | The name of the line width of the selected shape. |
| `widths` | `string` | The name of the group of width swatches (the legend of the widths). |
| `zoom` | `string` | The name of the group of the zoom buttons, and of the button that opens them, which has the percentage after it ("Zoom 125%"). |
| `zoomIn` | `string` | The name of the button that zooms in. |
| `zoomOut` | `string` | The name of the button that zooms out. |

### `ToolName`

```ts
type ToolName = "pen" | "line" | "text" | "rect" | "roundRect" | "ellipse" | "eraser" | "partEraser" | "select" | "move" | "edit";
```

The name of a tool that comes with the app. An app without `tools` has the first nine, in this
order; `"move"` and `"edit"` are the two halves of `"select"`, for an app that names them.

- `"pen"`: a freehand line ([`penTool`](path2draw.md#pentool)).
- `"line"`: a line of straight pieces ([`polylineTool`](path2draw.md#polylinetool)).
- `"text"`: a text where the canvas is pressed, or as high as a drag ([`textTool`](path2draw.md#texttool) with
 `sizeByDrag`). A press takes the size that was used last. Two buttons beside the text field make
 the text smaller and larger while it is typed, and so does Size beside the selected texts. The
 details of the shape (under the list of shapes) set its size as a number, and its font.
- `"rect"`, `"roundRect"` and `"ellipse"`: the three shapes of [`shapeTool`](path2draw.md#shapetool).
- `"eraser"` and `"partEraser"`: [`eraserTool`](path2draw.md#erasertool) without and with `part: true`.
- `"select"`: [`moveTool`](path2draw.md#movetool) and [`editTool`](path2draw.md#edittool) in one tool. A press selects a whole shape, a
 drag from a blank place selects every shape it touches, and Shift adds a shape or takes it out;
 the shapes are moved together, and the four corners resize them in proportion, the round
 handle above them rotates them (with Shift, in steps of 15 degrees). A double press
 on a shape shows its points (the two ends of a straight line, or the 8 handles and the radius of
 a rectangle, a rounded rectangle and an ellipse), or opens the text field of a text; an image
 has neither. While the points show, a double press on a point removes it and one on the line
 adds one, and two fingers zoom the view instead of resizing the shape. A press on a blank
 place goes back to the whole shape, and one more clears the selection.
- `"move"` and `"edit"`: [`moveTool`](path2draw.md#movetool) and [`editTool`](path2draw.md#edittool), each as a tool of its own.

`"line"` draws a line of straight pieces: press and release for the first piece, then each
release adds a point to the end of the same line, one point for each Undo. The line ends with a
double press at its last point, with Enter or Escape, or when it is let go at its first point (it
is closed, with three points or more); the next press starts a new line, as does switching to
another tool and back. In the list of shapes it is named Line. To draw one separate line per
drag, add a custom [`AppTool`](#apptool) with `make: () => lineTool()`.

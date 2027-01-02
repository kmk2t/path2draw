# Changelog

What changed in each version of `path2draw`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The package is 0.x, so the API may change in any release; a change that breaks existing code is marked **Breaking**. Saved drawings are the exception: what one version saves with `drawing.toJSON()`, every later version reads.

## [Unreleased]

### Changed: the order of the tools, and the place of New page

- `path2draw/ui`: the toolbar is now Select, Pen, Eraser, Line, Shapes, Text. Before, it was Pen, Line, Text, Shapes, Eraser, Select. The pen is still the tool at the start. An app that gives its own `tools` keeps its order.
- **New page** is now at the other end of the bar on top, before **Insert image**. Before, it was right beside Undo and Redo. It is a group of its own, `.p2d-new-page`, and no longer in `.p2d-history`.

### Changed: an empty drawing no longer says "Draw here"

- `path2draw/ui`: the pill "Draw here" ("ここに描けます" in Japanese) in the middle of an empty drawing is gone. A page that gives its own words in `labels.drawHere` still shows them there: `labels: { drawHere: "Draw here" }` brings it back. The default of `Labels.drawHere` is now empty.

### Changed: large drawings are faster

- All shapes at once: with 10,000 lines selected, a move takes about 17 ms in place of 350 to 400 ms, and letting them go 15 ms in place of 380 ms. While a page listens to `onChange`, which gets every shape on each move, a move takes about 35 ms in place of 415 ms.
- One shape: the first move of a drag takes about 2 ms in place of 300 ms.
- The eraser: with 10,000 lines, a move takes about 1 ms in place of 3 to 5 ms, and letting go after a long fast stroke 2 to 4 ms in place of 25 to 55 ms.
- `draw` with 10,000 lines spends about a third less time before the browser paints, and a tap on nothing no longer takes longer with more shapes.
- A page loads about 4 kB of gzip more.
- Shapes that are moved together by whole pixels are kept as a picture while they move, as shapes that stay already were. At the border of the canvas, the edge of a line can be a little lighter or darker than in a new painting until the next zoom, as it already was after scrolling.

### Added: both forms of a morph can be edited from the bar

- `path2draw/ui`: a selected group with a `"morph"` has **Edit before** and **Edit after** ("変更前を編集" and "変更後を編集" in Japanese) beside it, in place of **Points**. Each shows the points of that form on the canvas, with the other form faint, and another press goes back to the group. The group and its motion stay. Before, the form it turns into could be reached only in the layers. `Labels` has `morphBefore` and `morphAfter`.

## [0.0.41] - 2027-01-02

### Changed: the drawing is computed in WebAssembly

- The shapes, the undo history, what a tool does, what is hit, the order of painting, motions, SVG and `traceImage` are computed by code written in Rust, which is in the script as WebAssembly. Your code stays as it is: `draw` still returns at once, every function and type is the same, and there is no other file to serve. Saved drawings are the same too.
- In large drawings the tools answer faster. With 3,000 shapes in Chromium, a move of the pen takes about 0.4 ms in place of 4.7 ms, and one while a shape is dragged 0.8 ms in place of 6 ms. `traceImage` takes about half as long for pictures with few colors.
- **Breaking**: a page loads more. With a pen and an eraser it is 124 kB of gzip in place of 37 kB, with all seven tools 149 kB, and the app of `path2draw/ui` 222 kB in place of 119 kB. As before, a page loads only what it uses: `moveTool` and `editTool` bring a part of the WebAssembly of their own, and so does `path2draw/animate`, which adds 45 kB in place of 14 kB.
- **Breaking**: a page with a Content Security Policy needs `'wasm-unsafe-eval'` in its `script-src`. Without it `draw` throws an error that says so, before it touches the canvas.
- **Breaking**: the oldest Chrome and Edge are now version 115 in place of 98, since the older ones do not start a module of this size while `draw` runs. A browser that turns WebAssembly off, such as an iPhone in Lockdown Mode, cannot draw either.

### Changed: `eraserTool({ part: true })` is faster in large drawings

- Once the eraser had touched more than about 30 lines, each move painted every shape again. Now only what it touches is painted: with 3,000 lines, a move takes about 30 ms in place of 430 ms.

### Changed: letters move in the Save menu

- In the open Save menu of `path2draw/ui`, a letter moves to the next item that starts with it, as in the menus of the system: S goes to **Share…**, then **Save as PNG image**. Before, a letter there picked a tool behind the menu: P the pen.

## [0.0.40] - 2027-01-01

### Changed: a morph is made of two shapes, and changes their colors too

- A group of two shapes takes the motion `"morph"`, without a `d`: `drawing.update([{ id: group, motion: { type: "morph", duration: 1 } }])`. The lower shape turns into the upper one: its form and place, its colors, line width and opacity. A fill that only one of them has comes into sight or fades away, and a line that only one of them has grows from no width or shrinks to none.
- Both stay shapes of the drawing. At rest, in a PNG and in `toSVG` only the lower one is drawn. While one of the two alone is selected, the canvas shows that one, and the other one faintly. Without the motion, or the group, both are there as they were.
- `path2draw/ui`, with `animate`: the button that makes the lower of two shapes turn into the upper one now makes such a group, so both are in the layers and can be changed there, and **Remove** shows both again. **Morph** among the kinds of motion can be chosen for a group of two shapes.
- The morph of a shape alone, with a `d`, plays as before, and changes only the form. In the app, **Split into two shapes to edit** makes a group of it, and its other form comes back as a shape when its motion is taken away or replaced.
- **Breaking** (types only): the `d` of a `ShapeMotion` of the type `"morph"` is optional, since that of a group has none.
- **Saved drawings**: version 0.0.39 refuses a drawing with the morph of a group with a `ValidationError`, so update the pages and servers that share drawings together.

### Changed: the app shows the motions while you edit

- `path2draw/ui`, with `animate`: what has a motion or a filter moves on the canvas from the start, and the tools go on working. Selected shapes, and the groups they are in, stand still so that they can be edited, and the others go on. A press selects a moving shape where it is seen. Motions that play once play again and again, with a second between.
- The **Play** button is now **Stop** from the start, and stops everything. Play starts it again, and no longer disables the tools. For a person who asked for less motion (`prefers-reduced-motion`), nothing moves until Play is pressed.
- `animate(app.drawing).stop()` stops this too. `play()` plays the drawing with the tools disabled, as before.

### Changed: the filter has its own tab

- `path2draw/ui`, with `animate`: where the settings of a shape have tabs, as on a phone, **Filter** is a tab of its own beside **Motion**, and no longer a part under it.

### Changed: the same buttons and settings for one shape and for several

- `path2draw/ui`: the bar beside the selected shapes and the details have the same buttons, tabs and parts however many shapes are selected. What does not work for that many is there, but disabled: **Align** and **Group** for one shape, **Points**, **Position & size** and **Shape data (SVG path)** for several. Before, they came and went with the selection. What is there still depends on the kind of shape: an image has no **Points**.
- The bar has more buttons for one shape than before, so on a phone it can take two rows.
- **Dashes and corners**, the size and the font of a text, and the colors of an image (grayscale, sepia, brightness, contrast) can now be changed for several shapes at once, as one undo step.

## [0.0.39] - 2027-01-01

### Added: a shape turns into another

- A `motion` takes the type `"morph"`: the shape turns into the form `d`, which is path data. `drawing.update([{ id, motion: { type: "morph", d: "M50 0L100 100H0Z", duration: 1 } }])` is enough: the two forms can have any number of points, curves, lines and holes. Only the form changes, not the colors. It plays on the canvas with `animate` and in the SVG of `toAnimatedSVG`.
- With `to: "in"` the shape comes from the form `d` and ends as it is, so a PNG, `toSVG` and a person who asked for less motion see the end. `to: "in-out"` comes from `d`, stays for `stay` seconds and goes back.
- A text, an image and a group cannot be a morph: that is a `ValidationError`. The shapes in a group can.
- `path2draw/ui`, with `animate`: for two selected shapes, **Motion** has a button that makes the lower one turn into the upper one, which leaves the paper. **Split into two shapes** takes that back later. Each is one undo step. A text, an image and a group have no such button. `Labels` has `motionMorph`, `makeMorph` and `splitMorph`.

### Added: a glitch and a mosaic

- A shape takes a `filter`, which changes its picture while the drawing plays and goes with any `motion`: `drawing.update([{ id, filter: [{ type: "mosaic", amount: 32, to: "in", duration: 1.5 }] }])`. `"mosaic"` puts the shape in squares of one color, and `"glitch"` lets it slip sideways in bands with shadows in two colors. At rest, in a PNG and in `toSVG` the shape is as it is.
- Every `type` has the same fields. `amount` is how strong it is. With `to: "in"` it gets weaker until the shape is as it is, with `"out"` stronger, and with `"in-out"` weaker and then stronger again; left out, it stays the same. `duration`, `delay`, `repeat`, `easing` and `stay` are those of a `motion`.
- It plays on the canvas with `animate` and in the SVG of `toAnimatedSVG`, where a person who asked for less motion sees no filter. A glitch breaks the picture up at most three times in a second.
- With the id of a group, `drawing.update([{ id: group, filter }])` gives one to the group as a single picture. It is in the `groupFilters` of each shape of the group, by the id of the group, and the shapes can have their own `filter` too.
- `path2draw/ui`, with `animate`: the details of a shape or a group have a part **Filter**, under **Motion**, to choose one, set it, preview it and take it away. `Labels` has `filter`, `filterGlitch`, `filterMosaic`, `filterAmount`, `filterChange`, `filterSteady`, `filterWeaker`, `filterStronger`, `filterStay` and `removeFilter`.

### Drawings can contain more

- A shape can have a `filter` and `groupFilters`. A version before this one refuses such a drawing with a `ValidationError`, so update the pages and servers that share drawings together.
- The `type` of a `motion` can be `"morph"`, with a `d` and an optional `to` and `stay`. A version before this one refuses such a drawing with a `ValidationError`, so update the pages and servers that share drawings together.
- `drawing.toSVG` does not change with it. In the SVG of `toAnimatedSVG`, a shape that is a morph is two `<path>`s, one with an `<animate>` of its `d` and one that is hidden, and a shape or group with a `filter` has a `<filter>` and a `<g>` more for each.
- [Receiving drawings in your own code](docs/receiving-drawings.md) has the new kind, the new field and the elements.

## [0.0.38] - 2027-01-01

### Added: a shape can go away as if drawn backwards

- A `motion` of `"draw"` takes `to: "out"`: the lines, the fill, the text or the image are taken away from the end to the start. A group goes away shape by shape from the top, or all at the same time with `order: "together"`. Left out, or with `"in"`, it draws as before.
- `path2draw/ui`: with **Draw** as the kind of a motion, **In** and **Out** choose between the two, as with **Fade**.

### Added: a shape appears, stays and goes away

- A `motion` of `"fade"` or `"draw"` takes `to: "in-out"`: the shape appears in `duration`, stays for `stay` seconds (1 when left out) and disappears in another `duration`.
- `path2draw/ui`: **In & out** beside **In** and **Out**, and the field **Stay (s)**. `Labels` has `fadeInOut` and `motionStay`.

### Added: the easing of a motion

- Every `motion` takes `easing`: `"linear"`, `"ease-in"`, `"ease-out"` or `"ease-in-out"`, on the canvas and in the SVG. Left out, it moves as before.
- `path2draw/ui`: **Easing** in the part **Motion**. `Labels` has `motionEasing`, `easeLinear`, `easeIn`, `easeOut` and `easeInOut`.

### Drawings can contain more

- A `motion` and the `groupMotions` of the type `"draw"` can have a `to`. The `to` of `"fade"` and `"draw"` can be `"in-out"`, with an optional `stay`, and a `motion` of every type can have an `easing`. A version before this one refuses a drawing that has one of these, so update the pages and servers that share drawings together.
- [Receiving drawings in your own code](docs/receiving-drawings.md) has the new fields.

## [0.0.37] - 2026-12-31

### Added: an SVG for a light or a dark page, without a background, or that starts again

- `drawing.toSVG` and `toAnimatedSVG` take `theme`: `"light"`, `"dark"`, or `"auto"` for an SVG that follows `prefers-color-scheme`. Black, white and the grays change places, and another color changes only when it could hardly be seen. Left out, the colors are as drawn.
- Both take `background: false`, which leaves the background out.
- `toAnimatedSVG` takes `loop: true`, which starts the whole drawing again at its end, as `play({ loop: true })` does, and `precision`.

### Changed: Save as SVG asks how the file is to be

- `path2draw/ui`: **Save as SVG** opens a panel with a preview and the choices **Motion**, **Colors** and **Background**, and its **Save** button saves the file. As the panel comes, the file is the same as before. This is one press more than before, also with `export: ["svg"]`.
- `Labels` has the words of the panel: `svgSettings`, `svgMotionNone`, `svgMotionAsSet`, `svgMotionAgain`, `svgTheme`, `svgThemeLight`, `svgThemeDark`, `svgThemeAuto`, `svgBackground`, `svgBackgroundOn` and `svgBackgroundOff`.

### Changed: the list of shapes opens faster with many shapes

- `path2draw/ui`: only the rows of **Layers** that are in sight are laid out, in a browser with `content-visibility`.

### Fixed: the keys work after the last Undo or Redo

- `path2draw/ui`: when **Undo** or **Redo** has the focus and there is nothing more to undo or redo, the focus goes to the app. It was lost before, and the keys of the app (Redo among them) did nothing until the app was pressed again.

### Changed: an SVG that moves has `<animate>` in it, not CSS

- `toAnimatedSVG` and **Save as SVG** write the motions as `<animate>`, `<animateTransform>` and `<set>`, no longer as CSS `@keyframes`. The SVG moves as before, and still stands still for a person who asked for less motion. The ids of the shapes are no longer in its CSS, and the motions of several SVGs in one page no longer get mixed up when their shapes have the same ids.
- Code that cleans these SVGs has to let these elements through; many cleaners take them out, and the drawing stands still then. See [Receiving drawings](docs/receiving-drawings.md#svg-of-toanimatedsvg).

### Changed: the browser makes the SVG

- `drawing.toSVG` and `toAnimatedSVG` make the SVG with the DOM and `XMLSerializer` of the browser. The picture is the same, but the text is written a little differently (`&lt;` and not `&#60;`, `<svg/>` and not `<svg></svg>`), and can differ between browsers. Compare `drawing.toJSON()`, not the SVG, to see whether a drawing has changed.
- With `theme: "auto"`, the classes are made of the color in the other theme (`p2d-dark-stroke-ffffff`).

## [0.0.36] - 2026-12-31

### Changed: many shapes are moved and selected faster

- The path data of a shape is no longer read again each time the shape is moved. Dragging many shapes, the first press on a drawing with many shapes and `drawing.selection.bounds` take less time.

## [0.0.35] - 2026-12-30

### Changed: many shapes are changed at once much faster

- `drawing.update` with many shapes, and dragging many shapes, take a time that grows with the number of shapes, no longer with its square. With 3000 shapes, loading them went from 4.0 s to 0.4 s, and a short drag of all of them from 4.7 s to 0.5 s (in Chromium, on a computer without a GPU). The part eraser is faster with many shapes too.

## [0.0.34] - 2026-12-30

### Fixed: Play repeated a motion that is set to play once

- `path2draw/ui`: **Play** now plays each motion as often as its **Repeat** says. With **Once** for all of them the drawing plays once and stops by itself; with a motion on **Loop** or **Back & forth** it goes on until **Stop**, and those on **Once** stay at their end. Before, Play started the whole drawing again and again. To have that in your own page, call `animate(app.drawing).play({ loop: true })`.

## [0.0.33] - 2026-12-30

### Added: shapes and texts that are drawn as if by a pen

- `motion: { type: "draw", duration: 2 }` is a new kind of motion of `path2draw/animate`, on the canvas and in the SVG of `toAnimatedSVG`. A line grows from its start to its end, and then its fill comes into sight from left to right. A text comes into sight from left to right, line by line, and so does an image.
- A group with this motion is drawn one shape after the other, from the bottom to the top, all in one `duration`: put the strokes of a letter in a group, and it is written stroke by stroke. `order: "together"` draws all of them at the same time instead.
- `path2draw/ui`: **Kind** of **Motion** has the choice **Draw** (`Labels.motionDraw`), and for a group **Order**: **One by one** or **Together** (`drawOrder`, `drawInSequence`, `drawTogether`).

### Drawings can contain more

- The `type` of a `motion` and of the `groupMotions` can be `"draw"`, with an optional `order`. A version before this one refuses such a drawing with a `ValidationError`, so update the pages and servers that share drawings together.
- `drawing.toSVG` does not change with it. In the SVG of `toAnimatedSVG`, a shape that is drawn has the attribute `mask` and a `<mask>` before it, and the `<style>` has `@keyframes` with the name `p2d-draw-`, a number and the id of the shape.
- [Receiving drawings in your own code](docs/receiving-drawings.md) has the new kind and the elements.

## [0.0.32] - 2026-12-29

### Changed: nothing in the package

- The code of the package is the same as in 0.0.31. The site got one navigation bar on every page of the demo, the examples and the docs.

## [0.0.31] - 2026-12-29

### Added: variables for the motion, the states and the quiet surfaces

- `path2draw/ui`: 12 more CSS variables are part of the styling contract, for a page that has to fit the app to a design system of its own. Without them the app looks as before, with one exception below.
- The motion: `--p2d-duration-fast` (`100ms`, a control that goes to its new colors) and `--p2d-duration-medium` (`160ms`, a menu that comes in and the mark of the chosen tool that slides) set each time, and `--p2d-ease` (`ease-out`) how the motion eases. `--p2d-motion` still multiplies both times, and `0` still takes the motion away.
- The states: `--p2d-hover`, `--p2d-pressed` and `--p2d-tint` (what is chosen) are colors that came only from `--p2d-fg` and `--p2d-accent` before; `--p2d-focus` is the color of the focus ring (the accent, as before), and `--p2d-disabled` the opacity of what cannot be pressed (`0.45`).
- The quiet surfaces: `--p2d-divider` (the thin lines), `--p2d-desk` (the room around the paper) and `--p2d-scrim` (what dims the drawing behind the list of shapes on a narrow screen).
- `--p2d-row-actions: 1` keeps the buttons of every layer (hide, lock, delete) in sight with a mouse. As it comes (`0`), a row shows them under the pointer, with the focus and when it is chosen.
- Changed with it: the colors of a control and a menu that comes in now ease out (they had the `ease` of the browser), as the mark of the chosen tool already did.

### Changed: the details of a shape are in named groups

- `path2draw/ui`: in the details of a shape, what was one run of controls under the name of the shape is now three parts with a name over each: **Color** (Line or Fill, the swatches, Custom), **Width** (the widths to pick from and the exact width, on one line) and **Opacity**. A thin line sets each off from the one above, as it does the folded parts.
- The name of a part (**Color**, **Width**, **Opacity**, **Dashes and corners**, **Effects**, …) is now in the color of the text, and the name of a field in a part (**Line style**, **Shadow**, **Blur**, …) is quiet and not bold, as the names over X and Y already were. Before, both looked the same.
- The panel of the color button has the same names over its colors and its widths, with a line between the two.
- Under **Dashes and corners**, a field that goes with another choice is there only while it does something: **Dash shift** and the lengths of the dashes while the line is not solid (choose **Custom** to type lengths), **Sharpness limit** while the corners are sharp. Before, they were always there, greyed out.

### Fixed: the names in the bar of a selection ran together on a phone

- `path2draw/ui`: where the bar beside a selection puts the names under the icons (a narrow screen), the names are a size smaller and have room between them. Before, "Effects" touched "Motion" and "Duplicate".

### Added: motion, and `--p2d-motion`

- `path2draw/ui`: a button, a tool, a choice or a line of a menu now goes to its new colors in a tenth of a second when the pointer comes over it, when it is pressed and when it is chosen; a menu or a panel that opens over the drawing comes in a little slower; the chevron of a folded part turns. Before, all of it changed at once.
- The new variable `--p2d-motion` sets how long it takes, as a number: `1` as it comes, `0` for no motion, `2` for twice as slow.
- The app does not move for those who asked their device for less motion (`prefers-reduced-motion`).

### Changed: a line before Duplicate and Delete in the bar over a selection

- `path2draw/ui`: in the bar over a selection, a thin line now sets **Duplicate** and **Delete** (what is done to the whole selection) off from the buttons before them, which open something about it (**Color**, **Points**, **Effects**, …). Where the bar is narrow, as on a phone, it is as before.

### Changed: the mark of the chosen tool slides

- `path2draw/ui`: when another tool is picked, the tint of the chosen tool slides from the tool before to the new one, in the time of a menu that opens (`--p2d-motion` sets it, `0` makes it jump). It does not move for those who asked their device for less motion.

### Changed: "Draw here" is a pill with the icon of the pen

- `path2draw/ui`: the hint on an empty drawing is now a small pill in the middle of the paper, with the icon of the pen before its words. Before, it was large gray words alone. The words are still `labels.drawHere`.

### Added: the key of a tool in its menu

- `path2draw/ui`: a line of the menu of the shapes, of the erasers and of the tools that select now shows the key of its tool at its end, as **R**, **Shift+R** and **O**. Before, the key was only in the tooltip of the button. The line has `aria-keyshortcuts`; the key itself is a `<kbd class="p2d-key">` that a screen reader skips. On a touch screen the keys are left out.
- The text of a line (`textContent`) now ends with the key.

### Changed: with a mouse, a layer shows its buttons when it is pointed at

- `path2draw/ui`: in **Layers**, with a mouse, a row shows its three buttons (hide, lock, delete) while the pointer is over it, while it has the focus and while it is the chosen layer. The other rows show their names alone. A layer that is hidden or locked keeps that button in sight, as the mark of it. On a touch screen every row shows its buttons, as before.

### Changed: the widths look like the other choices of one among a few

- `path2draw/ui`: the line widths (thin, medium, thick) are now one track with the chosen width raised on it, as **Line** / **Fill** and **Once** / **Loop**. Before, they were three outlined squares, the chosen one with an accent border.

### Changed: Save is the one button filled with the accent

- `path2draw/ui`: in the app, **Save** is now filled with the accent color (`--p2d-accent`, its words in `--p2d-accent-fg`) once there is something to save. Before, it had an accent outline.
- The chosen tool now has the tint of the chosen layer and of the chosen line of a menu, with the words and the icon in the color of the other tools. Before, it was filled with the accent, so the tool in use stood out more than Save.

### Changed: Color details is now the line "Custom", with the code of the color

- `path2draw/ui`: the line under the swatches that unfolds the opacity and the numbers of a color now reads **Custom** ("カスタム" in Japanese) and shows the code of the current color at its end, as `#A5D8FF`. Before, it read **Color details** and the code showed only once it was open. The label is still `colorDetails`; a page that gives its own words keeps them.

### Changed: the Save menu says in a second line what SVG is good for

- `path2draw/ui`: "Save as SVG (sharp at any size)" is now two lines in the Save menu: "Save as SVG", and under it "sharp at any size" in the quiet color and a smaller size, without the brackets. The same holds for any name of the menu that ends with words in brackets, also one that the page gives with `labels`. The name is read aloud as it is written.

### Changed: the chosen line of a menu

- `path2draw/ui`: in the menus of the tools (**Shapes**, **Eraser**), the chosen line now has a tint, as the chosen layer has, and a check mark at its end. Before, it was filled with the accent, as heavy as the chosen tool right under it.

### Changed: one look for the titles and the folded parts of the details

- `path2draw/ui`: in the details of a shape, each part that folds (**Color details**, **Dashes and corners**, **Effects**, **Motion**, **Position & size**) is now one line as wide as the panel, with its name at the start and a chevron at the end that turns when the part opens, and a thin line sets each part off from the one above. Before, each had the small triangle of the browser before its name.
- The name of the selection above them (**Rectangle**, **3 shapes**) now looks like the title **Layers**: small, quiet capitals.

### Fixed: the last swatch alone on a second line

- `path2draw/ui`: in the details of a shape on a wide screen, the seven swatches did not fit the panel, and the one for more colors stood alone on a second line. They now stand on one line.

### Changed: sliders as wide as the panel

- `path2draw/ui`: in the details of a shape, a slider (**Opacity**, **Blur**, the colors of a picture) now has its name and its value on one line and the slider under them, as wide as the panel. Before, the name and the value stood beside the slider and left it short.
- The slider in **Color details** now shows its name, **Color opacity**. Before, only a screen reader was told what it changes.

### Changed: one look for a choice of one among a few

- `path2draw/ui`: **Line / Fill** in the colors, the **Repeat** of a motion and the method in **Convert to shapes** now look the same: one track, and the choice is a raised pill on it with a border. Before, the first was two outlined buttons with a tint, and the others filled the choice with the accent. Nothing changes in what they do or in how a screen reader reads them.

## [0.0.30] - 2026-12-27

### Fixed: a purple dot beside Color details for a color that is off

- `path2draw/ui`: with a selected shape whose line (or fill) is off, the dot beside **Color details** showed purple, the color the picker starts from, which no shape has. It now shows the mark of no color, as the swatch does.
- In **Style**, the three widths now come before the field of the exact width, in the order of the panel of the color button (three widths, then the slider).

### Changed: the list of shapes and the effects are easier to read

- `path2draw/ui`: the little picture of a row in the list of shapes is now filled by its shape. It showed the shape at the scale of the page, so a small shape was a dot and a text could not be read.
- **Effects**: the color, the blur and the offset of the shadow are shown only while the shadow is on. Off, they were an empty field and three greyed-out ones.
- On a wide screen, **Shape data (SVG path)** is set in under **Position & size**, in the quiet color while it is closed. It stood beside **Effects** and **Motion** as if it were as common. It still opens with one press.

### Changed: small things of the drawing app that were uneven

- `path2draw/ui`: each line of the Save menu has an icon, as the lines of the menus of the tools have.
- "Draw here" goes away while the first text is typed.
- **Convert to shapes**: the row "Color" is left out until the colors of the picture are found, where it was an empty row.
- On a phone on its side, where the tools have no word under their icon, **Color** has none either.
- Each tool tells its key to screen readers (`aria-keyshortcuts`), as its tooltip does ("Pen (P)").

### Changed: the tools and the panel of the styles follow the variables of the look

- `path2draw/ui`: on a wide screen, the size of a tool button now follows `--p2d-icon` and `--p2d-space`, and the width of the panel of the styles follows `--p2d-text` and `--p2d-space`. Without the variables they are as before (68 × 48px and 290px).
- A new example page, [Your own look](https://kmk2t.github.io/path2draw/examples/app-theme/): four looks to start from, a slider for each variable, and the CSS to copy.

## [0.0.29] - 2026-12-27

### Fixed: the tools of an agent in the next form of WebMCP

- `path2draw/agent`: on `window.toolManager`, `registerDrawingTools` now registers each tool in the form the draft of December 2026 takes: the description, the schemas and the hints inside `naturalLanguageProperties`, with the signal in the tool as well as in the options. Before, it gave the form of `document.modelContext`, with which a browser that has `window.toolManager` registers a tool that no agent of the browser sees, while `registered` said `"toolManager"`. On `document.modelContext` (Chrome 159) nothing changes.
- `path2draw/agent`: every tool is registered as one whose result is untrusted (`untrustedContentHint: true`; `outputTrustHint: "untrusted"` on `window.toolManager`), since the words of a drawing can be written by someone else. `DrawingToolInfo.annotations` has `untrustedContentHint`.
- `path2draw/agent`: `path2draw_export` has an `outputSchema`, which `window.toolManager` requires.
- `path2draw/agent`: `registerDrawingTools(drawing, { webMcp: false })` registers nothing with WebMCP, for a page that checks each call before it runs it: `list()` and `call()` work as before.

### Changed: the dialog asks before it throws a drawing away

- `openDrawingAppDialog`: Cancel, Escape, the back gesture and a click outside now ask "Discard this drawing?" before they close a drawing that changed since the dialog opened, with **Keep drawing** (which has the focus) and **Discard**. Escape or a click beside the question keeps the drawing. Before, they closed at once unless the page gave `confirmCancel`. A dialog that opens with a `storageKey` asks too, and Cancel still puts back what was saved before.
- A page that gives `confirmCancel` is asked as before, and the dialog shows no question of its own. `confirmCancel: false` closes without asking, as before this change. Aborting `signal` never asks.
- New labels for the question: `discardQuestion`, `keepDrawing` and `discard`.

### Added: six variables for the size and the mood of the app

- `path2draw/ui`: the page can now set `--p2d-space` (the unit of all spacing, `4px`), `--p2d-text` (the size of the text, `0.8125rem`), `--p2d-icon` (the size of an icon, `22px`), `--p2d-weight` (the weight of bold words, `600`), `--p2d-shadow` (how strong the shadows are, `1`; `0` for none) and `--p2d-danger` (the color of an error) on the container, beside the eleven variables that were there. `--p2d-radius` now also rounds the small and the large corners (0.4, 0.6 and 1.4 times it), so `0px` makes every corner square.
- Without these variables the app looks as before, within 2px: its spacing, text sizes and corners that were between two steps moved to the nearest one (text of 12.8px to 13px, corners of 7px to 6px, the bars 2px lower).
- `--p2d-gap` is still the room between controls; it now takes the value of `--p2d-space` when it is not set.

### Changed: the list of shapes no longer covers what is selected

- `path2draw/ui`: on an infinite canvas 640px or wider, the list of shapes opens over the drawing. When it would cover the selected shapes, the view now scrolls until they are beside it, and scrolls back when the list closes. If you scroll or zoom while it is open, the view stays where you put it. A shape wider than the room beside the list keeps its left edge in view.
- The bar beside the selected shapes, where it needs two rows on a narrow phone, has the same number of buttons in each (four and three), not six and one alone. The buttons stay 44px.

### Changed: one look for the parts of the drawing app

- `path2draw/ui`: the icons and words of **Shapes** and **Eraser** are on the line of the other tools. They were about 2px higher.
- The bar beside the selected shapes, the panel of the colors, the menus and the notice have the faint line and the soft shadow of the bars at the top and the bottom. They had a dark border, and some had no shadow.
- **Line** and **Fill** in the panel of the colors have a border, as in **Style**, and the chosen one has the border of the accent color.
- Tools, colors, widths, the lines of a menu and the tabs of the settings turn darker while they are pressed, so that a finger sees the press. Only buttons showed it before.
- The API and the `--p2d-*` variables are the same.

## [0.0.28] - 2026-12-26

### Changed: drawings with many shapes stay quick

- `path2draw` and `path2draw/ui`: from about a hundred lines of the pen on, the shapes that stay as they are are kept in pictures (canvases off the screen, each the size of the canvas), and a redraw paints only what changed. Drawing, moving one shape, panning and zooming in a drawing of 1000 lines, which took about 70 ms a frame in our measurements, now keep 60 frames per second. A smaller drawing is drawn as before, and the pictures take no memory. The API, the saved data and the exports do not change.
- In such a drawing, the shapes are shown scaled while the zoom changes and are sharp again 0.15 seconds after it rests, and after a pan they can be up to half a pixel of the screen from their place. Moving many shapes at once and playing motions still paint every shape that moves.
- `path2draw/ui`: a press on the canvas no longer looks through the whole list of shapes on each move of the pointer.

## [0.0.27] - 2026-12-26

### Added: line up the selected shapes

- `path2draw/ui`: with two or more shapes or groups selected, **Align** ("整列" in Japanese) beside them opens a small panel with eight buttons: left, center, right, top, middle and bottom, and equal gaps across and down (for three or more). The panel stays open for the next one. With nothing or one shape selected, nothing changes.
- `path2draw`: `alignShapes(drawing, ids, "left")` does the same from code, as one step of Undo. The edges are those that are seen, with the width of the line in them. A group moves as one, hidden and locked shapes stay, and shapes already in place add no step. A page that does not import it does not load it.
- `Labels` has nine new words for the buttons: `align`, `alignLeft`, `alignCenter`, `alignRight`, `alignTop`, `alignMiddle`, `alignBottom`, `spaceHorizontally` and `spaceVertically`. `labels` takes your own words for them.

### Documentation

- [Questions and help](docs/faq.md#build) shows the Rollup setting that puts the drawing app into one file.

## [0.0.26] - 2026-12-25

### Changed: the colors and widths of selected shapes are in Style only

- `path2draw/ui`: while shapes are selected, **Color** beside them and the color button of the tools open **Style** instead of a small panel. Style has, from the top, the colors (**Line** or **Fill**, None, the colors and your own), the width, the opacity and the dashes. A color still takes the same number of presses.
- The two rows of colors in Style are replaced by the round color buttons. **The field to type a CSS color name, such as `rebeccapurple`, is gone**: the color picker and the HEX, RGB and HSL fields stay. None no longer gives the old color back when you turn it off: press a color again.
- With text or images selected together with shapes that have a line, Style has the line color and the width too, and they change only the shapes with a line.
- The button **Opacity, dashes and more** is gone. The label `moreStyles` stays in the types, and is not shown.
- **Opacity and values** under the colors is now **Color details** ("色の詳細" in Japanese), to tell it from **Opacity** of the whole shape.
- With nothing selected, in an app without the Style panel (`layers: false` or `inspector: false`), and in the row above the tools with `paintPopover: false`, nothing changes. The names of the options and labels are the same.

## [0.0.25] - 2026-12-25

### Changed: Erase everything is now New page, on top of the drawing app

- `path2draw/ui`: the button is beside Redo again, always in view, so it takes one press. It is no longer the last item of the menu of the erasers, and an app with one eraser has no menu for it.
- It is named **New page** ("新しいページ" in Japanese) and has a page with a plus as its icon. The notice after it says "Started a new page" ("新しいページにしました"). The paper keeps its size and background, and the tool and the color stay as they are.
- The names of the options and labels are the same: `clear`, `confirmClear`, `Labels.clear` and `Labels.cleared`. If you give your own words for them, they are used as before.
- After a press of it with the keyboard, the focus goes to the app, so that Ctrl or ⌘ + Z brings the drawing back.
- With `animate`, the bar on top of an app narrower than 440px has less space between its buttons, so that it stays in one row. In an app narrower than 354px the buttons are also narrower than 44px, only as much as the row needs and never under 24px.

## [0.0.24] - 2026-12-25

### Added: a JSON Schema of saved drawings

- `import { drawingSchema } from "path2draw/schema/drawing/v2"` is a JSON Schema (draft 2020-12) of the drawings with `schema: 2`, to check them without a canvas, on a server too. Saved data and `draw` do not change.
- [The format of a saved drawing](docs/format.md) says what is in a drawing, which two rules the schema cannot say, and how the number in the path goes up.

## [0.0.23] - 2026-12-25

### Drawings can contain more

- A shape can have `groupMotions`: the motions of the groups it is in, by the id of the group. It is optional, and only there when a group moves. Version 0.0.22 and earlier refuse a drawing that has one, so update the pages and servers that share drawings together.
- `drawing.toSVG` does not change with it. In the SVG of `toAnimatedSVG`, the `<g>` of a group can have the attribute `style`, and the `<style>` has `@keyframes` with the name `p2d-group-motion-` and a number.
- [Receiving drawings in your own code](docs/receiving-drawings.md) has the new field.

### Added: groups move

- `drawing.update([{ id: group, motion }])` gives a group a motion, and `motion: null` takes it away, each as one undo step. It was a `TypeError` before. The group moves as one: it turns and grows around its middle, and fades as one picture. The motions of the shapes and groups inside it go on.
- `animate` and `toAnimatedSVG` of `path2draw/animate` play the motions of groups too.
- The motion stays with the group when it is copied or put in another group, when one shape of it is left, when a line of it is erased in two, and when an image of it is made into shapes. Undoing the group takes it away.
- `path2draw/ui`: with `animate`, **Motion** beside the selection and the part **Motion** of the details are there for one whole group too, and give the group its motion. **Preview** plays the motion of the group alone, and **Remove** leaves the motions of the shapes in it. A shape that is the only one left in a group that moves shows the motion of the group.

### Changed: on phones, the layers and the settings of a shape are two sheets

- `path2draw/ui`: in an app narrower than 640px, or low and wide, the sheet of the list of shapes has only the list. The settings of the selected shapes are a sheet of their own with the tabs **Style**, **Effects**, **Motion** (with `animate`) and **Position**. **Effects** and **Motion** beside the selected shapes open their tab, **Opacity, dashes and more** opens **Style**, and so does **Settings of the selection**, a new button under the list.
- The drawing is not dimmed behind the settings, and moves out of the way while the sheet would cover the selected shapes. It goes back when the sheet closes, and nothing is saved or added to Undo.
- Both sheets are as high as what is in them, up to the height they had.
- The column beside the canvas of a wide app is as it was.
- New words in `Labels`: `selectionSettings`, `styleTab` and `positionTab`.

## [0.0.22] - 2026-12-24

### Added: Motion beside the selected shape

- `path2draw/ui`: with `animate`, **Motion** is a button beside one selected shape, text or image. It opens the list of shapes and the details with their part **Motion** unfolded and the focus on **Kind**, and closing them brings the focus back to the button. The button is not there without `animate`, with `layers: false` or `inspector: false`, or while several shapes are selected.
- With `animate`, the bar beside the selection has one button more, so on narrow screens it can take a second row.

### Fixed: in Safari, the focus goes back to the button that opened the list of shapes

- After pressing a button in the list that a button beside the selected shapes opened, closing the list gave the focus to the button of the list instead.
- After **Preview** or **Remove** of **Motion** was pressed, Escape did not close the list.

### Documentation

- Guides for [shapes in code](docs/shapes-in-code.md), [keys, undo and redo](docs/keys-and-undo.md), [saving](docs/saving.md), [export](docs/export.md), [errors](docs/errors.md), [phones and tablets](docs/touch-screens.md), [accessibility](docs/accessibility.md) and [AI agent tools through WebMCP](docs/agent.md).
- The example pages with nothing to look at moved into these guides; their old addresses lead there.

## [0.0.21] - 2026-12-24

### Added: Effects beside the selected shapes

- `path2draw/ui`: **Effects** is a button beside the selected shapes, texts and images. It opens the list of shapes and the details with their part **Effects** unfolded and the focus on its first control, and closing them brings the focus back to the button. The button is not there with `layers: false` or `inspector: false`.
- The bar beside the selection has one button more, so on narrow screens it can take a second row (at 320px when a text is selected).

### Fixed: a button beside the selected shapes stays under the pointer

- Pressing **Edit text** again while typing could do nothing but close the field: the bar moved with the new width of the text before the click arrived. It now stays put until the press ends.

### Documentation

- The README shows how to give shapes a shadow or a blur and images color filters, in the drawing app and in code.

## [0.0.20] - 2026-12-24

### Added: Play and Motion in the drawing app

- `path2draw/ui`: `mountDrawingApp(element, { animate })`, with `animate` of `path2draw/animate`, lets the people who draw give their shapes a motion. The details of one selected shape have a part **Motion**: its **Kind** (Move, Rotate, Scale, Fade or Blink), its amount, **Duration**, **Delay** and **Repeat**, each change one step of Undo, **Preview** and **Remove**.
- **Play** on top plays the whole drawing again and again and becomes **Stop**; Escape stops it too. The tools and the details are disabled while it plays.
- **Save as SVG**, and `svg` of `openDrawingAppDialog`, are an SVG that moves when a shape has a motion. The PNG is the drawing at rest.
- Without `animate`, the app shows and does nothing new.
- `Labels` has 21 new texts: `play`, `stop`, `motion`, `motionKind`, `motionMove`, `motionRotate`, `motionScale`, `motionFade`, `motionBlink`, `motionTurns`, `motionTimes`, `fadeIn`, `fadeOut`, `motionDuration`, `motionDelay`, `motionRepeat`, `repeatOnce`, `repeatLoop`, `repeatAlternate`, `previewMotion` and `removeMotion`.
- Try it in the example [Give shapes a motion](https://kmk2t.github.io/path2draw/examples/app-animate/).

### Fixed: the drawing app keeps its place

- The focus on a choice in the details that was scrolled out of sight (such as the line ends) scrolled the box around the app.
- The list of shapes and the details go back to where they were scrolled to when `app.disabled` is false again.

## [0.0.19] - 2026-12-24

### Drawings can contain more

- The style of a shape can have `shadowColor`, `shadowBlur`, `shadowOffsetX`, `shadowOffsetY` and `blur`, and an image can have `grayscale`, `sepia`, `brightness` and `contrast`. All are optional. Your code can write them, and so can the drawing app (see below). Version 0.0.18 and earlier refuse a drawing that has one, so update the pages and servers that share drawings together.
- `drawing.toSVG` has new elements for them, only when a shape has an effect: `<filter>` with `<feColorMatrix>`, `<feGaussianBlur>`, `<feOffset>`, `<feFlood>` and `<feComposite>`, and a `<g>` with the attribute `filter` around the shape.
- A shape can have a `motion` (`type`, `duration`, `delay`, `repeat`, and `x` and `y`, `turns`, `scale` or `to`). It is optional, and only your code writes it so far. Version 0.0.18 and earlier refuse a drawing that has one. `drawing.toSVG` does not change with it; the new `toAnimatedSVG` adds a `<style>` and a `<g>` with the attribute `style`.
- [Receiving drawings in your own code](docs/receiving-drawings.md) lists the fields, elements and attributes.

### Added: Effects in the drawing app

- `path2draw/ui`: the details of the selected shapes have a part **Effects**, without an option. **Shadow** gives a shape a shadow with a color, a blur and an offset, and **Blur** makes the shape soft; with several shapes selected, they change all of them in one step of Undo. One selected image also has **Grayscale**, **Sepia**, **Brightness** and **Contrast**. **Reset effects** takes all of them away.
- `Labels` has nine new texts: `effects`, `shadow`, `shadowOn`, `blur`, `grayscale`, `sepia`, `brightness`, `contrast` and `resetEffects`.

### Added: Points and Edit text beside the selected shape

- `path2draw/ui`: the bar of one selected shape has **Points**, which shows its points on the canvas and stays pressed until another press or Escape. The bar of one selected text has **Edit text**, which opens the field where its words are typed. The second press on a shape, Enter and A do the same as before.
- They need the select tool: an app with `tools: ["move", "edit"]` does not get them.
- `Labels` has two new texts: `shapePoints` and `editText`.

### Added: the angle of a shape

- `path2draw/ui`: **Position & size** in the details has the field **Angle**: how far the selected shape, text or image is turned, in degrees clockwise. A number turns it about the center of its frame to that angle, in one step of Undo, so a shape can be turned with the keyboard alone, and 0 puts it upright again.
- `Labels` has a new text: `angle`.

### Changed: the Save menu copies and shares

- `path2draw/ui`: the Save menu starts with **Copy image**, which puts the drawing on the clipboard as a PNG, and **Share…**, which opens the share sheet of the device with the PNG. **Your app gets two new items without a change of code**, where the browser can do them; pass `export: ["png", "svg"]` to have the menu of before.
- `export` takes `"copy"` and `"share"` too, in the order you like: `export: ["copy"]` is one button that copies. `onExport` still gets only the files of **Save as PNG image** and **Save as SVG**.
- **Breaking**, for types only: the list of `export` can hold `"copy"` and `"share"`, so `DrawingAppOptions["export"]` is wider. Code that passes a value is not affected. Code that reads that type as a list of file formats (`"png"` and `"svg"`), such as a `switch` over all its items or a function that takes them, no longer compiles: use `ExportedFile["format"]` for the formats.
- A notice says when the image is copied, and when it could not be copied or shared. `Labels` has five new texts: `copyImage`, `share`, `copied`, `copyFailed` and `shareFailed`.

### Added: shapes that move (`path2draw/animate`)

- `drawing.update([{ id, motion: { type: "rotate", turns: 1, duration: 4, repeat: "loop" } }])` gives a shape a motion: `"move"`, `"rotate"`, `"scale"`, `"fade"` or `"blink"`, once, again and again, or there and back. It is saved, undone and sent through `path2draw/room` with the shape, and `motion: null` takes it away.
- `animate(drawing)` of the new entry `path2draw/animate` plays the motions on the canvas: `play({ loop: true })`, `stop()`, `playing` and `duration`. It changes no shape and no undo history. The tools do nothing while it plays.
- `toAnimatedSVG(drawing)` exports the drawing as one SVG that moves by itself, also as an `<img>`. It stands still for a person who asked for less motion.
- Nothing plays until you call `play()`. `toSVG`, `toBlob` and the drawing app show the shapes at rest.
- A page that does not import `path2draw/animate` gets only the check of the motion and the place where the player draws (about 0.5 kB, gzipped). `animate` and `toAnimatedSVG` add about 2 kB to a page with the pen and the eraser.
- Try it in the example [Shapes that move](https://kmk2t.github.io/path2draw/examples/animate/).

### Added: shadows, blur and image colors

- `drawing.update([{ id, style: { shadowColor: "rgba(0, 0, 0, 0.4)", shadowBlur: 12, shadowOffsetY: 6 } }])` gives a shape a shadow, and `blur` makes the shape itself soft. A shape has one shadow, of its fill, line, words or picture together. The lengths are in drawing units, whatever the `transform` of the shape.
- `drawing.update([{ id, image: { ...shape.image, grayscale: 1 } }])` adjusts the colors of a picture, as the filter functions of CSS with the same names do. Its `src` stays as it is, so the colors can be put back at any time.
- The canvas, `toBlob` and `toSVG` show them alike. A shape is still hit where it is without its shadow and blur, and the frame around the selected shapes does not include them. On an infinite canvas, the exports leave room for them.
- A page with the pen and the eraser gets about 1.4 kB larger (gzipped), to 29.2 kB.
- In the app of `path2draw/ui`, the small pictures of the layers do not show effects, and **Convert to shapes** starts from the picture as it is in the file.
- Try it in the example [Shadows, blur and image colors](https://kmk2t.github.io/path2draw/examples/effects/).

### Fixed

- `path2draw/ui`: on an infinite canvas in Chrome, the details of a shape with several parts open went on past the end of their panel and did not scroll.

## [0.0.18] - 2026-12-24

### Changed: the app converts images to shapes without an option

- `path2draw/ui`: `mountDrawingApp` and `openDrawingAppDialog` now have **Convert to shapes** by default. **Your app gets a new button without a change of code**: it shows in the bar beside a selected image. Pass `trace: false` to leave it out.
- The panel and the tracing load when the button is pressed, as separate files next to the app (about 23 kB, gzipped); the app itself does not get larger. When they cannot be loaded, the app says so, and the next press tries again. `Labels` has a new text for it (`convertNotLoaded`).
- If your build puts everything into one HTML file, turn code splitting off so that they are in it, or pass `trace: false`.
- `trace: traceImage` works as before, but loads the tracing with the page. Remove it to load the page faster.
- **Breaking**, for types only: `trace` also takes `true` and `false`, so `DrawingAppOptions["trace"]` is no longer only a function. Code that uses it as the type of a function needs `Exclude<DrawingAppOptions["trace"], boolean | undefined>`.

### Added: tracing a drawing into line art, and a photo

- `path2draw/trace`: `traceImage(image, { method })` takes `"areas"` (as before, and the default), `"lineart"` and `"photo"` (all of the picture, in 8 colors unless `colors` says otherwise).
- `"lineart"` takes a drawing in pens or crayons off the paper, also in a photo with shadows: what is colored in becomes an area of one color without the gaps between the strokes, and thin lines become strokes, whose width and points you can change. It finds up to 6 colors, black included, unless `colors` says otherwise. Each drawing on the sheet is a group of its own.

### Added: cutting a drawing out of a photo of paper

- `path2draw/trace`: `traceImage(image, { method: "cutout" })` gives images instead of outlines: the pixels of the photo, with the paper, its shadows and folds, and the desk beside the sheet made clear. It suits a drawing in crayons or colored pencils, whose texture the outlines lose, and light colors such as yellow are kept. Each drawing on the sheet (a character, a word) is one image, at most 8, the largest first, with no group.
- The images are WebP, or PNG of at most 1024 pixels on the longer side in a browser that makes no WebP. Each has a `transform` that puts it where it is in the picture: to place the result elsewhere, add to it rather than replacing it. `colors` and `detail` are not used.

### Changed: Convert to shapes starts with line art, and has a choice of methods and colors

- `path2draw/ui`: the panel of **Convert to shapes** has three methods: **Line art**, **Cutout** and **Photo**. **It now opens with line art in up to 6 colors**; before, it made filled areas in black and white, which the panel no longer has (`traceImage` still does, as its default).
- The panel shows the colors it found. Press one to change it in the preview and in the shapes; the image is not traced again for that.
- A function of your own in `trace` gets `method` too, and `colors` is 6 at first, not 2.
- `Labels` has new texts: `traceMethod`, `traceLineart`, `traceCutout`, `tracePhoto` and `imageCount`. `blackAndWhite` is not shown any more.

### Changed: one value for each color of a traced image

- `path2draw/trace`: all areas of one color that `traceImage` gives have the same color value. Before, each had the average of its own pixels, so the areas of one pen differed a little.
- No shape has a path longer than 60,000 characters: a very detailed one is traced more coarsely, or comes as a few shapes that look like one.

### Fixed: no shapes from a photo of paper on a desk

- `path2draw/trace`: `traceImage(image, { colors })` with 3 colors or more could give no shapes at all, without an error, for a photo with a dark desk around the paper. It now gives the areas of each color, as it does for paper that fills the picture. The desk and the shadows are traced too; `method: "lineart"` or `"cutout"` leaves them out.

### Fixed: a thin streak across a traced picture or next to a drawn line

- `path2draw/trace`: `traceImage` could draw a hair-thin streak across the paper, from one shape far into the picture, where a few points of an outline lie almost in one place. Trace the image again to get rid of it in shapes that you already have.
- The pen fits its lines with the same curves, so a very short bend of a new line can be a little different, and no longer shoots out to one side. Saved drawings are not changed.

## [0.0.17] - 2026-12-23

### Fixed: a tab with an old drawing removed the new shapes of another tab

- `path2draw/ui`: with `storageKey`, a page that you come back to with the Back button takes in what another tab saved in the meantime. Before, in Firefox, it still showed the old drawing, and the next line you drew there saved that one: the new shapes were gone in both tabs.
- Before it saves, the app takes in a drawing under the key that it has not seen yet, so two tabs that draw within the same 300 ms keep the shapes of both.
- Cancel of `openDrawingAppDialog` also puts back what another tab saved while the page with the dialog was left and came back.
- A tab that still runs version 0.0.15 or older does not do this: a line drawn there can still remove the new shapes. Reload it.

## [0.0.16] - 2026-12-23

### Added: a handle that rotates the selected shapes

- The frame of `moveTool` has a round handle above it, by default. Drag it to rotate the selected shapes around the center of the frame, with Shift in steps of 15 degrees; Escape during the drag puts them back. It is one undo step, and only the `transform` of the shapes changes. The Select and Move tools of the app of `path2draw/ui` have it too.
- `moveTool({ rotate: false })` leaves it out, as does `frame: false`.
- `path2draw/ui`: the bar of the selected shapes stays clear of the handle, so above a shape it is 28 pixels higher than before.

### Changed: a drawing open in two tabs stays the same in both

- `path2draw/ui`: with `storageKey`, the app takes in the drawing that another tab saves under the same key: it shows the new shapes and removes those that are gone. Before, the tab that drew last replaced the drawing of the other one. Taking it in is no step of Undo and does not call `onChange`; shapes you changed and that are not saved yet stay.
- When another tab saves a drawing that cannot be read here, the app goes on with its own and does not write over the saved one.
- Cancel of `openDrawingAppDialog` puts back what another tab saved while the dialog was open, not the older drawing from when it opened.
- To draw in two tabs at the same time, use `path2draw/room`.

### Changed: limits on what a room keeps of the others

- `path2draw/room`: a room keeps at most 64 members, the first ones it hears of. It does not show one more, but still writes their `"edit"` and answers their `"join"`. Once a `"leave"` or `join()` has made room, a member is kept from their next message on.
- `path2draw/room`: of each member, a room reads the first 1000 ids of `selected` and the first 100 shapes of `editing`.
- The limits keep down the cost of showing the others. They do not protect against someone who poses as another or disturbs the room: do that on the server.

## [0.0.15] - 2026-12-23

### Fixed: a saved drawing that cannot be read was lost

- `path2draw/ui`: when the drawing under `storageKey` cannot be read (a newer version saved it, or the text is broken), the app still starts blank, but it no longer writes over the saved drawing or removes it. The version that can read it opens it again. Before, the next change replaced it.
- A notice under the canvas says so at the start. Until the page removes the key, new changes are not saved under it, and the notice of a drawing that could not be saved says that too. `onChange` and the result of `openDrawingAppDialog` stay the same.
- `Labels` has a new text for it (`openFailed`).

### Changed: Cancel of the dialog puts the saved drawing back

- `path2draw/ui`: when `openDrawingAppDialog` with `storageKey` resolves with `null` (Cancel, Escape, the back gesture, a click outside, or `signal`), what was saved under the key when the dialog opened is put back. Before, the cancelled changes stayed saved and came back the next time. While the dialog is open, the drawing is still saved, and "Done" keeps it.

### Fixed: a copy of a thick line past the end of the paper

- `path2draw/ui`: Duplicate turns the other way at the right and bottom of the paper also for a thick line with sharp corners. Before, on a paper shown large, the copy could go on past the end.

### Package

- `package.json` has `main` and `types` (for tools that do not read `exports`) and `author`.

### Fixed: a drawing or a file that could not be saved, without a word

- `path2draw/ui`: when the drawing cannot be saved under `storageKey` (`localStorage` is full, which a few photos can do, or the browser blocks it), a notice under the canvas says so. Before, nothing did, and the next visit opened an older drawing. The notice comes once, and again only after a save that worked.
- `path2draw/ui`: a notice also says when Save could not make the file, or when your `onExport` throws or rejects. Before, only the console did.
- `Labels` has two new texts for it (`saveFailed` and `saveFileFailed`).

### Docs

- `path2draw/room`: the page of `createRoom` says what a room trusts its members with, and what a server that passes the messages on has to check.
- [Receiving drawings in your own code](docs/receiving-drawings.md) lists what a drawing can contain. From now on a change of it is listed here under **Drawings can contain more**.

## [0.0.14] - 2026-12-23

### The size of a text

- `path2draw/ui`: drag with the Text tool, and the text is as high as the drag. A frame with a sample of the text shows the size while you drag. A press still opens the text field at once, now in the size that was used last.
- `path2draw/ui`: two buttons beside the text field make the text smaller and larger while you type, with the keyboard of a phone open. Hold one to go on.
- `path2draw/ui`: the bar of the selected shapes has **Size** when all of them are texts, with the same two buttons. Each press, or each hold, is one step of Undo.
- `path2draw`: `textTool({ sizeByDrag: true })` sets the size with a drag on your own page. It is `false` by default, so a drag there stays the same as a press.
- `Labels` has two new texts for it (`smallerText` and `largerText`), and `textSize` also names the button on the bar.

### Convert an image to shapes in the app

- `path2draw/ui`: with `trace: traceImage`, one selected image has a **Convert to shapes** button in the bar beside it. A panel in the place of the tools has a slider for the number of colors and one for the detail, and shows the result in the place of the image. **Convert** replaces the image with the shapes, as one group and one step of Undo; **Cancel** changes nothing. Without `trace`, nothing changes and the app does not load the tracing.
- `Labels` has ten new texts for it (`convertToShapes`, `convertToShapesCaption`, `convert`, `traceColors`, `blackAndWhite`, `colorCount`, `detail`, `converting`, `shapeCount` and `onlyBackground`).

### Fixed: the size of images and turned shapes in Position & size

- `path2draw/ui`: **W** and **H** resize an image where it is. The picture jumped to the top left of the drawing at its first size, and only its box changed. An image has no **Corner radius** any more, which broke it the same way.
- **W** and **H** of a shape turned by its `transform` are its size along its own sides, and a change keeps the turn, so the corners of a rectangle stay square instead of slanting. A turned rectangle has **Corner radius** too.

## [0.0.13] - 2026-12-23

### Text from an agent

- `path2draw/agent`: `add` of `path2draw_edit_shapes` takes `text` (`{ value, x, y, size, family }`, colored by `style.fillStyle`), so an agent can label what it draws. It is the same text shape as `textTool` makes: the person selects, moves and edits it, and undo takes it back.

### Faster pen and hit testing

- Numbers are no longer turned into strings to be rounded, and plain decimals in path data are read without a regular expression. A long pen line, pressing on shapes and dragging a group of them take less time, with the same results.

### Trace a picture into shapes

- `path2draw/trace` is a new entry. `traceImage(image)` turns a drawing on paper, taken with a phone or scanned, or a logo into filled shapes: `drawing.select(drawing.update(await traceImage(image)))`. Shadows, uneven light and specks give no shape.
- The shapes of a picture are one group, so they move, resize and are removed as one. Copy the picture with `drawing.duplicate(ids)`, and take it apart with `drawing.ungroup(ids)`.
- At most 500 shapes come back; the smallest areas share one when there are more. `detail` says how fine the result is, and `signal` stops it. It traces black and white by default; `colors` (3 to 16) traces drawings in colored pens, logos and flat illustrations, each shape in its own color, with no seams where two colors meet.

### The menus of the tools

- `path2draw/ui`: a press of a mouse or a finger on the shapes or the erasers picks the tool **and opens its menu**; another press, or the start of a line, closes it. The arrow keys and the shortcuts do not open it. This is also so for `mountToolbar`.
- The ▾ is no longer a place of its own for a mouse or a finger. It is still the button that opens the menu from the keyboard and for screen readers, with the same name and keys. A test that clicks it needs to press the tool instead.
- **Erase everything moved from beside Redo to the end of the menu of the erasers**, so it takes two presses instead of one. An app with one eraser has a menu for it too. Without an eraser it stays beside Redo, and `clear: false` still leaves it out. The notice with Undo, `confirmClear` and when it is disabled are the same.

### A new look for the drawing app

`path2draw/ui`: the picture comes first. Every control is outside a paper, which is larger at every size, and floats over an infinite canvas.

- **An infinite canvas takes the whole app**, with the controls over it. A line goes on under them, and the group of buttons at the pointer fades until you lift it. The drawing starts, and **Show everything** puts it, clear of the controls. So `(0, 0)` is no longer at the top left corner of the canvas: a test that presses the canvas at the place of a shape needs `drawing.pointOf`. With `paintPopover: false` the controls stay outside.
- The tools are in one row at the bottom, also on a wide app (they were a column on the left). On top are three groups: Undo and Redo; the zoom; Insert image, Save and Layers. A part that you turn off leaves no gap.
- **The list of shapes starts closed at every width.** The Layers button opens it; on a wide app it opens beside a paper, which is fitted into what is left, and over an infinite canvas. A test that uses the list or the details of a shape needs to press Layers first.
- **The zoom is one button** that shows the percentage, and opens **−**, **100%**, **+** and, on an infinite canvas, **Show everything**. It was a bar over the canvas. The keys and the gestures are the same.
- **The bar of the selected shapes is beside them**: above, below where there is no room above, and in the shape when it is large. It follows them when the view or the size of the app changes, and keeps clear of the controls. It was at the bottom or the top of the canvas.
- The bar has **Color**, which opens the colors and the widths next to it, at the fill of a shape that has one and else at the line. Select more is now the last button. There is no Color for an image, with `paintPopover: false` and with `colors: false`.
- The bar stays in one line on a narrow phone, whatever the font: where the words do not fit beside or under the icons, it shows the icons alone. The buttons keep their names for screen readers and their tooltips.
- While a shape is selected, the panel of the colors and the widths ends with **Opacity, dashes and more**, which opens the details of the shape in the list of shapes. Escape goes back.
- The Save menu has PNG first; `export: ["svg", "png"]` gives the order it had.
- The ▾ of a slot is a corner of its button. Its name, its menu and its keys are the same.
- The button of the colors and the widths shows the line as a dot and the fill as a square, with the word **Color**, and no longer the width (with `colors: false` it shows the width).
- `Labels` has `paintCaption`, `insertImageCaption` and `downloadCaption`, the short words on those buttons, `zoom`, and `moreStyles`, the button at the end of the panel of the colors.
- The class names inside the app changed with the layout. They are not part of the API; the `--p2d-*` variables are, and are the same.

### Groups for AI agents

- `path2draw/agent`: the shapes in `add` and `change` of `path2draw_edit_shapes` take `groups` (`[]` takes a shape out of all), so an agent can make one group of a picture it draws with several shapes, which the person then moves as one. `change` and `remove` still take the ids of shapes only.
- `path2draw/agent`: an `add` with the id of a group is refused with an issue that names the item.

### Groups in the drawing app

- `path2draw/ui`: the list of shapes shows a group as one row, closed at first, with a button (or → and ←) that shows its shapes one step in. The row selects, hides, locks, deletes and moves the whole group, each as one step of Undo, and a row moves only among the rows of the same group. **A group no longer has a row for each of its shapes until it is opened**: a test that finds them by name needs to open the group first.
- `path2draw/ui`: `Labels` has `expand` and `collapse`.
- `path2draw/ui`: the bar of the selected shapes has **Group** (two or more shapes selected) and **Ungroup** (one group selected), and the keys are Ctrl/⌘+G and Ctrl/⌘+Shift+G. The details show a selected group under the name **Group**.
- `path2draw/ui`: from a part of a group, Escape selects the next group around it instead of clearing the selection.
- `path2draw/ui`: the arrow keys, `]` and `[` move and resize the hidden and locked shapes of a selected group with it, as a drag does.
- `path2draw/ui`: `Labels` has `group` and `ungroup`.
- `path2draw/ui`: where the buttons for the selected shapes do not fit in one line, their icons are above their words.

### Plain words in the drawing app

`path2draw/ui`: the drawing app says what its controls do in plainer words.

- **The words on screen change** for an app that does not give them in `labels`. The keys of `Labels` are the same, so a word you override stays yours. If you override `shapes`, `erasers` or `eraser`, look at them again: `shapes` and `erasers` are now the words on their buttons, and the word for `eraser` is in the menu, the tooltip and what screen readers read, not on the button.
- **A test that finds elements by their text** (a button name, a title, `aria-label`) needs the new words.
- The button of the shapes is captioned with the name of the group (**Shapes**) rather than the shape picked, and the button of the erasers is captioned **Eraser**, also in an app with one eraser only. Their icons show which one is picked, and screen readers read both ("Shapes: Circle"). The buttons of the tools that select, of your own groups and of a tool with `group: undefined` keep the name of the tool; a long name wraps.

| Label              | English                                                       | Japanese                                                                    |
| ------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `rect`             | Rect → Rectangle                                              | –                                                                           |
| `ellipse`          | Ellipse → Circle                                              | 楕円 → 円                                                                   |
| `roundRect`        | Rounded → Rounded rectangle                                   | 角丸 → 角丸四角                                                             |
| `shapes`           | More shapes → Shapes                                          | ほかの図形 → 図形                                                           |
| `erasers`          | More erasers → Eraser                                         | ほかの消しゴム → 消しゴム                                                   |
| `eraser`           | Eraser → Erase whole lines                                    | 消しゴム → まるごと消す                                                     |
| `partEraser`       | Trim → Erase where you rub                                    | 部分消し → なぞった所だけ消す                                               |
| `drawHere`         | –                                                             | ここに描いてください → ここに描けます                                       |
| `customColor`      | Custom color → Another color                                  | 好きな色 → ほかの色                                                         |
| `customLineWidth`  | Custom width → Width                                          | 太さを選ぶ → 太さ                                                           |
| `clear`            | Clear → Erase everything                                      | –                                                                           |
| `cleared`          | Everything cleared → Everything erased                        | すべて消しました → 全部消しました                                           |
| `insertImage`      | –                                                             | 画像を挿入 → 画像を入れる                                                   |
| `imageFailed`      | The picture could not be added → This image could not be read | 画像を追加できませんでした → この画像は読み込めませんでした                 |
| `download`         | Download → Save                                               | 書き出し → 保存                                                             |
| `downloadSvg`      | Download as SVG → Save as SVG (sharp at any size)             | SVG で書き出す → SVG で保存（拡大してもきれい）                             |
| `downloadPng`      | Download as PNG → Save as PNG image                           | PNG で書き出す → PNG 画像で保存                                             |
| `noShapes`         | No shapes yet → Nothing drawn yet                             | まだ図形がありません → まだ何も描いていません                               |
| `resetZoom`        | Reset zoom → Back to 100%                                     | 拡大率を戻す → 100% に戻す                                                  |
| `fitAll`           | Fit everything drawn → Show everything                        | 描いたもの全部に合わせる → 全体を表示                                       |
| `mixed`            | –                                                             | 混在 → いろいろ                                                             |
| `needStrokeOrFill` | Keep line or fill → Line and fill cannot both be None         | 線か塗りのどちらかを残してください → 線と塗りの両方を「なし」にはできません |
| `styleDetails`     | Style details → Dashes and corners                            | スタイル詳細 → 線の種類・角の形                                             |
| `dash`             | Dash → Line style                                             | 破線 → 線の種類                                                             |
| `dashCustom`       | Custom → Your own                                             | カスタム → 数値で指定                                                       |
| `dashOffset`       | Dash offset → Dash shift                                      | 破線の開始位置 → 破線のずらし                                               |
| `capRound`         | –                                                             | 丸 → 丸い                                                                   |
| `capSquare`        | –                                                             | 角 → 四角                                                                   |
| `lineJoin`         | –                                                             | 線の角 → 角の形                                                             |
| `joinMiter`        | –                                                             | 尖り → とがる                                                               |
| `joinRound`        | –                                                             | 丸み → 丸い                                                                 |
| `joinBevel`        | –                                                             | 面取り → 切り落とす                                                         |
| `miterLimit`       | Miter limit → Sharpness limit                                 | 尖りの上限 → とがりの上限                                                   |
| `fillRule`         | Fill rule → Overlaps                                          | 塗りルール → 重なった所                                                     |
| `fillNonzero`      | Nonzero → Filled                                              | 標準 (nonzero) → 塗る                                                       |
| `fillEvenodd`      | Even-odd → Cut out                                            | 交互 (evenodd) → 抜く                                                       |
| `points`           | –                                                             | 頂点 → 点                                                                   |
| `closePath`        | Close path → Close the line                                   | パスを閉じる → 線を閉じる                                                   |
| `openPath`         | Open path → Open the line                                     | パスを開く → 線を開く                                                       |
| `editPoints`       | Edit on canvas → Edit points                                  | キャンバスで点を編集 → 点を編集                                             |
| `pathData`         | Path data → Shape data (SVG path)                             | パスデータ → 形のデータ（SVG パス）                                         |
| `colorDetails`     | Color details → Opacity and values                            | 色の詳細 → 不透明度・数値で指定                                             |
| `colorFormat`      | –                                                             | 色形式 → 色の書き方                                                         |
| `cancel`           | –                                                             | やめる → キャンセル                                                         |

### Groups

`path2draw`: shapes can be put in a group, and a group in another.

- `drawing.group(ids)` puts the shapes in one new group and returns its id, or `null` when there is nothing to group. `drawing.ungroup(ids)` undoes the outermost group of the shapes and returns the ids of the groups it undid. Each is one undo step.
- The id of a group stands for all its shapes in `drawing.select`, `remove`, `duplicate`, `group`, `ungroup` and `getByIds`, and in an item of `drawing.update`, which then takes `transformBy`, `style`, `hidden` and `locked`. `drawing.duplicate` of a whole group makes a new group.
- `ShapeData` has an optional `groups`: the ids of the groups the shape is in, the outermost first. `ShapeProps` takes it in `drawing.update`, and `[]` takes the shape out.
- An item of `drawing.update` takes `transformBy`, for one shape too: it moves, resizes or turns the shape from where it is, while `transform` replaces its place.
- `moveTool`, and Select and Move of the drawing app: a press selects the whole group, and a double press one level further in, down to the one shape. A frame and Shift select whole groups. Hidden and locked shapes of a group go along when the whole group is moved or resized. If something else changes a shape of the group during the drag, nothing of the group is moved. Several selected things have a box for each group, not for each shape in it, and the group around a selected part has a faint frame.
- `toSVG()` puts neighboring shapes of a group in a `<g>`.
- `path2draw/agent`: `path2draw_read_drawing` gives the `groups` of each shape.
- The warning lines of the size check are 37 kB for the pages with five and with all seven tools, and 35 kB for a page of `path2draw/agent`.
- **Note:** a saved drawing with groups needs this version or a later one: 0.0.12 and earlier refuse it with a `ValidationError`. A drawing without groups still opens in 0.0.11 and later. Everyone in a room (`path2draw/room`) needs this version: a member with an earlier one does not get the shapes of a group.

### One Select tool in the drawing app

`path2draw/ui`: the drawing app has one **Select** tool (`"select"`, key V) in place of Move and Edit, so several shapes can be selected at any time.

- A press selects the whole shape: drag it, or drag a corner to resize it in proportion. A drag from a blank place selects every shape it touches, and Shift adds a shape or takes it out.
- A double press on a shape shows its points: those of a line, the two ends of a straight line, or the 8 handles (and the radius) of a rectangle, a rounded rectangle and an ellipse. On a text it opens the text field. Enter, A and **Edit points** in the details do the same. A press on a blank place, Escape or the same button goes back to the whole shape.
- While the points show, two fingers zoom the view. With the whole shape selected they resize it, as before.
- New name `"select"` in `ToolName` and new label `select`, in English and Japanese.
- **Breaking:** an app without `tools` has `"select"` in place of `"move"` and `"edit"`, and `app.tool` reads `"select"`: code such as `if (app.tool === "move")` no longer matches. Setting `"move"` or `"edit"` (`app.tool`, or the `tool` option) still works: `"move"` means `"select"`, and `"edit"` also shows the points of the one selected shape. `app.tool = "edit"` followed by `drawing.select(["a"])` no longer shows points: select first, then set the tool. To keep the two tools, name them: `tools: ["pen", "line", "text", "rect", "roundRect", "ellipse", "eraser", "partEraser", "move", "edit"]`.
- `moveTool` and `editTool` do not change, nor does an app whose `tools` has `"move"` and `"edit"`.

### Duplicate shapes

- `path2draw`: `drawing.duplicate(ids, { offset })` adds a copy of each shape just above them, as one undo step, and returns the new ids. `offset` is in drawing units, `{ x: 16, y: 16 }` by default. To select the copies: `drawing.select(drawing.duplicate(drawing.selection.ids))`.
- `path2draw/ui`: while something is selected with `select`, `move` or `edit`, a bar at the bottom of the canvas has **Duplicate** and **Delete**, so a phone needs no keyboard for either. The bar goes to the top when the selection would be under it, and is away while the canvas is pressed. An app with none of the three tools has no bar.
- `path2draw/ui`: Duplicate, or Ctrl/⌘ + D, puts the copy 16px to the right and down, or on the other side where the paper ends, and selects it. With nothing selected the browser keeps the key.
- New labels `duplicate` and `selectionActions`, in English and Japanese.
- A copy of an image keeps its own picture data, so the saved drawing grows by that much.
- The warning line of the size check of `path2draw/ui` is 90 kB.

### Pick several shapes one by one

- `path2draw/ui`: the bar of the selected shapes has a **Select more** button that stays pressed. While it is on, a press with `select` or `move` adds a shape to the selection or takes it out, as with Shift, so a phone can do it too. A press on a blank place then keeps the selection, and a drag from there adds the shapes it touches; a drag from a selected shape moves them all. It goes off when nothing is selected, with another tool, and when the points of a shape show; turning it on ends the editing of points.
- `moveTool`, and Select and Move of the drawing app: while two or more shapes are selected, each of them has a thin solid box of its own, inside the dashed frame around them all, in the color of `frame`. `frame: false` draws neither.
- New label `addToSelection`, in English and Japanese.

### Other changes

- `textTool`, and `editTool` on a page that also has `textTool`: the place where you type stays in sight. When the keyboard of a phone would cover it, or a long line leaves the canvas, the canvas is shifted while the text field is open and goes back when it ends. The view of the drawing does not change, and `onChange` is not called for it.

### Fixed

- `path2draw/ui`: with only one of `width` and `height`, `app.drawing.tool` is the tool that was set, not a copy of it without its parts.
- `path2draw/ui`: after you press on the canvas, the arrow keys move the selected shapes again, also when a button of the app had the focus.
- `path2draw/ui`: the hint of an empty drawing stays in the middle of the part of the paper that shows, so a paper larger than a phone screen no longer cuts it off.
- `path2draw/ui`: in a disabled app, the list of shapes and the details under it scroll as one panel that the keyboard reaches.
- `path2draw/ui`: with `shortcuts: "window"`, PageUp, PageDown and Home scroll the page while the focus is not in the app.
- `path2draw/ui`: the list of shapes of an infinite canvas works out the box around the drawing again only when a shape changes.
- `path2draw/agent`: a shape that `path2draw_edit_shapes` adds with only some of `style` takes the rest from the pen the person draws with (a `strokeStyle` alone is no longer a line 1 unit wide). A style with a `fillStyle` and no `strokeStyle` is still a fill with no line.
- `path2draw`: `toSVG()` leaves out every character XML 1.0 cannot hold, also U+FFFE, U+FFFF and unpaired surrogates.
- `path2draw`: no more "shown at NaNxNaN" warning for a canvas that was taken out of the page.
- `path2draw/room`: once the drawing is destroyed, the room takes nothing and sends nothing, but the `"leave"` of `room.destroy()`.

## [0.0.12] - 2026-12-22

### Image shapes

`path2draw`: a shape can be a placed picture: a PNG, JPEG, WebP or GIF kept in the drawing as a `data:` URL, drawn stretched to a box.

- `ShapeData` has an optional `image`: `{ src, width, height }` (the new type `ShapeImage`), and `ShapeProps` takes it in `drawing.update` as it takes `text`. `src` is a base64 `data:image/png|jpeg|webp|gif` URL; any other value (a URL that would be fetched, an SVG image, a `data:` URL that is not base64) is a `ValidationError`, so a drawing never loads anything over the network. Its path data `d` is its box (`M0 0H<width>V<height>H0Z`), which is what is hit, selected and moved. An image has no fill and no outline; `style.globalAlpha` is its opacity. A shape is a text or an image, not both.
- `toSVG()` embeds the picture as an `<image href="data:…">`. `toBlob()` waits for each picture to decode, then draws it. If a picture cannot be decoded, `toBlob()` still exports the rest of the drawing.
- The erasers remove an image whole, also with `part: true`. Images have no handles: they are moved, and two fingers resize them.
- `imageShape(source, drawing)` makes the shape to put in from a `File`, a `Blob` or a picture that is already loaded (an `<img>`, a canvas, an `ImageBitmap`): `drawing.update([await imageShape(file, drawing)])`. It decodes the picture in the browser, scales it down to at most 2048 px on its longer side (a larger picture is never kept whole; a smaller one is never enlarged), writes a PNG if any pixel is transparent and a JPEG (quality 0.92) if not, and gives the box as large as fits the drawing (the whole sheet, or the part in view of an infinite canvas), centered. An SVG file is turned into pixels first, and the first frame of a GIF is taken. A file the browser cannot decode is an `Error`, and a wrong kind of argument is a `TypeError`. Nothing is sent over the network.
- `path2draw/ui`: the drawing app has an **Insert image** button (left of Download; its file picker offers the photos, or the camera, on a phone), and takes a picture that is pasted (Ctrl/⌘ + V while the focus is in the app) or dropped on the app. The picture is made by `imageShape`, put in as one step of Undo, and selected; if the tool in use does not select (the pen), the app switches to Move so the picture can be moved at once. A picked or dropped file that is not a picture, or that cannot be decoded, adds nothing and shows a notice. The option `insertImage: false` leaves out the button, the paste and the drop. New labels `insertImage`, `imageFailed` and `image` (the name of a picture in the list of shapes, which also shows its small picture), in English and Japanese. `mountDrawingApp` is about 1 kB of gzip bigger, and the warning line of the size check of `path2draw/ui` is 80 kB.
- `path2draw/agent`: `path2draw_read_drawing` gives an image shape's size (`image: { width, height }`) and its box as the bounds, never its data.
- `path2draw/room`: an image someone else is moving is drawn while they move it.

If a picture finishes loading while you draw a stroke, the app places it after the stroke ends. Try placing, moving and erasing a picture in the [Images example](https://kmk2t.github.io/path2draw/examples/images/).

**Note:** drawings that contain images require 0.0.12 or later, even though 0.0.11 can read other `schema: 2` drawings. The base64 image data in `toJSON()` is about a third larger than the encoded image bytes.

### The package is smaller

- The package ships minified JavaScript. Its tarball is about 146 kB, down from 189 kB in 0.0.11. Exported functions keep their names (`draw.name` is still `"draw"`).
- Internal simplifications save about 0.7 kB gzip in the quick-start bundle compared with the same image support before minification. The final quick-start bundle is about 25.8 kB gzip.

## [0.0.11] - 2026-12-21

### `draw` without a size is an infinite canvas (Breaking)

`path2draw`: `draw(canvas)` without `width` and `height` now makes an infinite canvas instead of a sheet of the canvas's CSS size. With `width` and `height`, the drawing is a sheet of that size, as before.

- It has no edges: the wheel, two fingers and `changeCanvas({ scrollBy })` scroll it any distance in every direction, also to negative coordinates, and it zooms from 0.1 (10%) to `maxZoom`.
- It starts with `(0, 0)` at the top left of the canvas, at one drawing unit per CSS pixel. A resized canvas shows more or less of the drawing at the same scale, instead of stretching it, and the canvas can have any aspect ratio. `changeCanvas({ reset: true })` goes back to the start.
- `drawing.width` and `drawing.height` are `Infinity`.
- `toSVG()` and `toBlob()` give what is drawn: the box around the shapes that are not hidden, with 16 drawing units on each side, rounded out to whole units (its `viewBox` can start at negative coordinates). With no shapes, the image is 1 × 1.
- `toJSON()` writes `infinite: true` and no size, and `draw` opens that data as an infinite canvas. It starts with the top left of what is drawn at the top left of the canvas.
- `fit: "contain"`, `fit: "width"` and `panMargin` need a sheet, and are a `RangeError` on an infinite canvas; `fit: { width }` works on both.
- `path2draw/room`: on an infinite canvas, the cursor is sent wherever it is. Everyone in a room uses the same kind of drawing.
- `path2draw/agent`: on an infinite canvas, `path2draw_read_drawing` gives `infinite: true` and the part in view (`x`, `y`, `width`, `height`).
- The example page [Infinite canvas](https://kmk2t.github.io/path2draw/examples/infinite-canvas/) shows it.

**Breaking:** code that calls `draw` without `width` and `height` gets an infinite canvas. To keep the sheet of before, pass the size you want: `draw(canvas, { width: 800, height: 600 })` (before, the size was the CSS size of the canvas when it was attached). Only one of `width` and `height` is now a `RangeError`, where before the other side was the canvas's. A canvas with no CSS size no longer makes `draw` throw a `TypeError`. Drawings saved before all have a size, and open as sheets, as before.

**Note:** an infinite canvas is saved as `schema: 2` data (see "Saved drawings are `schema: 2`" below), which 0.0.10 and earlier do not read.

### The drawing app is an infinite canvas without a size (Breaking)

`path2draw/ui`: `mountDrawingApp` and `openDrawingAppDialog` without `width`, `height` and `backgroundImage` now make an infinite canvas instead of a sheet of the size of the room. With `width`, `height` or `backgroundImage`, the app is a sheet, as before. A drawing from `storageKey` or `data` opens in the kind it was saved in.

- The background is faint dots every 24 CSS pixels that move with the drawing and space out or close in with the zoom. They are not in the PNG or the SVG.
- The zoom goes from 10% to 800%. A fourth button after **+** (`Labels.fitAll`) zooms and scrolls so that everything drawn is in view, or goes back to the start when nothing is drawn.
- There are no scroll bars: the wheel, two fingers, a drag with the middle button or Space, and the keys move the view. PageUp and PageDown scroll by a page, Home goes back to the start, and the arrow keys move the selected shapes by a step that follows the zoom.
- The small pictures in the layers show the box around what is drawn. The PNG and the SVG are the drawn part (the same box as `toBlob` and `toSVG`).
- `fit` and `scrollBeyond` need a sheet, and are a `RangeError` without a size.

**Breaking:** an app mounted without a size gets an infinite canvas. To keep the sheet of before, pass `width` and `height`. With `zoom: false`, an infinite canvas keeps the gestures that move it, as it has no scroll bars.

### Text shapes

`path2draw`: a shape can be a text that stays editable: words on several lines, in one color, one size and one of three families of fonts (`sans-serif`, `serif`, `monospace`, with the fonts of the device).

- `ShapeData` has an optional `text`: `{ value, size, family }` (the new type `ShapeText`). Its color is `style.fillStyle`; it has no outline. A shape without `text` is a shape as before.
- `d` of a text shape is its box (`M0 0H<width>V<height>H0Z`), so hitting, selecting, moving, resizing, restacking, hiding and locking work on it as on any shape.
- `drawing.update` writes it like any shape: `{ id, d, text, style }`. A `text` replaces the whole text of the shape; the box is given with it.
- The canvas, `toBlob` and `toSVG` draw the lines from the top left of the shape, left-aligned and without wrapping: a line is 1.2 × `size` high, and its baseline is 0.95 × `size` below its top. `toSVG` writes a `<text>` with a `<tspan>` for each line (the generic family name), with the value escaped.
- `eraserTool` removes a text whole, also with `part: true`.
- A wrong `text` (in the `data` of `draw`, or in `drawing.update`) is a `ValidationError` that names the property; a `text` that is not an object in `drawing.update` is a `TypeError`.
- `path2draw/room`: no change to the messages; the shapes carry their `text`. A shape that someone else is moving is drawn as its text.
- `path2draw/agent`: `path2draw_read_drawing` gives the `text` of a text shape, and its box as `bounds`.

**Note:** text shapes are saved in `schema: 2` data (see "Saved drawings are `schema: 2`" below), which 0.0.10 and earlier do not read; data of `schema: 1` with a `text` is a `ValidationError`.

### `textTool`, and words edited with `editTool`

`path2draw`: the new `textTool(options?)` adds a text where the canvas is pressed.

- A press opens a `<textarea>` over the canvas at that point, in the size, the font and the color of the text (it follows zooming and scrolling). Enter starts a new line; lines do not wrap.
- The field ends with Escape, when it loses the focus, at the next press on the canvas (which only ends it), with `drawing.finishTool()`, when `drawing.tool` is set and on `destroy()`. What was typed becomes a text shape as one undo step; a text that is empty, or only spaces and line breaks, is not added. Escape gives the focus back to where it was.
- An input method that is composing keeps Enter and Escape: they do not end the field.
- Options: `size` (20), `family` (`"sans-serif"`, `"serif"` or `"monospace"`; `"sans-serif"`), `fillStyle` (the color of the drawing) and `label` (the accessible name of the field; `"Text"`). A wrong option is a `TypeError` or a `RangeError` that names it.
- `editTool`: a double click or a double tap on a text opens the same field with its words, whether the text was selected or not. New words are one undo step; a text edited until it is empty is removed, and undo brings it back. What someone else changed while the field was open stays; a text they removed, hid or locked is not written. A text has no handles: it is moved by a drag and sized with two fingers. The new option `textLabel` names the field.
- The example page [Text](https://kmk2t.github.io/path2draw/examples/text/) shows it.

### Text in the drawing app

`path2draw/ui`: the app has a Text tool (`textTool`) by default, after Line on the toolbar, with the `T` key. `tools` takes `"text"`; an app whose `tools` has no `"text"` has no Text tool.

- The color of the app is the color of a new text. While a text is selected, a color picked in the app is its color (its `fillStyle`); a width, and None for the fill, leave it as it is.
- The details of a selected text (`inspector`) have its color and its opacity, then its **Size** and its **Font** (Sans-serif, Serif, Monospace). A new size or font measures the box of the text again, as one step of Undo. The size is the one the text shows at: a text resized with two fingers shows its size times its scale. **Position & size** has X and Y; the parts of a line (the line color, the width, Style details and Path data) are not there, nor when a text is selected with other shapes. The fill of a text cannot be taken away with None.
- The edit tool of the app opens the words of a text with a double click or a double tap, as `editTool` does.
- The layers name a text "Text" and draw its words in its small picture.
- New words in `Labels`: `text`, `textSize`, `font`, `fontSansSerif`, `fontSerif` and `fontMonospace`, in English and Japanese. `Labels.text` also names the field where a text is typed.

### Faster redraws, and a limit on the size of a PNG

- `path2draw`: a redraw draws only the shapes that reach into the view, so a drawing with many shapes redraws faster when it is zoomed in. The picture does not change. The box around what each shape draws (the line width and `transform` included) is worked out again only when the shape changes.
- `drawing.toBlob` and the PNG of the drawing app: an image of more than 16,777,216 pixels, or more than 16,384 pixels on a side, is made smaller by lowering `scale` until it fits, where the browser would have failed to draw it. An image that fits is as before.

### `drawing.update` adds shapes without ids, and returns their ids

`path2draw`: `drawing.update` takes items without an `id` too (a `ShapeDraft`: `d`, `style` and the rest of the shape properties), and adds each as a new shape with an id the drawing makes, as for the shapes a tool draws. It now returns the ids of the shapes it wrote, in the order of the items (it returned nothing before): `update(shapes: readonly (ShapeUpdate | ShapeDraft)[]): string[]`.

- Items with and without ids can be mixed in one call, which is one undo step with one `onChange`.
- An item without an `id` needs `d`, as a new shape with an id does: without it, `update` throws a `TypeError` and writes nothing.
- `ShapeUpdate` keeps its required `id`. Code that calls `update` today keeps working: an item without an `id` used to throw a `TypeError`, and now is added.
- In a room, a shape added this way reaches the other members by its id, as any other shape does.

### Saved drawings are `schema: 2`

`drawing.toJSON()` now writes `schema: 2`, also for a drawing loaded from data saved with `schema: 1`. Drawings saved with `schema: 1` are still read, as they were. The new kinds of data in this format are the infinite canvas (`infinite: true`) and the text shapes (`text`), above. A drawing of a sheet without text is the same data as before, but for `schema`.

**Note:** 0.0.10 and earlier do not read `schema: 2` data: `draw` throws a `ValidationError` (`unsupported_schema`). In a room, a member on 0.0.10 or earlier does not receive the shapes that only `schema: 2` holds. Update every page that reads the saved drawings, and every member of a room, before you save with this version.

## [0.0.10] - 2026-12-20

### Shapes are plain data with ids (Breaking)

`path2draw`: a shape is now named by an id (a string) instead of a `Path2D`, and read as plain data (`ShapeData`: `id`, `z`, `d`, `style`, and `transform`, `hidden` and `locked` when it has them). `drawing.shapes` lists them in the order they are drawn, and the same object stays until the shape changes. You choose the id of a shape you add (`crypto.randomUUID()` fits); a tool's shape gets one the drawing makes. The id stays the same through edits, `undo()` and `redo()`.

**Breaking:** code that reads or changes the shapes, the selection or the zoom of a drawing needs changes. What to change is listed under "Breaking: moving from 0.0.6" at the end of this version. Saved drawings and the options of `mountDrawingApp` and `openDrawingAppDialog` stay as they are.

A drawing now has one member for each thing you do with it. Each takes the ids it acts on and works on its own: no other member has to be called first, and a shape need not be selected to be changed.

- **Change shapes:** `update(shapes)` writes shapes by id. Each item is merged into the shape with its `id` (only the properties it names change), or added as a new shape when no shape has that id. `remove(ids)` removes shapes. Each call is one undo step.
- **Select:** `select(ids)`, and `selection` has what is selected: its `ids`, the `shapes` and `bounds`, the box around them.
- **Read the shapes you name:** `getByIds(ids)`.
- **Read every shape:** `shapes`, bottom to top, to list, draw or download them.
- **Change the canvas:** `changeCanvas({ fit, zoom, at, scrollBy, reset })` changes how the canvas shows the drawing, and `view` has the fit, the zoom and the largest zoom. The tool and the pen keep their own properties (`tool`, `color`, `fill`, `lineWidth`).
- **Hear what changed:** `onChange(listener)` is called with the shapes that changed, and whether the selection or the view changed.
- The function `shapeAt(shapes, x, y)` gives the topmost shape at a point.

```ts
const id = crypto.randomUUID();
drawing.update([{ id, d: "M10 10h80v60h-80z", style: { strokeStyle: "#000" } }]); // adds it
drawing.update([{ id, style: { fillStyle: "red" }, transform: [1, 0, 0, 1, 40, 0] }]); // changes it
drawing.select([id]);
drawing.onChange((change) => {
  if (Object.keys(change.shapes).length > 0)
    localStorage.setItem("drawing", JSON.stringify(drawing));
});
```

The [reference](./docs/reference/path2draw.md) has each member with what it takes, gives and throws.

### Select several shapes (Breaking)

The person drawing can now select several shapes and change them together.

- `path2draw`: under `moveTool`, Shift + a press adds a shape to the selection or takes it out. A drag that starts on nothing draws a dashed box and selects the shapes whose bounding box it touches (with Shift, it adds them); hidden and locked shapes are left out. A press on nothing without a drag still clears the selection.
- `path2draw`: a drag on one of several selected shapes moves them all; let go without a drag and that shape alone is selected. One frame, with its sides along the axes, goes around the selected shapes, and its corner handles resize them all together, as do two fingers of `zoomGestures` inside it. A move or a resize is one undo step, and `onChange` hears it once. A press that ends within 4 CSS pixels of where it started (8 for touch) is not a drag, here and for the box: a hand that shakes selects the shape alone, or clears the selection, and moves nothing.
- `path2draw`: `editTool` shows its point handles while one shape is selected; while several are, it draws the frame around them, and a press selects the shape it is on.
- `path2draw/ui`: in the list of shapes, Shift + a press (or Enter or Space) selects the rows from the last pressed one (after a selection made on the canvas, from the shape selected last), and Ctrl or Cmd + a press adds the row to the selection or takes it out. Every selected row is `aria-current`. The buttons and keys of a row (hide, lock, remove, reorder) still work on that row alone.
- `path2draw/ui`: with several shapes selected, the details show how many there are and the line color, the fill color, the width and the opacity. A width or an opacity the shapes do not share shows as **Mixed**; a color they do not share shows as the color of the first selected shape that has one, and Enter in its field gives that color to all of them. A change is written to all of them as one step of Undo. The toolbar's color, fill and width, Delete and Backspace, the arrow keys, `[` and `]` also work on all of them, each as one step of Undo.
- `path2draw/ui`: Ctrl or Cmd + A switches to the move tool and selects every shape that can be selected.

**Breaking:**

- `drawing.selection` can hold several shapes after a press or a drag of the person drawing, not only after `select(ids)`. Code that reads only `selection.ids[0]` sees one of them.
- `moveTool` takes a press on nothing, to draw the box that selects: `drawing.active` is true while it is held, and its `pointerdown` is prevented (`defaultPrevented`), as a press on a shape always was.
- `Labels` has two more strings, `shapesSelected` (`"{count} shapes selected"`) and `mixed` (`"Mixed"`). A full `Labels` object of your own needs them; a `Partial<Labels>` given to `labels` does not.

### Draw together in a room

A new import path, `path2draw/room`, with `createRoom(drawing, { id, send })`. It works with a drawing of `draw()` and with `app.drawing` of `path2draw/ui`; a page that does not import it carries none of it.

- Each change of your own that `onChange` hears with shapes (a line when the pen is lifted, `update`, `remove`, `undo`, `redo`) goes to your `send` as one `"edit"` message, plain JSON with the shapes as they are now (`null` for a removed one). The room sends edits when a press ends or an API call changes shapes.
- `room.receive(message)` writes the shapes of another member's `"edit"`, outside your history: your undo takes back only your own changes, and `onChange` is not called. It returns `false`, and throws nothing, for a value that is no message and for shapes it cannot read, and skips those shapes. A message with your own id changes nothing.
- `room.join()` sends a `"join"`, and `room.destroy()` sends a `"leave"` and stops; a drawing is in one room at a time.
- The room sends where you are: a `"move"` message when your pointer moves over the drawing or off it, or your selection changes (once a frame at most, and not for values it already sent). A `"join"` and each `"edit"` carry it too, and a room answers the `"join"` of someone else with one `"move"`. Messages with your own id are ignored.
- The room shows the others on your drawing: a cursor (an arrow, with the name on a tag in their color, the same size at any zoom) and an outline in their color around the shapes they have selected, with their name once above them. It is on the canvas only, so it is not in `shapes`, `toJSON()`, `toSVG()`, `toBlob()` or a download. A name is cut at 24 characters and drawn as text; a color that is not a CSS color is replaced by one made from the member's id; the name is drawn in white or black, whichever is read on the color.
- The room keeps the shapes the others have selected from your tools and `select`, as a locked shape is kept: a shape someone else has selected cannot be erased, moved or edited by you, and `select` returns `false` for it. A shape you had selected first stays yours. `update`, `remove`, `undo`, `redo` and `receive` still change it, and nothing of this is in the drawing, `toJSON()` or `onChange`. The lock is lifted when the member clears or changes their selection, leaves, or you call `room.join()` or `room.destroy()`. Members have no timeout.
- With `createRoom(drawing, { syncThrottle })`, the others see what you draw while it is pressed: the line grows on their canvas, and a shape you move goes along. The room sends the shapes `onChange` gets during a press in its `"move"` messages, as `member.editing` (a shape by id, `null` for one being erased), at most once every `syncThrottle` milliseconds (`0`: once a frame at most). A room that receives it draws those shapes in their own style above the drawing, on the canvas only: they are not in `shapes`, `toJSON()`, `toSVG()`, `toBlob()` or the history, and `onChange` is not called. It keeps the shapes with those ids from your tools, as it does a selected one, and takes the drawing away at the next `"edit"` of that member, at a `"move"` without `editing` (a press that ended with no change), or when the member leaves. Without `syncThrottle` nothing more is sent. `syncThrottle` that is not a number throws a `TypeError`; a negative, `NaN` or infinite one a `RangeError`.
- The room sends and writes, and does not merge: two members who change one shape at once each end up with the other's. Give the messages to a server that passes them on, or to a CRDT, and give the room what the CRDT changed as an `"edit"` with no member.
- The room passes on each change once, when it is made. Someone who comes in later has missed the earlier ones: give them the drawing as `data`, or as an `"edit"` with every shape.

The [example](https://kmk2t.github.io/path2draw/examples/room/) joins two canvases on one page, and the [reference](./docs/reference/path2draw-room.md) has each name.

### Tools for an AI agent

A new import path, `path2draw/agent`, with `registerDrawingTools(drawing)`: it registers five tools with WebMCP when the browser has it, and returns them with `list`, `call` and `dispose` for an agent of your own. `path2draw_read_drawing` reads the size, each shape with its id, box and style, the selection, undo and redo; `path2draw_edit_shapes` adds (path data, `rect`, `ellipse`, `line`, `polyline`), changes (form, style, `moveBy`, `transform`, place in the stack, `hidden`, `locked`) and removes up to 100 shapes in one call, checking all of it first and writing nothing if one item is wrong; `path2draw_undo` and `path2draw_redo` go back and forward; `path2draw_export` gives SVG or JSON. Nothing is registered until you call it, nothing is written on `window`, and a page that does not import it carries none of it. The [example](https://kmk2t.github.io/path2draw/examples/agent/) calls the tools from buttons and shows where WebMCP took them, and the [reference](./docs/reference/path2draw-agent.md) has each name.

### Other changes

- `path2draw/ui`: after Undo or Redo (the buttons, or Ctrl or Cmd+Z, Shift+Z and Y) that changes no shape, such as the undo of a line the other member of a room has removed, the buttons now follow `canUndo` and `canRedo` at once; before, they stayed as they were until something else changed. The Undo button of the notice after Clear does the same. Calls of `drawing.undo()` and `drawing.redo()` made by your own code still call no `onChange` for such a step, so update your own buttons after them.
- `path2draw`: **Behavior change:** `drawing.onChange` is now also called while a tool is pressed, once a frame at most (each time the canvas is drawn), when the shapes the canvas shows change. The pen's line comes as the straight lines between its points (it becomes the smooth curve when the pen is lifted), `moveTool` gives the shape moved, and the eraser gives `null` for what it is erasing. Meanwhile `drawing.shapes`, `getByIds` and `toJSON()` stay as before the press (`drawing.active` is `true`). When the press ends, one call gives the change as saved, and the shapes told before that did not end up changed come back with their saved value or `null`; a cancelled press (`pointercancel`, or a change of `tool`) makes one call that puts back what was told. If you save or send the shapes from `onChange`, skip the calls made while `drawing.active` is `true`: `if (drawing.active) return;`. `update`, `remove`, `undo` and `redo` called during a press are told when it ends. The `onChange` option of `mountDrawingApp`, the save of `storageKey` and the `"edit"` of a room still act only when the press ends, as before; a press that is cancelled after a call was made in it also ends with one call, so they may be called once with the data as it was.
- `path2draw/ui`: in a room 640px wide or more, the zoom bar no longer covers the paper at 100%. Where the paper leaves no room for the bar beside or under it (a paper as tall as the room with narrow margins at its sides), the app keeps a strip under the room for the bar and shows the paper whole in the rest of the room. The bar stays at the bottom right corner of the room; a paper that fills the room, a narrow room and a paper with room for the bar are unchanged.
- `path2draw/ui`: the canvas of the app is now the whole drawing area (the room), and the paper moves inside it. Two fingers move the paper and pinch to zoom anywhere in the room, on the paper or beside it, also at 100% and when the whole paper is in view; before, a finger beside the paper did not count, so the other finger drew a line, and two fingers beside the paper zoomed the page. The paper moves until one of its edges is in the middle of the room. One finger still draws, and a line may start beside the paper (only what is on the paper shows).
- `path2draw/ui`: zoomed in, the drawing fills the room instead of staying inside the box the paper had at 100%.
- `path2draw/ui`: the middle button of the zoom bar and the `0` key put the paper back where it started as well as the zoom back to 100%.
- `path2draw/ui`: the zoom bar, the notice after Clear and the scroll bars sit at the edges of the room, not of the paper, so they stay in place while the paper moves. The wheel, the arrow keys, PageUp, PageDown, Home, End and the scroll bars work when they did before and still stop at the edges of the paper.
- `path2draw/ui`: `app.drawing.view.fit` is `{ width }` for every `fit` of the app (it was `"contain"` or `"width"` for those fits), and `app.drawing.pointOf` gives a point outside the drawing for a place beside the paper. The canvas element (`.p2d-app-canvas`) is as large as the room; the box of the paper is `.p2d-app-paper`.
- `path2draw`: `draw` takes `panMargin`, a number from 0 to 1, for a canvas that is larger than the drawing (with `fit: { width }`): a drawing smaller than the view starts in the middle of the canvas, and `changeCanvas` with `scrollBy` or with `zoom` and `at`, two fingers and a drag with the middle button or with Space may move the view past the edges of the drawing by that fraction (with 0.5, until an edge of the drawing is in the middle of the canvas). The wheel still stops at the edges of the drawing. Without it nothing changes.
- `path2draw`: `drawing.changeCanvas({ reset: true })` puts the view back where it starts: zoom 1 and the first scroll position.
- `path2draw`: with `fit: "width"` or `fit: { width }`, the frame and the handles of the selected shape are drawn outside the drawing too, so a shape that extends beyond an edge can be grabbed there. The shapes are still cut at the edge.

### Breaking: moving from 0.0.6

`path2draw`: what code written for 0.0.6 used, and what to use now.

| Before                                                                                 | Now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paths: Path2D[]`                                                                      | `shapes: readonly ShapeData[]`, bottom to top. A `Path2D` is `new Path2D(shape.d)`; as before, it is the outline before the move or resize, which `shape.transform` has                                                                                                                                                                                                                                                                                                                                              |
| `get(path)`, type `PathInfo`                                                           | `getByIds([id])[0]`, a `ShapeData`. `d` is now the path data before the move or resize (it was the path data as shown). `transform` is 6 numbers, not a `DOMMatrix`, and is left out while the shape is not moved. `hidden` and `locked` are there only when `true`. The box of the selected shapes is `selection.bounds`                                                                                                                                                                                            |
| `add(shape, style)`, type `ShapeInput`                                                 | `update([{ id, d, style }])`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `update(path, changes)`, type `PathUpdate`                                             | `update([{ id, ...changes }])` (`shape` is now `d`). `transform` also takes a rotation, a skew or a flip                                                                                                                                                                                                                                                                                                                                                                                                             |
| `reorder(path, index)`                                                                 | `update([{ id, z: { above: otherId } }])`, or `{ below: otherId }`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `remove(path)`, `clear()`                                                              | `remove([id])`; every shape: `remove(drawing.shapes.map((shape) => shape.id))`. `clear()` also cancelled a drag and cleared the preview: call `cancel()` first for that                                                                                                                                                                                                                                                                                                                                              |
| `fit`, `zoom` (read and set), `maxZoom`, `zoomAt(zoom, x, y)`, `panBy(dx, dy)`         | Read `view.fit`, `view.zoom`, `view.maxZoom`. Change them with `changeCanvas({ fit })`, `changeCanvas({ zoom })`, `changeCanvas({ zoom, at: { x, y } })`, `changeCanvas({ scrollBy: { x: dx, y: dy } })`                                                                                                                                                                                                                                                                                                             |
| `pathAt(x, y)`                                                                         | the function `shapeAt(drawing.shapes, x, y)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `selected`, `select(path \| null)`, the `onSelect` option of `moveTool` and `editTool` | `selection` (`ids`, `shapes`, `bounds`), `select(ids)` (`select([])` selects nothing), and `selection: true` in `onChange`                                                                                                                                                                                                                                                                                                                                                                                           |
| the `"change"`, `"select"` and `"zoom"` events, `watch`                                | `onChange(listener)`, which returns the function that stops it. The listener gets what changed: `shapes` (the changed shapes by id, empty when none changed), and `selection` and `view` (`true` when they changed). While a tool is pressed it is also called, once a frame at most, with the shapes as the canvas shows them (skip those with `drawing.active` to save); the press ends with one call with them as saved. Unlike `watch`, it is not called at once when it is set: read the drawing yourself first |
| `preview(shape, style)`                                                                | `preview({ d, style })`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

- `Drawing` is no longer an `EventTarget`.
- Every item of `update` has an `id`, and `update` returns nothing. An item whose id is not in the drawing adds a shape. An invalid item throws and nothing of the call is written.
- `update` and `remove` act on the ids they are given, whether or not the shapes are selected, keep the preview, and are one undo step each, also while a tool is pressed. `remove` returns the ids it removed.
- While a tool is pressed, `selection` has the selected shapes as they are drawn (its `shapes` and its `bounds`), so an outline drawn in `afterDraw` follows a shape that is being moved or resized, as it did with `get`. Only `selection` does: `shapes` and `getByIds` get the change once, when the press ends (`onChange` tells it before, see below), and until then a shape in `selection.shapes` is not the same object as in `shapes`.
- `select` leaves out an id it cannot select (a shape that is not there, hidden or locked) and selects the others; it returns `false` then. Hiding, locking or removing a shape takes it out of the selection.
- Lines that an earlier version saved as points become path data when they are loaded. What `toJSON()` saves now has only path data, and a saved drawing still loads.
- Unchanged: `DrawingData` and saved drawings, the options of `mountDrawingApp` and `openDrawingAppDialog`, `PathStyle`, `Tool` and the tool functions (except `onSelect`), `tool`, `color`, `fill`, `lineWidth`, `pointOf`, the `fit`, `maxZoom` and `zoom` options of `draw` and `zoomGestures`, `undo`, `redo`, `canUndo`, `canRedo`, `toSVG`, `toBlob`, `toJSON` and `destroy`.
- `path2draw/ui`: the details of a shape show it as it is drawn, with its `transform` applied, so a rotated shape shows its real points and box. Changing its path data, its points or its size writes it again without a `transform`, with the line width and the dash scaled to look the same. The arrow keys, `[` and `]`, and X and Y move a rotated or skewed shape too.

## [0.0.6] - 2026-12-13

- `path2draw`: `draw` sizes the canvas bitmap to the pixels the browser shows the canvas with, so a canvas whose CSS size has a fraction (such as 300.4px) or a device pixel ratio such as 1.25 or 2.625 no longer looks slightly stretched and blurred. Safari does not report that box, so there the bitmap is the fractional CSS size times the ratio, rounded.
- `path2draw`: `penTool` and `polylineTool` fill their lines with `drawing.fill` when it is set, as `shapeTool` does. A line that does not end where it starts is filled as if its last point were joined to its first, and the line itself stays open. Before, the pen never filled and the polyline filled only once closed. To keep pen lines unfilled while shapes are filled, set `drawing.fill` to `null` when you pick the pen. `lineTool` (one straight piece) still does not fill.
- `path2draw/ui`: the Fill of the palette now fills what the pen and the line draw too.
- `path2draw`: `eraserTool` with `part: true` cuts a filled shape whose fill covers nothing (a dot, or a line whose points are all on one straight line) like a line without a fill, instead of leaving an invisible fill behind.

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

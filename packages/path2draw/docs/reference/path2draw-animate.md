# `path2draw/animate`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Shapes that move: `animate` plays the motions of a drawing on its canvas, and `toAnimatedSVG`
exports it as an SVG that moves.

The `motion` of a shape says how it moves (`drawing.update([{ id, motion }])` of `path2draw`):
it moves, turns, grows, fades, blinks or is drawn as if by a pen, once or again and again. It is part of the shape, so it
is saved, undone and sent with it. A `filter` changes the picture of a shape while it plays, as a
glitch or a mosaic. `animate(drawing).play()` plays it, and nothing plays before.

It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
page that does not import it carries none of it.

```ts
import { … } from "path2draw/animate";
```

| Functions | |
| --- | --- |
| [`animate`](#animate) | Plays the motions of the shapes ([`ShapeData.motion`](path2draw.md#shapedata)) and of the groups ([`ShapeData.groupMotions`](path2draw.md#shapedata)), and the filters ([`ShapeData.filter`](path2draw.md#shapedata)), on the canvas of the drawing. |
| [`toAnimatedSVG`](#toanimatedsvg) | The drawing as an SVG that moves. |

| Types | |
| --- | --- |
| [`DrawingPlayer`](#drawingplayer) | Plays the motions of a drawing on its canvas. |
| [`ToAnimatedSVGOptions`](#toanimatedsvgoptions) | What [`toAnimatedSVG`](#toanimatedsvg) takes. |
| [`ToSVGOptions`](#tosvgoptions) | What [`Drawing.toSVG`](path2draw.md#drawingtosvg) takes. |

## Functions

### `animate`

```ts
function animate(drawing: Drawing): DrawingPlayer;
```

**Examples:** [animate](https://kmk2t.github.io/path2draw/examples/animate/) ([source](../../../../demo/examples/animate/main.ts)), [app-animate](https://kmk2t.github.io/path2draw/examples/app-animate/) ([source](../../../../demo/examples/app-animate/main.ts))

Plays the motions of the shapes ([`ShapeData.motion`](path2draw.md#shapedata)) and of the groups
([`ShapeData.groupMotions`](path2draw.md#shapedata)), and the filters ([`ShapeData.filter`](path2draw.md#shapedata)), on the canvas of the drawing.

```ts
import { draw } from "path2draw";
import { animate } from "path2draw/animate";

const drawing = draw(canvas, { width: 800, height: 600 });
drawing.update([
  {
    id: "car",
    d: "M50 300H200V360H50Z",
    style: { fillStyle: "#1c7ed6" },
    motion: { type: "move", x: 300, y: 0, duration: 2 },
  },
]);
const player = animate(drawing);
player.play({ loop: true });
player.stop();
```

It draws the frames and changes no shape: while it plays, `drawing.shapes`, `toJSON`, `toSVG`,
`toBlob` and the undo history are as before, nothing is sent through `path2draw/room`, and
`onChange` is not called. The tools do nothing meanwhile, and the selection is not shown: a drag in
progress is cancelled, and an open text field is ended as when another tool is taken. The view can
still be moved and zoomed. A change made by code or by someone in a room shows at once.

Nothing plays until `play()` is called, but the app of `path2draw/ui` shows the motions from the start
([`DrawingAppOptions.animate`](path2draw-ui.md#drawingappoptions)). A page that calls it on its own, such as when it loads,
should leave it to the person who asked for less motion:
```ts
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) player.play({ loop: true });
```

Give such a page a button that stops it, too: what moves for more than 5 seconds needs one
(WCAG 2.2.2). Shapes that flash more than 3 times a second can cause seizures (WCAG 2.3.1), so
keep the `duration` of a `"blink"` well above 0.33.

| Parameter | |
| --- | --- |
| `drawing` | The drawing of `draw`, or `app.drawing` of `path2draw/ui`. |

**Returns:** The player of the drawing: the same one each time

**Throws:** `TypeError` if `drawing` is not a drawing

### `toAnimatedSVG`

```ts
function toAnimatedSVG(drawing: Drawing, options?: ToAnimatedSVGOptions): string;
```

**Examples:** [animate](https://kmk2t.github.io/path2draw/examples/animate/) ([source](../../../../demo/examples/animate/main.ts)), [readme-heading](https://kmk2t.github.io/path2draw/examples/readme-heading/) ([source](../../../../demo/examples/readme-heading/heading.ts))

The drawing as an SVG that moves: [`Drawing.toSVG`](path2draw.md#drawingtosvg) with the motion of each shape
([`ShapeData.motion`](path2draw.md#shapedata)) and group ([`ShapeData.groupMotions`](path2draw.md#shapedata)) as `<animate>` and
`<animateTransform>` in it, so that it plays in a browser by itself, also as an `<img>`.

```ts
import { toAnimatedSVG } from "path2draw/animate";

img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toAnimatedSVG(drawing))}`;
```

It moves as the canvas does with `animate(drawing).play()`. A motion that is played once stays at
its end; with `loop: true`, the whole drawing starts again. The shapes stay at rest for a
person who asked for less motion (`prefers-reduced-motion: reduce`), and in a program that does not
play the animations of SVG.

The SVG is as large as that of `toSVG`: a shape that moves off the sheet is cut off at its edge.
On an infinite canvas it is as large as what the shapes need while they move. Without a motion
the result is that of `toSVG` with the same options.

Code that cleans SVGs has to leave the animations in, or the drawing stands still. A `<style>`
stops them for less motion: where the code, or the Content Security Policy of the page, takes out
only that, the SVG moves for everyone, so show it as an `<img>` there.

| Parameter | |
| --- | --- |
| `drawing` | The drawing of `draw`, or `app.drawing` of `path2draw/ui`. |
| `options` | `loop`, and the options of [`Drawing.toSVG`](path2draw.md#drawingtosvg). All of them are optional. |

**Throws:**

- `TypeError` if `drawing` is not a drawing, or `loop`, `theme` or `background` is another
  value
- `RangeError` if `precision` is not an integer from 0 to 20

## Types

### `DrawingPlayer`

```ts
interface DrawingPlayer { … }
```

Plays the motions of a drawing on its canvas. [`animate`](#animate) returns it.

#### `DrawingPlayer.duration`

```ts
readonly duration: number;
```

Seconds until the last motion that ends has ended, its `delay` included: the motions with a
`repeat` of `"once"`, of shapes and of groups, and the filters. 0 when there is none. Hidden shapes do not count

#### `DrawingPlayer.play`

```ts
play(options?: {
    readonly loop?: boolean;
  }): void;
```

Plays every shape from its start, also when the drawing is playing already. When every motion
has ended, it stops by itself and the shapes are back at rest; with a motion that goes on for
ever (`"loop"`, `"alternate"`) it plays until [`DrawingPlayer.stop`](#drawingplayerstop). A filter counts as a
motion. It does nothing when nothing has a motion or a filter, and when the drawing is destroyed.

| Parameter | |
| --- | --- |
| `options` | `loop` starts the whole drawing again after [`DrawingPlayer.duration`](#drawingplayerduration) seconds, the shapes that go on for ever too. Default `false` |

**Throws:** `TypeError` if `loop` is not `true` or `false`

#### `DrawingPlayer.playing`

```ts
readonly playing: boolean;
```

`true` while it plays. What moves in the app of `path2draw/ui` while the drawing is edited does not count

#### `DrawingPlayer.stop`

```ts
stop(): void;
```

Stops playing: the shapes are drawn where they are, and can be edited again. In the app of `path2draw/ui`, it also stops what moves while the drawing is edited. Nothing happens when nothing moves

### `ToAnimatedSVGOptions`

```ts
interface ToAnimatedSVGOptions extends ToSVGOptions { … }
```

What [`toAnimatedSVG`](#toanimatedsvg) takes: what [`Drawing.toSVG`](path2draw.md#drawingtosvg) takes, and `loop`.

| Member | Type | |
| --- | --- | --- |
| `loop?` | `boolean \| undefined` | True starts the whole drawing again when the last motion that plays once has ended, as `loop` of [`DrawingPlayer.play`](#drawingplayerplay) does. The default is false: each motion plays as often as its `repeat` says |

### `ToSVGOptions`

```ts
interface ToSVGOptions { … }
```

What [`Drawing.toSVG`](path2draw.md#drawingtosvg) takes.

| Member | Type | |
| --- | --- | --- |
| `background?` | `boolean \| undefined` | `false` leaves the `background` of the drawing out, so that what is behind the SVG shows. The default is `true` |
| `precision?` | `number` | Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding |
| `theme?` | `"light" \| "dark" \| "auto" \| undefined` | The background the colors are for. Left out, every color is as it was drawn (the `theme` of the drawing app is `"auto"` when left out).<br><br>A drawing was made for the light theme, or for the dark one when its background is dark. In the theme it was made for, the colors are as drawn. In the other one, black, white and the grays change places, the background with them, and another color changes only when it could hardly be seen on the new background. Pictures and shadows keep their colors. A color is read when it is a hex color, `rgb()` or a common name such as `"black"`; any other stays as it is.<br><br>`"auto"` has both: the SVG follows `prefers-color-scheme`, also as an `<img>`. The colors for the other theme are CSS in a `<style>`, so a program that reads no CSS shows the drawing as it was drawn. |

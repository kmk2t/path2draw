# `path2draw/trace`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Turning a picture into shapes, with `traceImage`: a drawing on paper, a logo or an icon becomes
filled outlines in one group.

`traceImage(image)` returns shapes to pass to `drawing.update` of `path2draw` (or of the
`app.drawing` of `path2draw/ui`). It traces black and white, or up to 16 colors with `colors`.

It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
page that does not import it carries none of it.

```ts
import { … } from "path2draw/trace";
```

| Functions | |
| --- | --- |
| [`traceImage`](#traceimage) | Turns a picture into shapes. |

| Types | |
| --- | --- |
| [`TraceImageOptions`](#traceimageoptions) | The options of [`traceImage`](#traceimage), which a function of your own in `trace` of [`DrawingAppOptions`](path2draw-ui.md#drawingappoptions) gets too. |

## Functions

### `traceImage`

```ts
function traceImage(image: CanvasImageSource, options?: TraceImageOptions): Promise<ShapeDraft[]>;
```

**Examples:** [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts))

Turns a picture into shapes: a drawing on paper (scanned, or photographed with a phone), a logo
or an icon becomes filled outlines that can be selected, moved, recolored and edited like any
other shape.

Pass the result to [`Drawing.update`](path2draw.md#drawingupdate) as it is. That adds the shapes in one undo step and
returns their ids, which are all you need afterwards:
```ts
import { traceImage } from "path2draw/trace";

const shapes = await traceImage(image);
const ids = drawing.update(shapes);
drawing.select(ids); // the whole picture
```

**The picture is one group.** All its shapes have the same `groups` ([`ShapeData.groups`](path2draw.md#shapedata)),
so one press of [`moveTool`](path2draw.md#movetool) selects all of it, and it moves, resizes and is removed as one
thing. With the ids of `update`:

- Move or resize it from where it is with `transformBy`:
 `drawing.update(ids.map((id) => ({ id, transformBy: new DOMMatrix().translate(40, 0) })))`.
- Copy it with `drawing.duplicate(ids)`. To have the picture twice, use this rather than adding
 the same result again: both would have the same group id, and be one group.
- Take it apart into loose shapes with `drawing.ungroup(ids)`.

A picture that gives one shape is a plain shape, with no `groups`.

**Place and size.** One unit of the shapes is one pixel of the image, from its top-left corner.
To place it elsewhere or at another size, give each shape a `transform` when you add it:
`shapes.map((shape) => ({ ...shape, transform: [0.5, 0, 0, 0.5, 40, 40] }))`.

**What becomes a shape.** Each connected area of ink is one shape, with the holes in it (the
inside of an "O") left empty; its color is the mean color of the ink in the image (with more
than two `colors`, of that area). The
background gives no shape: transparent pixels, and the color that covers most of the border of
the image. When the border is not one flat color, the image is taken for a photo of paper, and
a pixel is ink when it is darker than the paper around it, so that shadows and uneven light give
no shape (or lighter, for chalk on a dark board). A gray area that reaches the edge of a photo is
taken for a shadow. Photos of anything else, and pictures with gradients, are not what it is
for. A photo taken at an angle is not straightened.

**A few colors.** With `colors` of 3 or more, the shapes of a color that covers more come first,
below the others, and they reach under the colors on top of them, so that no seam shows between
two colors. Moving or removing one shape of the group therefore shows that the one below goes on
under it. All colors are one group, with no group for each color. The transparent parts of an
image give no shape, and its white does (in black and white, white on transparency is taken for
background). As in black and white, a picture whose border is not one color, such as a drawing
painted to its edges, is taken for a photo of paper. A color that is only in lines a few pixels
thin may come out a little paler than it is, or in another color of the picture when it lies
between two others, and a hard shadow across a photo may give a thin shape along its edge.

At most 500 shapes come back, so that the group can be dragged smoothly. When a picture has more
areas, such as a page full of writing, the smallest ones share one shape. It looks the same.
What slows dragging down then is the number of points: trace a page of small writing with a lower
`detail`, or show it as a picture ([`imageShape`](path2draw.md#imageshape)).

It runs on the main thread and gives control back to the page every few milliseconds. An image
with more than 2048 pixels on its longer side is scaled down to that first, and the shapes are
scaled back.

| Parameter | |
| --- | --- |
| `image` | A picture that has loaded: an `<img>` (after `await img.decode()`), an `ImageBitmap`, a canvas, and the like. It is not changed. |
| `options` | How fine to trace, and a signal to stop it. |

**Returns:** The shapes, bottom to top, without ids; an empty array when there is nothing but
background

**Throws:**

- `RangeError` if `colors` is not a whole number from 2 to 16, or `detail` is not from 0 to 1
- `TypeError` if `image` is not a picture
- `Error` if the picture has no size (it has not loaded), or it is from another site and
  not allowed with CORS (`SecurityError`), or `signal` was aborted (`AbortError`)

## Types

### `TraceImageOptions`

```ts
interface TraceImageOptions { … }
```

The options of [`traceImage`](#traceimage), which a function of your own in `trace` of [`DrawingAppOptions`](path2draw-ui.md#drawingappoptions) gets too.

| Member | Type | |
| --- | --- | --- |
| `colors?` | `number` | How many colors to trace, the background included, from 2 to 16. 2 (black and white) by default: one color on the background. With 3 or more, each color of the picture gives its own shapes. It is the most there can be: shades that are close to each other count as one, so a picture with fewer colors can be given 16. When it has more than asked for, those that are alike are traced as one |
| `detail?` | `number` | How fine the result is, from 0 (fewer points, smoother lines, small specks left out) to 1 (as close to the pixels as it gets, every speck kept). 0.5 by default, which leaves out what is smaller than 4 pixels |
| `signal?` | `AbortSignal` | Stops the tracing when it is aborted: the promise is then rejected with its reason (an `AbortError`) |

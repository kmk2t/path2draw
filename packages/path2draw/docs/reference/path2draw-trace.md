# `path2draw/trace`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Turning a picture into shapes, with `traceImage`: a drawing on paper, a logo, an icon or a photo
becomes filled outlines or lines in one group.

`traceImage(image)` returns shapes to pass to `drawing.update` of `path2draw` (or of the
`app.drawing` of `path2draw/ui`). It traces black and white, or up to 16 colors with `colors`.
`method` says what the picture becomes: filled areas, lines with a width, or a photo in a few
colors.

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

Turns a picture into shapes: a drawing on paper (scanned, or photographed with a phone), a logo,
an icon or a photo becomes filled outlines or lines that can be selected, moved, recolored and
edited like any other shape.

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

A picture that gives one shape is a plain shape, with no `groups`. With `"lineart"`, each drawing
on the sheet (a character, a word) is a group of its own, the largest first: from the 50th on they
share one.

**Place and size.** One unit of the shapes is one pixel of the image, from its top-left corner.
To place it elsewhere or at another size, give each shape a `transform` when you add it:
`shapes.map((shape) => ({ ...shape, transform: [0.5, 0, 0, 0.5, 40, 40] }))`.

**Four methods.** `method` says what the picture is turned into:

- `"areas"` (the default) gives filled outlines. It suits a drawing on paper, a logo, and a
 picture of a few flat colors.
- `"lineart"` takes a drawing in a few colors off the paper. What is colored in becomes an area
 of one color, and each thin line becomes a line (`strokeStyle` and `lineWidth`, with round
 ends) along its middle, so that its width and its points can be changed. It suits a drawing in
 pens or crayons, also in a photo. See "Line art" below.
- `"photo"` evens out the grain, and gives every part of the picture one of a few colors: no
 background is left out. It suits a photo and a picture with gradients. In a photo of a drawing
 on paper, the paper and its shadows become shapes too.
- `"cutout"` gives images ([`ShapeImage`](path2draw.md#shapeimage)) instead of outlines: the pixels of the photo, with
 the paper made clear. It suits a photo of a drawing in crayons or colored pencils, whose
 texture the outlines would lose. See "Cutouts" below.

**What becomes a shape.** Each connected area of ink is one shape, with the holes in it (the
inside of an "O") left empty; `"lineart"` also closes the gaps between the strokes of a filling.
All shapes of one color have the same color value, the mean of that color in the image (with
`"lineart"`, without the shadow on it). Except with `"photo"`, the background gives no shape: transparent pixels, and
the color that covers most of the border of the image. When the border is not one flat color, the
image is taken for a photo of paper, and a pixel is ink when it is darker than the paper around
it, so that shadows and uneven light give no shape (or lighter, for chalk on a dark board). A gray
area that reaches the edge of a photo is taken for a shadow. For a photo of anything else, use
`"photo"`. A photo taken at an angle is not straightened.

**A few colors.** With `colors` of 3 or more, or with `"photo"`, the filled shapes of a color
that covers more come first, below the others, and they reach under the colors on top of them, so
that no seam shows between two colors. Moving or removing one shape of the group therefore shows
that the one below goes on under it. All colors are one group, with no group for each color. The
transparent parts of an image give no shape, except with
`"photo"`, which puts them on one color, and its white does (in black and white, white on
transparency is taken for background). As in black and white, a picture whose border is not one
color, such as a drawing painted to its edges, is taken for a photo of paper. A color that is
only in lines a few pixels thin may come out a little paler than it is, or in another color of
the picture when it lies between two others, and a hard shadow across a photo may give a thin
shape along its edge.

**Line art.** With `"lineart"`, ink is found as for a cutout (below): the paper, its shadows and
folds, the desk, and a piece of another drawing at the edge of the sheet give no shape. Strokes
that lie closer together than about their own width are taken for a filling, and become one area
without the gaps. Inside a black outline, a color that fills a part of the space fills all of it.
Lines that run side by side further apart stay lines, and lines that cross stay whole. A line has
one width, also where the pen was pressed harder. In each group the areas come first, then the
lines in color, then black, so that eyes and a mouth are shapes of their own above the face.
Two shades of one color may count as one color.

**Cutouts.** With `"cutout"`, the paper is made white under every pixel first, so that its gray,
its shadows and its folds are gone, and what lies beside the sheet (the desk) is left out. Ink is
what is then vivid or dark: light yellow counts as much as black. Each drawing on the sheet (a
character, a word) gives one image, at most 8, the largest first, with no group. What touches
or nearly touches is one drawing, and so is what lies inside the outline of the largest, such as
its eyes. A piece of another drawing at the edge of the sheet, and specks, are left out. An image
is as opaque as its pixel is ink, and has the color without the shadow. Its `transform` is its
place in the picture, so to place the result elsewhere, add to that `transform` rather than
replacing it. The images are WebP, or PNG of at most 1024 pixels on the longer side in a browser
that makes no WebP. `colors` and `detail` are not used. Faint pencil lines go with the shadows
of the folds, and a white desk, colored paper or patterned paper cannot be told from the
drawing. A logo on one flat color is cut out of that color.

At most 500 shapes come back, so that the group can be dragged smoothly. When a picture has more
areas or lines, such as a page full of writing, the smallest ones of a color share one shape. It
looks the same, but lines that share a shape have one width. No path (`d`) is longer than 60,000
characters: an area with more detail than that is traced more coarsely, and when that is not
enough, as with a sheet of squared paper, it comes as a few shapes that overlap a little and look
like one. What slows dragging down
then is the number of points: trace a page of small writing with a lower `detail`, or show it as
a picture ([`imageShape`](path2draw.md#imageshape)).

It runs on the main thread and gives control back to the page every few milliseconds. An image
with more than 2048 pixels on its longer side (1280 with `"lineart"` and `"cutout"`) is scaled down to that
first, and the shapes are scaled back.

| Parameter | |
| --- | --- |
| `image` | A picture that has loaded: an `<img>` (after `await img.decode()`), an `ImageBitmap`, a canvas, and the like. It is not changed. |
| `options` | The method, how many colors and how fine to trace, and a signal to stop it. |

**Returns:** The shapes, bottom to top, without ids; an empty array when there is nothing but
background

**Throws:**

- `RangeError` if `method` is not one of the four, `colors` is not a whole number
  from 2 to 16, or `detail` is not from 0 to 1
- `TypeError` if `image` is not a picture
- `Error` if the picture has no size (it has not loaded), or it is from another site and
  not allowed with CORS (`SecurityError`), or `signal` was aborted (`AbortError`)

## Types

### `TraceImageOptions`

```ts
interface TraceImageOptions { … }
```

**Examples:** [trace](https://kmk2t.github.io/path2draw/examples/trace/) ([source](../../../../demo/examples/trace/main.ts))

The options of [`traceImage`](#traceimage), which a function of your own in `trace` of [`DrawingAppOptions`](path2draw-ui.md#drawingappoptions) gets too.

| Member | Type | |
| --- | --- | --- |
| `colors?` | `number` | How many colors to trace, the background included, from 2 to 16. By default 2 (black and white: one color on the background), 8 with the method `"photo"`, which leaves no background out, and 6 with `"lineart"`, which counts the colors of the drawing alone, black included. With 3 or more, each color of the picture gives its own shapes. It is the most there can be: shades that are close to each other count as one, so a picture with fewer colors can be given 16. When it has more than asked for, those that are alike are traced as one |
| `detail?` | `number` | How fine the result is, from 0 (fewer points, smoother lines, small specks left out) to 1 (as close to the pixels as it gets, every speck kept). 0.5 by default, which leaves out what is smaller than 4 pixels |
| `method?` | `"areas" \| "lineart" \| "photo" \| "cutout"` | What the picture is turned into. `"areas"` by default.<br><br>- `"areas"`: filled outlines, for a drawing on paper, a logo or an icon - `"lineart"`: areas of one color where the drawing is colored in, and lines with a width for  its thin lines, for a drawing in pens or crayons that you want to change afterwards - `"photo"`: filled areas of a few colors that cover all of the picture, for a photo or a  picture with gradients - `"cutout"`: images with the paper made clear, one for each drawing on the sheet, for a photo  of a drawing in crayons or colored pencils whose texture you want to keep. `colors` and  `detail` are not used |
| `signal?` | `AbortSignal` | Stops the tracing when it is aborted: the promise is then rejected with its reason (an `AbortError`) |

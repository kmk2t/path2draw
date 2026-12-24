# Receiving drawings in your own code

Some code takes drawings and does its own thing with them: a server that accepts only the SVG it knows, a bridge that copies the fields of a shape into another store, a converter to another format. A new version of path2draw can put more into a drawing, such as texts, images or groups. It does so with new optional fields, which break no type of yours: without the steps below, your code refuses the new drawings, or drops a part of them without a word.

## What a drawing can contain

Each change of these lists is in the [changelog](../CHANGELOG.md) under **Drawings can contain more**, with the option of the drawing app that stops the screen from making the new thing.

### Fields of a shape

[`ShapeData`](reference/path2draw.md#shapedata):

| Field          | Since             | Written in the SVG as                   | Option of the app that stops it |
| -------------- | ----------------- | --------------------------------------- | ------------------------------- |
| `id`           | 0.0.10 or earlier | nothing                                 | none                            |
| `z`            | 0.0.10 or earlier | the order of the elements               | none                            |
| `d`            | 0.0.10 or earlier | `d` of a `<path>`                       | none                            |
| `style`        | 0.0.10 or earlier | the attributes below                    | none                            |
| `transform`    | 0.0.10 or earlier | `transform`                             | none                            |
| `hidden`       | 0.0.10 or earlier | the shape is left out                   | `layers: false`                 |
| `locked`       | 0.0.10 or earlier | nothing                                 | `layers: false`                 |
| `text`         | 0.0.11            | `<text>` with a `<tspan>` for each line | `tools` without `"text"`        |
| `image`        | 0.0.12            | `<image>`                               | `insertImage: false`            |
| `groups`       | 0.0.13            | `<g>` around neighboring shapes         | none                            |
| `motion`       | after 0.0.18      | nothing                                 | no `animate`                    |
| `groupMotions` | after 0.0.22      | nothing                                 | no `animate`                    |

[`ShapeText`](reference/path2draw.md#shapetext) is `value`, `size` and `family` (0.0.11), and [`ShapeImage`](reference/path2draw.md#shapeimage) is `src`, `width` and `height` (0.0.12) and `grayscale`, `sepia`, `brightness` and `contrast` (after 0.0.18; each a `<feColorMatrix>` in the `<filter>` of the shape).

[`ShapeMotion`](reference/path2draw.md#shapemotion) is `type`, `duration`, `delay` and `repeat`, and the amounts of its `type`: `x` and `y` of `"move"`, `turns` of `"rotate"`, `scale` of `"scale"`, `to` of `"fade"`, and none of `"blink"` (all after 0.0.18). `groupMotions` is an object with a `ShapeMotion` for the id of each group that moves; every id is also in the `groups` of the shape. Code that takes a shape out of a group, or gives the group a new id, changes both fields.

The options are those of [`DrawingAppOptions`](reference/path2draw-ui.md#drawingappoptions). They stop what a person can do on the screen, not what code can write: `drawing.update`, `data` and a room take every field.

### Style

[`PathStyle`](reference/path2draw.md#pathstyle), since 0.0.10 or earlier, and the shadow and the blur after 0.0.18:

| Field                            | In the SVG                                       |
| -------------------------------- | ------------------------------------------------ |
| `fillStyle`                      | `fill` (`fill="none"` on a path without it)      |
| `fillRule`                       | `fill-rule`                                      |
| `strokeStyle`                    | `stroke`                                         |
| `lineWidth`                      | `stroke-width`                                   |
| `lineCap`                        | `stroke-linecap`                                 |
| `lineJoin`                       | `stroke-linejoin`                                |
| `miterLimit`                     | `stroke-miterlimit`                              |
| `lineDash`                       | `stroke-dasharray`                               |
| `lineDashOffset`                 | `stroke-dashoffset`                              |
| `globalAlpha`                    | `fill-opacity`, `stroke-opacity`, `opacity`      |
| `shadowColor`                    | `<feFlood>` in the `<filter>` of the shape       |
| `shadowBlur`                     | `<feGaussianBlur>` in the `<filter>`, half of it |
| `shadowOffsetX`, `shadowOffsetY` | `<feOffset>` in the `<filter>`                   |
| `blur`                           | `<feGaussianBlur>` in the `<filter>`             |

### SVG of `toSVG`

| Element            | Attributes                                                                                                                                                                                           | Since             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `<svg>`            | `xmlns`, `width`, `height`, `viewBox`                                                                                                                                                                | 0.0.10 or earlier |
| `<rect>`           | the background: `width`, `height`, `fill`, and `x`, `y` (0.0.11) where it does not start at 0, 0                                                                                                     | 0.0.10 or earlier |
| `<path>`           | `d`, `transform`, `fill`, `fill-rule`, `fill-opacity`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`, `stroke-dashoffset`, `stroke-opacity` | 0.0.10 or earlier |
| `<text>`           | `transform`, `fill`, `fill-opacity`, `font-family`, `font-size`, `xml:space`                                                                                                                         | 0.0.11            |
| `<tspan>`          | `x`, `y`                                                                                                                                                                                             | 0.0.11            |
| `<image>`          | `transform`, `href`, `x`, `y`, `width`, `height`, `preserveAspectRatio`, `opacity`                                                                                                                   | 0.0.12            |
| `<g>`              | none, or `filter` (after 0.0.18) around a shape with effects                                                                                                                                         | 0.0.13            |
| `<filter>`         | `id`, `filterUnits`, `x`, `y`, `width`, `height`, `color-interpolation-filters`                                                                                                                      | after 0.0.18      |
| `<feColorMatrix>`  | `values`                                                                                                                                                                                             | after 0.0.18      |
| `<feGaussianBlur>` | `stdDeviation`                                                                                                                                                                                       | after 0.0.18      |
| `<feOffset>`       | `dx`, `dy`, `result`                                                                                                                                                                                 | after 0.0.18      |
| `<feFlood>`        | `flood-color`                                                                                                                                                                                        | after 0.0.18      |
| `<feComposite>`    | `in`, `in2`, `operator`, `result`                                                                                                                                                                    | after 0.0.18      |

A shape has a `<filter>`, right before its `<g>`, only when it has a shadow, a blur or adjusted colors. Its `id` is `p2d-` and the id of the shape, and the `<g>` refers to it with `filter="url(#p2d-…)"`. Two drawings in one page can have shapes with the same id: show each SVG as an image (`<img>`) then.

### SVG of `toAnimatedSVG`

[`toAnimatedSVG`](reference/path2draw-animate.md#toanimatedsvg) of `path2draw/animate` (after 0.0.18), and **Save as SVG** of the drawing app with `animate` (after 0.0.19), write the SVG of `toSVG`, and for the shapes with a `motion` and the groups that move (after 0.0.22) also:

- one `<style>`, the first element in the `<svg>`, with an `@media (prefers-reduced-motion:no-preference)` that holds one `@keyframes` for each shape and each group that moves. Its name is `p2d-motion-` and the id of the shape, or `p2d-group-motion-` and a number for a group.
- a `<g>` with the attribute `style="animation:…"` around each of these shapes, and on the `<g>` of each of these groups. A group with a shadow or a blur in it that moves, turns or grows has such a `<g>` around each of its shapes instead, inside the `<g>` with the `filter`.

Code that cleans an SVG usually takes both out, and the drawing stands still then. A server that wants to make its own can keep the drawing (`drawing.toJSON()`) instead.

## Check saved data in any language

`path2draw/drawing-2.schema.json` is a JSON Schema (draft 2020-12) of a saved drawing with `schema: 2`, also at <https://kmk2t.github.io/path2draw/schema/drawing-2.json>. Two rules are not in it: the key of a shape in `shapes` is its `id`, and the keys of `groupMotions` are in the `groups` of the same shape. It also counts the 200 characters of a color as code points, where path2draw counts UTF-16 code units, so it passes some strings of emoji that path2draw refuses.

## Pin the version

Depend on one exact version (`"path2draw": "X.Y.Z"`, with no `^`), and move to a new one with a change of your own, so that your type check and your tests run before the new version reaches anybody. Copies that share drawings (a page and a server, the members of a room) move together: an older version refuses a field it does not know.

## Tie your lists to the types

Write down what your code does with each field, and let TypeScript check that the list is complete:

```ts
import type { PathStyle, ShapeData, ShapeImage, ShapeText } from "path2draw";

type Handling = "kept" | "refused";

export const HANDLED = {
  id: "kept",
  z: "kept",
  d: "kept",
  style: "kept",
  transform: "kept",
  hidden: "kept", // left out of the SVG
  locked: "kept",
  text: "kept",
  image: "refused", // the app is mounted with insertImage: false
  groups: "kept",
  motion: "kept", // not in the SVG of toSVG
  groupMotions: "kept", // not in the SVG of toSVG
} as const satisfies Record<keyof ShapeData, Handling>;

export const HANDLED_STYLE = {
  fillStyle: "kept",
  fillRule: "kept",
  strokeStyle: "kept",
  lineWidth: "kept",
  lineCap: "kept",
  lineJoin: "kept",
  miterLimit: "kept",
  lineDash: "kept",
  lineDashOffset: "kept",
  globalAlpha: "kept",
  shadowColor: "refused",
  shadowBlur: "refused",
  shadowOffsetX: "refused",
  shadowOffsetY: "refused",
  blur: "refused",
} as const satisfies Record<keyof PathStyle, Handling>;

export const HANDLED_TEXT = {
  value: "kept",
  size: "kept",
  family: "kept",
} as const satisfies Record<keyof ShapeText, Handling>;

export const HANDLED_IMAGE = {
  src: "refused",
  width: "refused",
  height: "refused",
  grayscale: "refused",
  sepia: "refused",
  brightness: "refused",
  contrast: "refused",
} as const satisfies Record<keyof ShapeImage, Handling>;
```

When path2draw adds a field, `tsc` fails on the list that misses it. `HANDLED_STYLE` matters as much as the others: a new field of the style can be a new attribute in the SVG.

`ShapeMotion` is a union, with other fields for each `type`: list the fields of one of them with `Extract<ShapeMotion, { type: "move" }>`, and the types with `ShapeMotion["type"]`.

A list only says what you mean to do. Add a test that runs the code itself (it needs no browser):

- A drawing with every `"kept"` field goes through your code and comes out whole.
- For every `"refused"` field, the option of the app that stops it is set.

The types do not show a new value of a field (one more font family, say), so read **Drawings can contain more** when you update.

## What happens to a field that is not known

A version that gets a field from a newer one, or from anywhere else, refuses it:

- `room.receive` skips each shape it cannot read, writes the others and returns `false`.
- `draw` with `data` throws a [`ValidationError`](reference/path2draw.md#validationerror) for the whole drawing, and so does `drawing.update` for its call.
- The drawing app with `storageKey` starts blank when the saved drawing has such a field. It says so in a notice and keeps the saved drawing: nothing new is saved under the key until you remove it, and the newer version opens the drawing again. 0.0.14 and earlier write over it with the next change, so do not go back to one of them while drawings of a newer version are saved.

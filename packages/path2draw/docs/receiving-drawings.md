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
| `motion`       | 0.0.19            | nothing                                 | no `animate`                    |
| `groupMotions` | 0.0.23            | nothing                                 | no `animate`                    |
| `filter`       | 0.0.39            | nothing                                 | none                            |
| `groupFilters` | 0.0.39            | nothing                                 | none                            |

[`ShapeText`](reference/path2draw.md#shapetext) is `value`, `size` and `family` (0.0.11), and [`ShapeImage`](reference/path2draw.md#shapeimage) is `src`, `width` and `height` (0.0.12) and `grayscale`, `sepia`, `brightness` and `contrast` (0.0.19; each a `<feColorMatrix>` in the `<filter>` of the shape).

[`ShapeMotion`](reference/path2draw.md#shapemotion) is `type`, `duration`, `delay` and `repeat`, and the amounts of its `type`: `x` and `y` of `"move"`, `turns` of `"rotate"`, `scale` of `"scale"`, `to` of `"fade"`, and none of `"blink"` (all 0.0.19) and `"draw"` (0.0.33), which can have an `order`. Since 0.0.38, `"draw"` can have a `to` too, the `to` of both can be `"in-out"`, with an optional `stay`, and every kind can have an `easing`. Since 0.0.39 there is `"morph"`, whose `d` is the form the shape turns into, or comes from when its `to` is `"in"` or `"in-out"`, as path data in the same units as the `d` of the shape: code that changes the `d` of a shape changes this one too. Since 0.0.40 a group of two shapes can have a `"morph"` in `groupMotions`, without a `d`: the lower of the two turns into the upper one, and a program that draws the shapes itself leaves the upper one out. `groupMotions` is an object with a `ShapeMotion` for the id of each group that moves; every id is also in the `groups` of the shape. Code that takes a shape out of a group, or gives the group a new id, changes both fields.

[`ShapeFilter`](reference/path2draw.md#shapefilter) (0.0.39) has the same fields for every `type` (`"glitch"` and `"mosaic"`): `amount`, `to`, `stay`, `duration`, `delay`, `repeat` and `easing`. `filter` is an array with at least one of them, and each `type` at most once. `groupFilters` has such an array by the id of each group of the shape that has filters, the same one in every shape of the group.

The options are those of [`DrawingAppOptions`](reference/path2draw-ui.md#drawingappoptions). They stop what a person can do on the screen, not what code can write: `drawing.update`, `data` and a room take every field.

### Style

[`PathStyle`](reference/path2draw.md#pathstyle), since 0.0.10 or earlier, and the shadow and the blur since 0.0.19:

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
| `<g>`              | none, or `filter` (0.0.19) around a shape with effects                                                                                                                                               | 0.0.13            |
| `<filter>`         | `id`, `filterUnits`, `x`, `y`, `width`, `height`, `color-interpolation-filters`                                                                                                                      | 0.0.19            |
| `<feColorMatrix>`  | `values`                                                                                                                                                                                             | 0.0.19            |
| `<feGaussianBlur>` | `stdDeviation`                                                                                                                                                                                       | 0.0.19            |
| `<feOffset>`       | `dx`, `dy`, `result`                                                                                                                                                                                 | 0.0.19            |
| `<feFlood>`        | `flood-color`                                                                                                                                                                                        | 0.0.19            |
| `<feComposite>`    | `in`, `in2`, `operator`, `result`                                                                                                                                                                    | 0.0.19            |

A shape has a `<filter>`, right before its `<g>`, only when it has a shadow, a blur or adjusted colors. Its `id` is `p2d-` and the id of the shape, and the `<g>` refers to it with `filter="url(#p2d-…)"`. Two drawings in one page can have shapes with the same id: show each SVG as an image (`<img>`) then.

With `theme: "auto"`, also what **Save as SVG** of the drawing app writes when the person chooses it, the SVG starts with a `<style>` that has `@media (prefers-color-scheme:dark)` (or `light`), and what changes its color has a `class` that starts with `p2d-dark-` (or `p2d-light-`). Without them the colors are as drawn.

### SVG of `toAnimatedSVG`

[`toAnimatedSVG`](reference/path2draw-animate.md#toanimatedsvg) of `path2draw/animate` (0.0.19), and **Save as SVG** of the drawing app with `animate` (0.0.20), write the SVG of `toSVG`, and for the shapes with a `motion` and the groups that move (0.0.23) also:

- one `<style>`, the first element in the `<svg>`, with an `@media (prefers-reduced-motion:reduce)` that stops what has the class `p2d-moving`. It has nothing of the drawing in it.
- a `<g class="p2d-moving">` around each of these shapes, and on the `<g>` of each of these groups. A group with a shadow or a blur in it that moves, turns or grows has such a `<g>` around each of its shapes instead, inside the `<g>` with the `filter`. Its first elements are what moves it: an `<animate>` of the `opacity`, with a `<set>` before it when it begins later, or one or two `<animateTransform>`.
- for a shape that is drawn as if by a pen (the `motion` `"draw"`, of the shape or of a group it is in, 0.0.33) no such `<g>`, but a `<mask>` before it for its fill, text or image, and one for its line, with a `<g>` and `<path>`s with the class `p2d-moving` in it, each with an `<animate>` of the `stroke-dashoffset`: one for each line of its path and each line of its text. The shape has the attribute `mask`, and is two `<path>`s when it has a fill and a line.
- for a shape that turns into another (the `motion` `"morph"`, 0.0.39) no such `<g>`, but two `<path>`s: one with the class `p2d-morphing` and an `<animate>` of the `d` in it (with a `<set>` before it when it begins later from the other form), and the shape as it is, with the class `p2d-at-rest` and `display="none"`. The `<style>` shows the second in place of the first for a person who asked for less motion. For the morph of a group (0.0.40), the first also has an `<animate>` of `fill`, `fill-opacity`, `stroke`, `stroke-opacity` and `stroke-width`, each only when it changes, and with `theme: "auto"` there can be two of these `<path>`s, with the classes `p2d-only-light` and `p2d-only-dark`. The upper shape of the group is not in the SVG, also in that of `drawing.toSVG`.

- for a shape or group with a `filter` (0.0.39), a `<filter>` for each, and after it a `<g class="p2d-moving">` with an `<animate>` of the attribute `filter`, which puts it on and takes it off, and sometimes a `<set>` after it. The ids are `p2d-glitch-` and `p2d-mosaic-` with the id of the shape, or with `group-` and the ids of the groups from the outermost to that one, with `-` between them. A group that has a shape of another group between its shapes is in several parts, and its `<filter>` is only in the first. In the `<filter>` are `<feFlood>`, `<feComposite>`, `<feOffset>`, `<feMerge>` with `<feMergeNode>`, `<feGaussianBlur>`, `<feTile>`, `<feComponentTransfer>` with `<feFuncA>`, and `<feMorphology>`, some of them with an `<animate>` or a `<set>`. A second `@media (prefers-reduced-motion:reduce)` in the `<style>` takes the filters off.

The attributes of the elements that move something are `attributeName`, `type`, `additive`, `values`, `keyTimes`, `calcMode`, `keySplines`, `begin`, `dur`, `repeatCount`, `fill` and `to`. Up to 0.0.36 the motions were CSS `@keyframes` instead.

Code that cleans an SVG often takes the animations out, and the drawing stands still then. If it takes out only the `<style>`, the drawing moves also for a person who asked for less motion. A server that wants to make its own can keep the drawing (`drawing.toJSON()`) instead.

## Check the data you receive

A JSON Schema checks saved data without a canvas: see [The format of a saved drawing](format.md#check-a-drawing-without-a-canvas).

## Tie your lists to the types

Write down what your code does with each field, and let TypeScript check that the list is complete:

```ts
import type { ShapeData } from "path2draw";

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
  filter: "kept", // not in the SVG of toSVG
  groupFilters: "kept", // not in the SVG of toSVG
} as const satisfies Record<keyof ShapeData, Handling>;
```

When path2draw adds a field, `tsc` fails on the list that misses it. Make such a list for [`PathStyle`](reference/path2draw.md#pathstyle) (a new field of the style can be a new attribute in the SVG), [`ShapeText`](reference/path2draw.md#shapetext) and [`ShapeImage`](reference/path2draw.md#shapeimage) too. `ShapeMotion` is a union, with other fields for each `type`: list the fields of one of them with `Extract<ShapeMotion, { type: "move" }>`, and the types with `ShapeMotion["type"]`.

The types do not show a new value of a field (one more font family, say), so read **Drawings can contain more** when you update.

## What happens to a field that is not known

A version that gets a field from a newer one, or from anywhere else, refuses it, so update the copies that share drawings (a page and a server, the members of a room) together:

- `room.receive` skips each shape it cannot read, writes the others and returns `false`.
- `draw` with `data` throws a [`ValidationError`](reference/path2draw.md#validationerror) for the whole drawing, and so does `drawing.update` for its call.
- The drawing app with `storageKey` starts blank when the saved drawing has such a field. It says so in a notice and keeps the saved drawing: nothing new is saved under the key until you remove it, and the newer version opens the drawing again. 0.0.14 and earlier write over it with the next change, so do not go back to one of them while drawings of a newer version are saved.

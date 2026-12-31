<!-- A copy of the README.md of the repository, made by scripts/readme-copy.mjs. Edit that file, then run bun run readme. -->

<h1 align="center">
  <a href="https://kmk2t.github.io/path2draw/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/kmk2t/path2draw/raw/main/media/logo-dark.svg">
    <img src="https://github.com/kmk2t/path2draw/raw/main/media/logo-light.svg" width="440" alt="path2draw">
  </picture></a>
</h1>

Draw by hand on a `<canvas>` with undo, text and images. No dependencies.

[![CI](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg)](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![npm](https://img.shields.io/npm/v/path2draw)](https://www.npmjs.com/package/path2draw)

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.webp" width="560" alt="The drawing app: the pen writes “hello”, the rounded rectangle tool, picked from the shapes menu, draws a frame and the details fill it with pale blue, the pen draws a house on it, the select tool moves the frame and pulls up the top of the roof, a click on a color recolors it, the trim tool rubs out a piece of a line, and undo brings it back"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.png" width="175" alt="The same app on a phone, drawn with a finger: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
</p>

**[Try the demo](https://kmk2t.github.io/path2draw/)** · **[Examples](https://kmk2t.github.io/path2draw/examples/)**

## Usage

```sh
npm install path2draw   # or: pnpm add path2draw / bun add path2draw
```

The whole drawing app, its CSS included, in an element with a height:

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

In the app and in code, shapes can be moved, resized, rotated, lined up, duplicated and grouped, and can have a shadow or a blur; pictures can be made grayscale or sepia, or get another brightness or contrast.

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/examples/app-inspector/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/effects.png" width="560" alt="The drawing app with Effects open for the selected picture: switches and sliders for Shadow, Blur, Grayscale, Sepia, Brightness and Contrast. On the paper, a line is blurred, a rectangle has a shadow, and the picture is sepia with a shadow"></a>
</p>

The package is ESM-only and draws only in a browser. To try it without installing, import `https://kmk2t.github.io/path2draw/path2draw.js` in a page: [Getting started](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/getting-started.md#without-a-bundler).

- `path2draw/ui`: [`mountDrawingApp`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#mountdrawingapp) puts the app in an element, and [`openDrawingAppDialog`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#opendrawingappdialog) opens it in a dialog. Their options and callbacks: [`DrawingAppOptions`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#drawingappoptions).
- `path2draw`: [`draw`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw.md#draw) draws on your own `<canvas>`, with your own UI and the tools you give it (`penTool`, `eraserTool`, `shapeTool`, `textTool`, `moveTool`, `editTool` and more), undo, saving and export. Without `width` and `height` it is an infinite canvas; with them, a sheet of that size.
- `path2draw/room`: [`createRoom`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-room.md#createroom) keeps copies of one drawing in step while people draw together, over a connection you bring.
- `path2draw/agent`: [`registerDrawingTools`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-agent.md#registerdrawingtools) gives an AI agent tools to read, change, undo and export the drawing: through WebMCP in a browser that has it, or called from your own code. See [how to use it, with Claude too](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/agent.md).
- `path2draw/trace`: [`traceImage`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-trace.md#traceimage) turns a photo of a drawing on paper, a logo or another picture into shapes: filled areas, line art, a photo in a few colors, or a cutout without the paper. The app has this as **Convert to shapes**, without an option.
- `path2draw/animate`: [`animate`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-animate.md#animate) plays the motions of shapes and groups on the canvas (they move, turn, grow, fade, blink or are drawn as if by a pen), and [`toAnimatedSVG`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-animate.md#toanimatedsvg) exports the drawing as an SVG that moves. Give `animate` to the app, and it has a Play button and lets people choose the motions.
- `path2draw/schema/drawing/v2`: `drawingSchema`, the [JSON Schema of a saved drawing](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/format.md), to check one on a server too.

For React, there are [two components to copy](https://github.com/kmk2t/path2draw/tree/main/demo/examples/react), with notes for SSR frameworks (Next.js, Nuxt, SvelteKit).

## Examples

| Example                                                                               | What it shows                                                               | Imports                             |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------- |
| [Drawing app](https://kmk2t.github.io/path2draw/examples/app/)                        | The whole app in one call                                                   | `path2draw/ui`                      |
| [Open in a dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/)        | The app in a dialog, which gives back the drawing                           | `path2draw/ui`                      |
| [Annotate an image](https://kmk2t.github.io/path2draw/examples/annotate-image/)       | Draw on a picture, and save both as one PNG                                 | `path2draw/ui`                      |
| [Sign and send](https://kmk2t.github.io/path2draw/examples/sign-and-send/)            | A signature field that sends a PNG                                          | `path2draw/ui`                      |
| [Your own look](https://kmk2t.github.io/path2draw/examples/app-theme/)                | The sizes, corners, shadows and accent color of the app, with CSS variables | `path2draw/ui`                      |
| [Your own toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/)           | A plain canvas with buttons of your own                                     | `path2draw`                         |
| [Groups](https://kmk2t.github.io/path2draw/examples/groups/)                          | Group shapes, then copy and resize the group                                | `path2draw`, `path2draw/ui`         |
| [Shadows, blur and image colors](https://kmk2t.github.io/path2draw/examples/effects/) | Effects on shapes and pictures                                              | `path2draw`                         |
| [Draw with someone else](https://kmk2t.github.io/path2draw/examples/room/)            | Two copies of one drawing that follow each other                            | `path2draw`, `path2draw/room`       |
| [Trace a picture](https://kmk2t.github.io/path2draw/examples/trace/)                  | A photo of a drawing, or a logo, turned into shapes                         | `path2draw`, `path2draw/trace`      |
| [Convert an image to shapes](https://kmk2t.github.io/path2draw/examples/app-trace/)   | The same in the app, with a preview                                         | `path2draw`, `path2draw/ui`         |
| [Shapes that move](https://kmk2t.github.io/path2draw/examples/animate/)               | Motions on the canvas, and in an SVG file                                   | `path2draw`, `path2draw/animate`    |
| [Give shapes a motion](https://kmk2t.github.io/path2draw/examples/app-animate/)       | Choose the motions in the app                                               | `path2draw/ui`, `path2draw/animate` |

[All the examples](https://kmk2t.github.io/path2draw/examples/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples)): one use, or one feature, on each page.

## Docs

- [Reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/README.md): every function and type, with what it does and the example pages that use it, made from the source.
- [Getting started](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/getting-started.md): install it and draw.
- [Questions and help](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/faq.md): [build settings](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/faq.md#build), and what to do when something does not work.
- Guides: [shapes in code](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/shapes-in-code.md), [keys, undo and redo](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/keys-and-undo.md), [saving and restoring](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/saving.md), [the format of a saved drawing](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/format.md), [export and upload](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/export.md), [errors](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/errors.md), [phones and tablets](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/touch-screens.md), [accessibility](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/accessibility.md), [AI agent tools](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/agent.md).
- [Receiving drawings in your own code](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/receiving-drawings.md): what a drawing can contain, and how to notice when a new version adds to it.
- [Compared with other libraries](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/comparison.md), and when to use something else.
- [Changelog](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/CHANGELOG.md). The version is 0.x, so the API may change in any release; saved drawings stay readable.

## License

[MIT](LICENSE).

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

Use **Insert image**, paste a picture with Ctrl/⌘+V, or drop an image file on the app. Set `insertImage: false` to turn off all three.

In the app and in code, shapes can be moved, resized, rotated, lined up, duplicated and grouped ([example](https://kmk2t.github.io/path2draw/examples/groups/)), and can have a shadow or a blur; pictures can be made grayscale or sepia, or get another brightness or contrast ([example](https://kmk2t.github.io/path2draw/examples/effects/)).

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/examples/app-inspector/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/effects.png" width="560" alt="The drawing app with Effects open for the selected picture: switches and sliders for Shadow, Blur, Grayscale, Sepia, Brightness and Contrast. On the paper, a line is blurred, a rectangle has a shadow, and the picture is sepia with a shadow"></a>
</p>

ESM-only, and it draws only in a browser (needs a bundler, or try `https://kmk2t.github.io/path2draw/path2draw.js`): [Getting started](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/getting-started.md).

- `path2draw/ui`: [`mountDrawingApp`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#mountdrawingapp) puts the app in an element, and [`openDrawingAppDialog`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#opendrawingappdialog) opens it in a dialog. Their options and callbacks: [`DrawingAppOptions`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#drawingappoptions).
- `path2draw`: [`draw`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw.md#draw) draws on your own `<canvas>`, with your own UI and the tools you give it (`penTool`, `eraserTool`, `shapeTool`, `textTool`, `moveTool`, `editTool` and more), undo, saving and export. Without `width` and `height` it is an infinite canvas; with them, a sheet of that size. See [the reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw.md) and [the examples of each feature](https://kmk2t.github.io/path2draw/examples/#features).
- `path2draw/room`: [`createRoom`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-room.md#createroom) joins copies of one drawing, over a connection you bring ([example](https://kmk2t.github.io/path2draw/examples/room/)).

- `path2draw/agent`: [`registerDrawingTools`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-agent.md#registerdrawingtools) gives the AI agent of the browser tools to read the drawing and add, change, remove, undo and export shapes, through WebMCP: see [how to use it, with Claude too](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/agent.md).
- `path2draw/trace`: [`traceImage`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-trace.md#traceimage) turns a drawing on paper, taken with a phone, a logo of a few colors or a photo into shapes that move as one group (filled areas, or line art: areas of one color and lines with a width): try it in [the example](https://kmk2t.github.io/path2draw/examples/trace/). The app converts a selected image into line art, a cutout or a photo in a few colors without an option ([example](https://kmk2t.github.io/path2draw/examples/app-trace/)).
- `path2draw/animate`: [`animate`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-animate.md#animate) plays the motions of shapes and groups on the canvas (they move, turn, grow, fade, blink or are drawn as if by a pen), and [`toAnimatedSVG`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-animate.md#toanimatedsvg) exports the drawing as an SVG that moves: try it in [the example](https://kmk2t.github.io/path2draw/examples/animate/). Give `animate` to the app, and it has a Play button and lets people choose the motions ([example](https://kmk2t.github.io/path2draw/examples/app-animate/)).

These six import paths are all the code of the package. Beside them, `path2draw/schema/drawing/v2` is the [JSON Schema of a saved drawing](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/format.md), for a server too. React, Vue, Svelte and SSR frameworks: [examples/react](https://github.com/kmk2t/path2draw/tree/main/demo/examples/react).

## Docs

- [Reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/README.md): every function and type, with what it does and the example pages that use it, made from the source.
- [Examples](https://kmk2t.github.io/path2draw/examples/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples)): one use, or one feature, on each page.
- [Getting started](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/getting-started.md): install it and draw.
- [Questions and help](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/faq.md): [build settings](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/faq.md#build), and what to do when something does not work.
- Guides: [shapes in code](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/shapes-in-code.md), [keys, undo and redo](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/keys-and-undo.md), [saving and restoring](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/saving.md), [the format of a saved drawing](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/format.md), [export and upload](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/export.md), [errors](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/errors.md), [phones and tablets](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/touch-screens.md), [accessibility](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/accessibility.md), [AI agent tools](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/agent.md).
- [Receiving drawings in your own code](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/receiving-drawings.md): what a drawing can contain, and how to notice when a new version adds to it.
- [Compared with other libraries](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/comparison.md), and when to use something else.
- [Changelog](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/CHANGELOG.md). The version is 0.x, so the API may change in any release.

## License

[MIT](LICENSE).

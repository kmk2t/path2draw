<!-- A copy of the README.md of the repository, made by scripts/readme-copy.mjs. Edit that file, then run bun run readme. -->

<h1 align="center">
  <a href="https://kmk2t.github.io/path2draw/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/kmk2t/path2draw/raw/main/media/logo-dark.svg">
    <img src="https://github.com/kmk2t/path2draw/raw/main/media/logo-light.svg" width="474" alt="path2draw">
  </picture></a>
</h1>

Put a drawing app in your web page, or draw by hand on your own `<canvas>`: pen, shapes, text, images and undo. No dependencies, no framework.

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

<h2 id="examples"><picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="https://github.com/kmk2t/path2draw/raw/main/media/heading-narrow-dark.svg">
  <source media="(max-width: 767px)" srcset="https://github.com/kmk2t/path2draw/raw/main/media/heading-narrow-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="https://github.com/kmk2t/path2draw/raw/main/media/heading-wide-dark.svg">
  <img src="https://github.com/kmk2t/path2draw/raw/main/media/heading-wide-light.svg" alt="Examples">
</picture></h2>

| Example                                                                                            | What it shows                                                               | Imports                             |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------- |
| [Drawing app](https://kmk2t.github.io/path2draw/examples/app/)                                     | The whole app in one call                                                   | `path2draw/ui`                      |
| [Open in a dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/)                     | The app in a dialog, which gives back the drawing                           | `path2draw/ui`                      |
| [Annotate an image](https://kmk2t.github.io/path2draw/examples/annotate-image/)                    | Draw on a picture, and save both as one PNG                                 | `path2draw/ui`                      |
| [Sign and send](https://kmk2t.github.io/path2draw/examples/sign-and-send/)                         | A signature field that sends a PNG                                          | `path2draw/ui`                      |
| [Your own look](https://kmk2t.github.io/path2draw/examples/app-theme/)                             | The sizes, corners, shadows and accent color of the app, with CSS variables | `path2draw/ui`                      |
| [Your own toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/)                        | A plain canvas with buttons of your own                                     | `path2draw`                         |
| [Groups](https://kmk2t.github.io/path2draw/examples/groups/)                                       | Group shapes, then copy and resize the group                                | `path2draw`, `path2draw/ui`         |
| [Shadows, blur and image colors](https://kmk2t.github.io/path2draw/examples/effects/)              | Effects on shapes and pictures                                              | `path2draw`                         |
| [Draw with someone else](https://kmk2t.github.io/path2draw/examples/room/)                         | Two copies of one drawing that follow each other                            | `path2draw`, `path2draw/room`       |
| [Trace a picture](https://kmk2t.github.io/path2draw/examples/trace/)                               | A photo of a drawing, or a logo, turned into shapes                         | `path2draw`, `path2draw/trace`      |
| [Convert an image to shapes](https://kmk2t.github.io/path2draw/examples/app-trace/)                | The same in the app, with a preview                                         | `path2draw`, `path2draw/ui`         |
| [Shapes that move](https://kmk2t.github.io/path2draw/examples/animate/)                            | Motions on the canvas, and in an SVG file                                   | `path2draw`, `path2draw/animate`    |
| [Give shapes a motion](https://kmk2t.github.io/path2draw/examples/app-animate/)                    | Choose the motions in the app                                               | `path2draw/ui`, `path2draw/animate` |
| [A heading for your README that moves](https://kmk2t.github.io/path2draw/examples/readme-heading/) | Draw a picture, and get the SVG images and the HTML to paste                | `path2draw`, `path2draw/animate`    |
| [React](https://github.com/kmk2t/path2draw/tree/main/demo/examples/react)                          | Two components to copy, and notes for SSR frameworks                        | `path2draw`, `path2draw/ui`         |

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

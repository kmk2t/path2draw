<!-- A copy of the README.md of the repository, made by scripts/readme-copy.mjs. Edit that file, then run bun run readme. -->

# path2draw

Hand drawing on a `<canvas>`, with undo. Every shape is a `Path2D`. No dependencies.

[![CI](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg)](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![npm](https://img.shields.io/npm/v/path2draw)](https://www.npmjs.com/package/path2draw)

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.webp" width="560" alt="The drawing app: the pen writes “hello”, the rounded rectangle tool, picked from the shapes menu, draws a frame and the edit tool fills it with pale blue, the pen draws a house on it, the move tool moves the frame, the edit tool pulls up the top of the roof, a click on a color recolors it, the trim tool rubs out a piece of a line, and undo brings it back"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.png" width="175" alt="The same app on a phone, drawn with a finger: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
</p>

**[Try the demo](https://kmk2t.github.io/path2draw/)** · **[Examples](https://kmk2t.github.io/path2draw/examples/)**

## Basic usage

```sh
npm install path2draw   # or: pnpm add path2draw / bun add path2draw
```

ESM-only, browser-only (needs a bundler, or try `https://kmk2t.github.io/path2draw/path2draw.js`). Setup for npm, pnpm, Yarn and Bun: [Install](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/install.md). What each import gives: [Entry points](#entry-points).

## Just drawing, with your own UI

```html example=own-ui
<canvas style="width: 100%; height: 400px"></canvas>
<button type="button" id="undo">Undo</button>
```

```ts example=own-ui
import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, { tool: penTool() });
drawing.color = "#e03131";
document.querySelector("#undo")!.addEventListener("click", () => drawing.undo());
```

The other tools, saving and export: [API reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/api.md).

## The full drawing app

```ts example=app
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

The app fills `#app`, an element with a height. `storageKey` keeps the drawing for the next visit. Options and callbacks: [The drawing app](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/ui.md). Or open it in a dialog: `await openDrawingAppDialog()` ([how](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/ui.md#open-it-in-a-dialog)).

## Examples

One use on each page, in one short script:

- [Your own toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/own-toolbar)): buttons of your own for the pen, the eraser, the color, Undo and Clear.
- [Sign and send](https://kmk2t.github.io/path2draw/examples/sign-and-send/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/sign-and-send)): a signature field and a Send button that sends the PNG.
- [Save and restore](https://kmk2t.github.io/path2draw/examples/save-and-restore/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/save-and-restore)): save after every change, and go on from it next time.
- [Annotate an image](https://kmk2t.github.io/path2draw/examples/annotate-image/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/annotate-image)): draw on a picture, zoom in on it, and save both as one PNG.
- [Export and upload](https://kmk2t.github.io/path2draw/examples/export-and-upload/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/export-and-upload)): take the SVG or PNG file in `onExport` instead of the download.
- [Open in a dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/open-in-dialog)): two buttons that open the app in a dialog, full screen or small, and show the drawing after Done.
- [Zoom and resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/zoom-and-resize)): zoom with buttons of your own and a pinch, and resize a shape by its corners.
- [Japanese and dark](https://kmk2t.github.io/path2draw/examples/japanese-dark/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/japanese-dark)): the app in Japanese and in dark colors.

React, Vue, Svelte (and SSR frameworks such as Next.js, Nuxt, SvelteKit): [examples/react](https://github.com/kmk2t/path2draw/tree/main/demo/examples/react). Shorter snippets: [Recipes](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/recipes.md).

## Entry points

| Entry          | What you can do                                                                                       | More                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `path2draw`    | Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export                    | [API reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/api.md)  |
| `path2draw/ui` | The whole drawing app in one call, its CSS included, with `mountDrawingApp` or `openDrawingAppDialog` | [The drawing app](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/ui.md) |

There is no other: `package.json` exports only these two import paths, so no other file of the package (such as one in `dist/`) can be imported. [Every name](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/README.md) lists what each of them exports.

## Docs

- [API reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/api.md): tools, undo, shapes, selection, export and saving, errors.
- [The drawing app](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/ui.md): every option of `mountDrawingApp`, the keys, the layout.
- [Recipes](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/recipes.md): color pickers, keys, downloads, phones.
- [Install](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/install.md): the release file, the registry, and when the install fails.
- [Compared with other libraries](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/comparison.md), and when to use something else.
- [Every name](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/README.md): the signature and the doc comment of each function and type, made from the source.
- [Changelog](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/CHANGELOG.md). The version is 0.x, so the API may change in any release.

## License

[MIT](LICENSE).

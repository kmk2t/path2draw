# path2draw

Hand drawing on a `<canvas>`, with undo. Every shape is a `Path2D`. No dependencies.

[![CI](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg)](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![npm](https://img.shields.io/npm/v/path2draw)](https://www.npmjs.com/package/path2draw)

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="media/demo.webp" width="560" alt="The drawing app: the pen writes “hello”, the rounded rectangle tool, picked from the shapes menu, draws a frame and the edit tool fills it with pale blue, the pen draws a house on it, the move tool moves the frame, the edit tool pulls up the top of the roof, a click on a color recolors it, the trim tool rubs out a piece of a line, and undo brings it back"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="media/demo.png" width="175" alt="The same app on a phone, drawn with a finger: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
</p>

**[Try the demo](https://kmk2t.github.io/path2draw/)** · **[Examples](https://kmk2t.github.io/path2draw/examples/)**

## Basic usage

```sh
npm install path2draw   # or: pnpm add path2draw / bun add path2draw
```

ESM-only, browser-only (needs a bundler, or try `https://kmk2t.github.io/path2draw/path2draw.js`). Setup for npm, pnpm, Yarn and Bun: [Install](packages/path2draw/docs/install.md). What each import gives: [Entry points](#entry-points).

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

The other tools, saving and export: [API reference](packages/path2draw/docs/api.md).

## The full drawing app

```ts example=app
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

The app fills `#app`, an element with a height. `storageKey` keeps the drawing for the next visit. Options and callbacks: [The drawing app](packages/path2draw/docs/ui.md). Or open it in a dialog: `await openDrawingAppDialog()` ([how](packages/path2draw/docs/ui.md#open-it-in-a-dialog)).

## Examples

One use on each page, in one short script:

- [Your own toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/) ([source](demo/examples/own-toolbar)): buttons of your own for the pen, the eraser, the color, Undo and Clear.
- [Sign and send](https://kmk2t.github.io/path2draw/examples/sign-and-send/) ([source](demo/examples/sign-and-send)): a signature field and a Send button that sends the PNG.
- [Save and restore](https://kmk2t.github.io/path2draw/examples/save-and-restore/) ([source](demo/examples/save-and-restore)): save after every change, and go on from it next time.
- [Annotate an image](https://kmk2t.github.io/path2draw/examples/annotate-image/) ([source](demo/examples/annotate-image)): draw on a picture, zoom in on it, and save both as one PNG.
- [Export and upload](https://kmk2t.github.io/path2draw/examples/export-and-upload/) ([source](demo/examples/export-and-upload)): take the SVG or PNG file in `onExport` instead of the download.
- [Open in a dialog](https://kmk2t.github.io/path2draw/examples/open-in-dialog/) ([source](demo/examples/open-in-dialog)): two buttons that open the app in a dialog, full screen or small, and show the drawing after Done.
- [Zoom and resize](https://kmk2t.github.io/path2draw/examples/zoom-and-resize/) ([source](demo/examples/zoom-and-resize)): zoom with buttons of your own and a pinch, and resize a shape by its corners.
- [Japanese and dark](https://kmk2t.github.io/path2draw/examples/japanese-dark/) ([source](demo/examples/japanese-dark)): the app in Japanese and in dark colors.

React, Vue, Svelte (and SSR frameworks such as Next.js, Nuxt, SvelteKit): [examples/react](demo/examples/react). Shorter snippets: [Recipes](packages/path2draw/docs/recipes.md).

## Entry points

| Entry          | What you can do                                                                                       | More                                             |
| -------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `path2draw`    | Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export                    | [API reference](packages/path2draw/docs/api.md)  |
| `path2draw/ui` | The whole drawing app in one call, its CSS included, with `mountDrawingApp` or `openDrawingAppDialog` | [The drawing app](packages/path2draw/docs/ui.md) |

There is no other: `package.json` exports only these two import paths, so no other file of the package (such as one in `dist/`) can be imported. [Every name](packages/path2draw/docs/reference/README.md) lists what each of them exports.

## Docs

- [API reference](packages/path2draw/docs/api.md): tools, undo, shapes, selection, export and saving, errors.
- [The drawing app](packages/path2draw/docs/ui.md): every option of `mountDrawingApp`, the keys, the layout.
- [Recipes](packages/path2draw/docs/recipes.md): color pickers, keys, downloads, phones.
- [Install](packages/path2draw/docs/install.md): the release file, the registry, and when the install fails.
- [Compared with other libraries](packages/path2draw/docs/comparison.md), and when to use something else.
- [Every name](packages/path2draw/docs/reference/README.md): the signature and the doc comment of each function and type, made from the source.
- [Changelog](packages/path2draw/CHANGELOG.md). The version is 0.x, so the API may change in any release.

## License

[MIT](LICENSE).

## Development

| Folder                                     | What it is                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/path2draw`](packages/path2draw) | The package `path2draw`: the library (`src`) and its docs (`docs`: the pages and the code of the examples). Its README is a copy of this one (`bun run readme`). |
| [`media`](media)                           | The pictures of the READMEs. Not published.                                                                                                                      |
| [`demo`](demo)                             | The site on GitHub Pages: the demo page, and the example pages in [`demo/examples`](demo/examples). Not published.                                               |
| [`lint`](lint)                             | Where each file goes and what it may import, as plugins of Biome ([What the lint checks](CONTRIBUTING.md#what-the-lint-checks)). Not published.                  |

The repository is a Bun workspace. You need Node 24 or newer and Bun (the version is pinned in `package.json`). From the root of the repository:

```sh
bun install --frozen-lockfile
bun run check           # lint, typecheck, test, build, docs check (API report, sizes, README copy), pack check, demo build
bun run check:browser   # the tests in real browsers (CI runs them only in Release)
bun run demo            # builds path2draw and serves the demo, and the examples under /examples/
bun run docs            # makes the parts of the docs that come from the code, and the copy of this README
```

Issues are welcome; pull requests from outside contributors are not accepted. See [CONTRIBUTING.md](CONTRIBUTING.md) for the details and for releasing.

# path2draw

Hand drawing on a `<canvas>`, with undo. Every shape is a `Path2D`. No dependencies.

[![CI](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg)](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![npm](https://img.shields.io/npm/v/path2draw)](https://www.npmjs.com/package/path2draw)

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="packages/path2draw/docs/images/demo.webp" width="560" alt="The drawing app: the pen writes “hello”, the rounded rectangle tool, picked from the shapes menu, draws a frame and the edit tool fills it with pale blue, the pen draws a house on it, the move tool moves the frame, the edit tool pulls up the top of the roof, a click on a color recolors it, the trim tool rubs out a piece of a line, and undo brings it back"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="packages/path2draw/docs/images/demo.png" width="175" alt="The same app on a phone, drawn with a finger: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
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
- [Pen pressure](https://kmk2t.github.io/path2draw/examples/pen-pressure/) ([source](demo/examples/pen-pressure)): ink that gets wider where the pen presses harder, with the outline of perfect-freehand.
- [Japanese and dark](https://kmk2t.github.io/path2draw/examples/japanese-dark/) ([source](demo/examples/japanese-dark)): the app in Japanese and in dark colors.

React, Vue, Svelte (and SSR frameworks such as Next.js, Nuxt, SvelteKit): [examples/react](demo/examples/react). Shorter snippets: [Recipes](packages/path2draw/docs/recipes.md).

## Command line: `p2d`

The package has a command, `p2d` (requires Node.js 22+; zero runtime dependencies). It prints a URL, waits until someone draws on that page (in a browser on this computer, or on a phone on the same Wi-Fi) and presses Done, then saves `drawing.png` and prints its path (`--format svg` or `--format both` also or only saves `drawing.svg`). A coding agent uses it to ask you for a sketch.

```sh
npm install -g path2draw   # or: pnpm add -g path2draw
p2d --description "Sketch the login screen"
```

The paper starts at 1280×960. The buttons at the top of the page swap its width and height or let you enter dimensions from 100 to 4000 pixels per side. The PNG uses the selected dimensions. With `--size` or `--image`, the paper size is fixed.

To get feedback on a screen, pass a screenshot: `p2d --open --image shot.png` shows it under the pen, and `png=` is the screenshot with the marks on it (the picture is on your local network while the page is open, like the page itself).

More about installing it: [Install](packages/path2draw/docs/install.md#the-p2d-command). The whole manual, with the safety of the page and what to do when the phone cannot open it: [p2d](packages/path2draw/docs/p2d.md).

`p2d [options]` (the same as `p2d --help`):

<!-- generated:p2d-options -->

| Option                 | Meaning                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--description <text>` | Text shown at the top of the drawing page, such as what to draw (up to 200 characters; longer text is rejected with exit code 2). The older name `--message` still works.                              |
| `--image <file>`       | A PNG or JPEG to draw on, such as a screenshot. The drawing gets its size, and `png=` has the picture under the marks. Not with `--size` (exit code 2).                                                |
| `--size <WxH>`         | Fixes the size: 100–4000 per side, such as `1280x960`. Otherwise the person can change it on the page. Lines and erasers scale to it. Above 1280x960 (960x1280 if taller), the page scrolls both ways. |
| `--colors <list>`      | The colors to pick from (1 to 8), as `#rgb` or `#rrggbb` with commas between them: `"#111111,#c81e1e,#1d4ed8"`. Lines start in the first. Default: black, red, blue, green (red first with `--image`). |
| `--format <f>`         | `png` (the default), `svg` or `both`: which files to write. Standard output lists the files that were written.                                                                                         |
| `--save <path>`        | Where to write: the folder and the file name in one, without the extension (`--save ./out/login` writes `./out/login.png`). The folders are made. Default: `$TMPDIR/p2d/<yyyyMMdd-HHmmss>/drawing`.    |
| `--open`               | Open the page in this computer's default browser.                                                                                                                                                      |
| `--port <n>`           | The port to listen on (default: any free port).                                                                                                                                                        |
| `--timeout <sec>`      | How long to wait for the drawing (default 600, maximum 86400). Exits with code 124 when time runs out.                                                                                                 |
| `-h`, `--help`         | Show the help.                                                                                                                                                                                         |
| `-v`, `--version`      | Show the version.                                                                                                                                                                                      |

<!-- /generated:p2d-options -->

Standard output has `png=`, `svg=` (the files that were written) and `strokes=`, only when a drawing was received. The exit codes:

<!-- generated:p2d-exit-codes -->

| Code | Meaning                                               |
| ---- | ----------------------------------------------------- |
| 0    | A drawing was received.                               |
| 1    | Failed (port in use, cannot write, invalid SVG, ...). |
| 2    | Bad arguments.                                        |
| 3    | The user pressed **Cancel**.                          |
| 124  | Timed out; nothing was saved.                         |
| 130  | Interrupted (SIGINT or SIGTERM).                      |

<!-- /generated:p2d-exit-codes -->

### In Claude Code

The plugin [rakugaki](https://github.com/kmk2t/path2draw/tree/main/plugins/rakugaki#readme) has a skill that runs `p2d` when a drawing says it better than words, and a hook that installs `p2d` from npm and keeps it up to date (it needs npm or pnpm). Add these keys to your user settings, `~/.claude/settings.json`, and start a new session:

<!-- generated:rakugaki-settings -->

```json
{
  "extraKnownMarketplaces": {
    "path2draw": {
      "source": { "source": "github", "repo": "kmk2t/path2draw" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": { "rakugaki@path2draw": true }
}
```

<!-- /generated:rakugaki-settings -->

To let Claude Code run `p2d` without asking each time, also add `"Bash(p2d:*)"` to `permissions.allow` there.

### In your dotfiles

If your `~/.claude/settings.json` comes from a dotfiles repository, add the same keys to the file there (or to the template it is made from), next to the keys you have, and commit it. Every machine you set up from it then gets the plugin at the first session of Claude Code, and the hook installs `p2d` there. The settings name only the marketplace and the plugin, so they hold nothing secret.

## Entry points

| Entry          | What you can do                                                                                       | More                                             |
| -------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `path2draw`    | Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export                    | [API reference](packages/path2draw/docs/api.md)  |
| `path2draw/ui` | The whole drawing app in one call, its CSS included, with `mountDrawingApp` or `openDrawingAppDialog` | [The drawing app](packages/path2draw/docs/ui.md) |
| `p2d`          | A command that asks someone for a sketch on a page and saves it as a PNG or an SVG file               | [Command line: `p2d`](#command-line-p2d)         |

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

| Folder                                     | What it is                                                                                                                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/path2draw`](packages/path2draw) | The package `path2draw`, with its docs (`docs`: the pages, the code of the examples and the pictures of this README). Its README is a copy of this one (`bun run readme`). |
| [`packages/rakugaki`](packages/rakugaki)   | What goes with the plugin rakugaki: its README and pictures (`docs`), the check of the plugin and the scripts that record the pictures. `p2d` is in `packages/path2draw`.  |
| [`plugins/rakugaki`](plugins/rakugaki)     | The Claude Code plugin rakugaki, listed by the marketplace `path2draw` (`.claude-plugin/marketplace.json`). Nothing to build.                                              |
| [`demo`](demo)                             | The site on GitHub Pages: the demo page, and the example pages in [`demo/examples`](demo/examples). Not published.                                                         |
| [`lint`](lint)                             | Where each file goes and what it may import, as plugins of Biome ([What the lint checks](CONTRIBUTING.md#what-the-lint-checks)). Not published.                            |
| [`testing`](testing)                       | What the tests of more than one package share. Not published.                                                                                                              |

The repository is a Bun workspace. You need Node 24 or newer and Bun (the version is pinned in `package.json`). From the root of the repository:

```sh
bun install --frozen-lockfile
bun run check           # lint, typecheck, test, build, docs check (API report, sizes, README copy), pack check, demo build
bun run check:browser   # the tests in real browsers (CI runs them only in Release)
bun run demo            # builds path2draw and serves the demo, and the examples under /examples/
bun run docs            # makes the parts of the docs that come from the code, and the copy of this README
```

Issues are welcome; pull requests from outside contributors are not accepted. See [CONTRIBUTING.md](CONTRIBUTING.md) for the details and for releasing.

# p2d design

How the command `p2d` and its drawing page are built and why. For usage, options, output and exit codes, see the [manual](p2d.md), which is the reference for them. For the build and the checks, see [The `p2d` command](../../../CONTRIBUTING.md#the-p2d-command). The Claude Code plugin that runs it, rakugaki, is described in [The Claude Code plugin](../../../CONTRIBUTING.md#the-claude-code-plugin).

## Purpose

How a screen or a diagram should look is hard to put into words. When an agent runs the CLI once, it prints the URL of a hand-drawing page. The user draws on a phone or a PC and presses **Done**, and the agent receives a **PNG (to look at) and an SVG (the strokes as data)**.

- The command is `p2d`: `path2draw` ships it as its `bin` `p2d`, and its source is a part of the package (`cli/`, next to the library's `src/`).
- The main way to use it is the Claude Code plugin rakugaki (a skill, in `plugins/rakugaki`). The command also runs on its own: `p2d`.
- Not built: server sync or remote use (the handoff between the page and the CLI is kept to a single POST so this can be added later), saving scenes as JSON, MCP, tunnels, authentication, drawing with several people, and telemetry (neither the page nor the CLI connects to anything outside).

## Decisions

| Topic        | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Structure    | A part of the package path2draw (`cli/`). A CLI (Node 22 or later) and a page (bundled by vite into one HTML file). **No runtime dependencies**: the page bundles the library from `src/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Drawing      | The drawing app of path2draw (`mountDrawingApp` from `path2draw/ui`) is bundled into the page. `p2d` sets only what it needs (`cli/web/options.ts`): the eraser reaches 20 drawing units for a mouse and 44 for a finger, 4 colors, 2 widths, no list of shapes, no download buttons, light colors, keys on the whole page, and its own words. The app supplies the other defaults as it evolves. The SVG comes from `app.drawing.toSVG()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The page     | The bar holds the description (`--description`), the URL as text with Copy URL when opened on the same computer, Cancel and Done. The paper starts at 1280×960. Without `--size` or `--image`, the bar lets the user swap width and height or enter new dimensions. Resizing remounts the drawing with strokes in the same coordinates and keeps the tool and paint settings. Undo history and the view start fresh. Paper larger than 1280×960 (960×1280 when taller than wide) keeps the reference scale and scrolls where it extends beyond the view. The drawing app fills the rest in its own layout: Undo, Redo and Clear above the canvas, and the tools, colors and widths below it on a phone or on the left on a wider screen. Clear removes everything at once, and a notice offers Undo for 6 seconds. The text follows the browser's language for Japanese and defaults to English. |
| PNG          | **Made in the browser.** When the user presses Done, the page exports a PNG from Canvas (`app.drawing.toBlob("image/png")`, or a composited white + background image + marks canvas with `--image`) and sends it with the SVG. The CLI validates the PNG signature, size limit, chunk structure and `IHDR` dimensions before writing `drawing.png`, so no native or WASM renderer is needed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Stroke data  | **SVG**: one `<path>` per stroke, so coordinates, color and width can be read. No custom JSON format; `p2d` outputs SVG directly rather than `drawing.toJSON()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Reachability | The local network (`0.0.0.0`) when there is a network address, so one URL works on a phone and on this computer; `127.0.0.1` when there is none. A random token is needed in the URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Distribution

- `p2d` is built with the library, from the same `src/`: a change to the drawing library is built, tested and bundled into `p2d` in the same pull request. The page imports the library only through its entries (`src/index.ts`, `src/ui.ts`), the public API.
- `dist/` is **not committed**. `bun run build` of the package builds the library, then `dist/p2d/cli.js` (`tsdown.cli.config.ts`), then the page (`vite.cli.config.ts`, and `scripts/p2d-assemble.mjs` makes it one `dist/p2d/index.html`). CI builds it before the type check and the tests. Source maps are not emitted, because they would contain local paths.
- The command is shipped by `path2draw` (the bin `p2d`), so a release of that package is the release of `p2d`: [Releasing](../../../CONTRIBUTING.md#releasing).

### Licenses

`p2d` bundles only the code of the package path2draw, whose MIT license is the `LICENSE` of the package, so there is no `THIRD-PARTY-LICENSES`. The check of the bundled licenses (`scripts/bundle-licenses.mjs`, in `tsdown.cli.config.ts` and `vite.cli.config.ts`) fails the build if a package of another license gets bundled, and writes the file if one is.

## How it works

```
agent ──runs──▶ p2d [--open] [--description "<request>"] [--save <path>] [--format png|svg|both]
   │               │ 1. serves the bundled page over HTTP (on the local network, a free port)
   │               │ 2. prints url=http://<network address>:<port>/?t=<token> to stderr (127.0.0.1 with no network address)
   │               │ 3. waits (600 seconds by default)
user ──opens URL──▶ drawing page ──Done──▶ POST /done?t=  { svg, png }
   │               │ 4. validates the SVG against a strict allow list and checks the PNG magic bytes, size limit, chunk structure and IHDR dimensions (anything else is a 400)
   │               │ 5. writes the validated files named by --save (drawing.png by default)
   │               │ 6. prints png= (and svg= with --format svg or both) and strokes= to stdout, closes the server, exits with 0
agent ◀──reads the PNG──┘
```

### Protocol between the page and the CLI

- `GET /?t=<token>` is the page. `GET /config?t=` is the page's settings, including `width`, `height`, `message` and `lanUrl`. Without `--size` or `--image`, the initial dimensions are 1280×960 and the response includes `size: { min: 100, max: 4000 }`.
- With `--image`, `GET /config?t=` also has `image: { width, height, type }` (`type` is `image/png` or `image/jpeg`), and `width` and `height` are the size of the picture. `GET /image?t=<token>` returns the bytes the CLI read, as they are (`no-store`, `nosniff`); without `--image` or the token it is 404. The page `fetch`es it, makes an `ImageBitmap` and passes it to `mountDrawingApp` as `backgroundImage` with `fit: "auto"`.
- `POST /done?t=<token>` has the body `{ "svg": "<svg …>", "png": "<base64 PNG>" }` (`png` is optional only with `--format svg`), at most 5 MB (or large enough for a 25 MB base64 PNG with `--image`), and is accepted once.
- With `--size` or `--image`, the drawing must match the configured dimensions. Otherwise, the SVG determines the drawing size and both sides must be integers from 100 to 4000. The SVG `viewBox` must be `0 0 W H` and the PNG must have the same dimensions as the SVG.
- `POST /cancel?t=<token>` is sent when the user presses Cancel.
- Keeping the handoff to these three HTTP requests means that adding server sync later only has to change where the page sends its drawing.

### Safety

The manual's [Safety section](p2d.md#safety) is what users are told. The mechanisms behind it:

- The token is 16 random bytes (base64url), **required even on localhost** so that other web sites cannot POST to the server. It is compared in constant time. A wrong token gets 404 for any page (403 for a POST).
- The `Host` header must be one of the server's own addresses or `localhost`, and an `Origin` header, if present, must equal the server's own origin (protection against DNS rebinding).
- Before writing files, the CLI checks the SVG against a strict allow list and validates its dimensions and `viewBox`. The dimensions must match the fixed size, if configured, or be integers from 100 to 4000 on each side. The CLI also checks the PNG magic bytes, byte limit, chunk structure (`IHDR`, `IDAT`, `IEND`) and dimensions against the SVG.
- Only the bundled page is served. The page is sent with a content security policy of `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'`. The default output folder is `$TMPDIR/p2d/<yyyyMMdd-HHmmss>/`, never inside a repository.
- One line is printed to stderr at every start saying that anyone on the same network who knows the URL can open it. No tunnel to the outside is included.
- With `--image` the screenshot, which may show private things, is served at the same URL with the same token, so it is on the local network too, unencrypted: a second line says so. The token, the Host check and the single drawing are what protect it. `/image` without the token is a 404.

### Marking up a picture (`--image`)

- **The CLI reads the file once, when it starts,** and tells the format from the first bytes (the PNG signature, `FF D8 FF` for JPEG). The size comes from the PNG `IHDR` or from the JPEG frame header (SOF0 to SOF15, not `C4`, `C8`, `CC`). It does not decode the picture; the browser does.
- **Limits:** 20 MB, 16384 px a side and 40 million pixels (a full-page screenshot can be 1280 x 12000). A JPEG whose Exif orientation is not 1 is refused, because the header dimensions would not match the rotated picture.
- **Coordinates are pixels of the picture.** The drawing is the size of the picture, and `POST /done` must send an SVG and a PNG of exactly that size (`viewBox="0 0 W H"` and matching `IHDR` width/height, else 400).
- **drawing.png is composited in the browser** on a canvas of the picture's size: white fill first (so a transparent part of the picture is white), then the background image at 1:1, then the marks. The CLI validates the resulting PNG before writing `drawing.png`. `drawing.svg` is the marks only.
- **The content security policy does not change.** The page gets the picture with `fetch` (`connect-src 'self'`) and draws it on the canvas; no `<img>` loads it, so `img-src` stays `data:`.
- On the page, the first color is red, and the line widths and the eraser radii are `k` times as large: `k = max(width / 1280, height / 960)` when the whole picture is shown, `width / 1280` when it fits the width, and at least 0.5, so that marks look as thick on the screen as on a blank page. Without an image, the whole-picture formula uses the paper's width and height capped at the reference page's width and height.

## Checking a build

1. Run `bun run build` at the root of the repository.
2. Check that `dist/p2d/` has no absolute paths, user names, e-mail addresses, secrets, internal notes or source maps, and no URLs it loads.
3. Run `bun run pack:check` (it runs the packed `p2d` alone, without `node_modules`), and use the plugin end to end in a fresh session (`claude --plugin-dir plugins/rakugaki`).

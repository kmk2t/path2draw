# rakugaki design

How rakugaki is built and why. For usage, options, output and exit codes, see the [README](../README.md), which is the reference for them. For setup and checks, see [dev.md](dev.md).

## Purpose

How a screen or a diagram should look is hard to put into words. When an agent runs the CLI once, it prints the URL of a hand-drawing page. The user draws on a phone or a PC and presses **Done**, and the agent receives a **PNG (to look at) and an SVG (the strokes as data)**.

- The command is `p2d`: `path2draw` ships it as its `bin` `p2d`. The source lives in the path2draw repository as `packages/rakugaki`, which is **not published on its own** (`private: true`); `bun run build` copies its build into `packages/path2draw/dist/p2d/`.
- The main way to use it is a Claude Code plugin (a skill, in `plugins/rakugaki`). The command also runs on its own: `p2d`.
- Not built: server sync or remote use (the handoff between the page and the CLI is kept to a single POST so this can be added later), saving scenes as JSON, MCP, tunnels, authentication, drawing with several people, and telemetry (neither the page nor the CLI connects to anything outside).

## Decisions

| Topic        | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Structure    | One package of the path2draw Bun workspace. A CLI (Node 22 or later) and a page (bundled by vite into one HTML file). **No runtime dependencies**: path2draw is bundled into `dist/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Drawing      | The drawing app of path2draw (`mountDrawingApp` from `path2draw/ui`) is bundled into the page. rakugaki sets only what it needs (`src/web/options.ts`): the eraser reaches 20 drawing units for a mouse and 44 for a finger, 4 colors, 2 widths, no list of shapes, no download buttons, light colors, keys on the whole page, and its own words. The app supplies the other defaults as it evolves. The SVG comes from `app.drawing.toSVG()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| The page     | The bar holds the description (`--description`), the URL as text with Copy URL when opened on the same computer, Cancel and Done. The paper starts at 1280×960. Without `--size` or `--image`, the bar lets the user swap width and height or enter new dimensions. Resizing remounts the drawing with strokes in the same coordinates and keeps the tool and paint settings. Undo history and the view start fresh. Paper larger than 1280×960 (960×1280 when taller than wide) keeps the reference scale and scrolls where it extends beyond the view. The drawing app fills the rest in its own layout: Undo, Redo and Clear above the canvas, and the tools, colors and widths below it on a phone or on the left on a wider screen. Clear removes everything at once, and a notice offers Undo for 6 seconds. The text follows the browser's language for Japanese and defaults to English. |
| PNG          | **Made in the browser.** When the user presses Done, the page exports a PNG from Canvas (`app.drawing.toBlob("image/png")`, or a composited white + background image + marks canvas with `--image`) and sends it with the SVG. The CLI validates the PNG signature, size limit, chunk structure and `IHDR` dimensions before writing `drawing.png`, so no native or WASM renderer is needed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Stroke data  | **SVG**: one `<path>` per stroke, so coordinates, color and width can be read. No custom JSON format; `p2d` outputs SVG directly rather than `drawing.toJSON()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Reachability | The local network (`0.0.0.0`) when there is a network address, so one URL works on a phone and on this computer; `127.0.0.1` when there is none. A random token is needed in the URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Distribution

- rakugaki depends on `path2draw` with `workspace:*`, so it is built from `packages/path2draw` in the same checkout. A change to the drawing library is built, tested and bundled into rakugaki in the same pull request, with no registry and no token.
- `dist/` is **not committed**. `bun run build` at the root builds path2draw, then rakugaki (`tsdown`, `vite build`, `packages/rakugaki/scripts/assemble.mjs`), then copies `dist/` into `packages/path2draw/dist/p2d/`, which the package ships. CI builds it before the type check and the tests. Source maps are not emitted, because they would contain local paths.
- The command is shipped by `path2draw` (the bin `p2d`), so a release of that package is the release of `p2d`: [Releasing](../../../CONTRIBUTING.md#releasing).
- The plugin has no build. It is the skill and a hook in `plugins/rakugaki`, listed by the marketplace `path2draw` (`.claude-plugin/marketplace.json` at the root; `/plugin marketplace add kmk2t/path2draw`, `/plugin install rakugaki@path2draw`) and read from `main`. The hook installs `p2d`. The plugin has no version, so Claude Code takes the commit of `main` as its version and every change reaches the people who installed it. `p2d --version` prints the version of `path2draw`. Details: [dev.md](dev.md#trying-the-plugin-locally).

### Licenses

`p2d` bundles path2draw and nothing else. path2draw is MIT, and the MIT permission notice and copyright notice must travel with what is distributed, so `scripts/assemble.mjs` writes `THIRD-PARTY-LICENSES` with its full text next to `dist/index.html`. The check of the bundled licenses (`packages/path2draw/scripts/bundle-licenses.mjs`, in `vite.config.ts` and `tsdown.config.ts`) also counts path2draw as bundled, since rakugaki is another package, and the page's script names that file at its end. rakugaki uses the repository's MIT [LICENSE](../../../LICENSE).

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

The README's [Safety section](../README.md#safety) is what users are told. The mechanisms behind it:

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

## The Claude Code plugin

`plugins/rakugaki` is the plugin (`.claude-plugin/plugin.json`, `skills/rakugaki/SKILL.md`, and a hook that installs `p2d`), and `.claude-plugin/marketplace.json` at the root of the repository (named `path2draw`) lists it.

What the skill does: it is used when a look is hard to put into words. It first checks that `p2d` is installed. It does not ask where the user will draw: it always runs `p2d --description "<request>"` (no `--open`) and puts the `url=` in its reply as a bare, tappable URL on its own line, never as a QR code or a screenshot (the user may be on a phone, away from this computer). The same URL opens on the phone and on the PC. With no network address the CLI falls back to `127.0.0.1` and says so; the skill then tells the user that only this computer can open it. The skill then branches on the exit code (3 is "cancelled", 124 is a timeout), and reads `png=`. The skill never mentions a version.

## Checking a build

1. Run `bun run build` at the root of the repository.
2. Check that `dist/` (which contains the bundled path2draw) has no absolute paths, user names, e-mail addresses, secrets, internal notes or source maps, no URLs it loads, and that `THIRD-PARTY-LICENSES` is up to date.
3. Run `bun run pack:check` (it runs the packed `p2d` alone, without `node_modules`), and use the plugin end to end in a fresh session (`claude --plugin-dir plugins/rakugaki`).

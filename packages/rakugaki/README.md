<h1 align="center">rakugaki</h1>

<p align="center">
  <b>Let your coding agent ask you for a sketch.</b><br>
  Some things are easier to draw than to describe. rakugaki opens a small drawing page on your phone or your computer,<br>
  and hands what you drew back to the agent as a PNG and an SVG.
</p>

<p align="center">
  <a href="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml"><img src="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022-brightgreen" alt="Node.js 22 or later">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-brightgreen" alt="No runtime dependencies">
</p>

<p align="center"><a href="README.ja.md">日本語</a></p>

<p align="center">
  <img src="./docs/demo.gif" width="900" alt="The agent runs rakugaki, the user draws a rough dashboard layout in the browser and presses Done, and the command prints the paths of the PNG and the SVG">
</p>

## Try it

**In Claude Code**, add the plugin. There is nothing to build:

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

Then just say it: _"Let me sketch the dashboard layout."_ Claude opens the drawing page, waits for you to press **Done**, and reads your sketch. The plugin installs the command `p2d` for you (see [Install and use](#install-and-use)).

**In any terminal**, install `p2d` (see [Install](/packages/path2draw/docs/install.md#the-p2d-command)), then run it to see what the agent sees:

```sh
p2d --open --description "Sketch the dashboard layout"
```

`p2d` runs on Node.js 22 or later. There is no account and no API key.

## Why rakugaki

- **A sketch beats a paragraph.** Where the sidebar goes, how big the chart is, which card matters: ten seconds of drawing says what three rounds of text cannot.
- **Phone or computer.** Open one URL on your phone and draw with your finger, or open it on the machine you are working on and draw with the mouse.
- **It stays on your machine.** The page is served from your computer and talks only to the command. Nothing is uploaded, and there is no telemetry.
- **Made for agents.** One command, `key=value` output, clear exit codes. The agent gets a PNG to look at and an SVG with one `<path>` per stroke.
- **Nothing to set up.** No runtime dependencies, no server to keep running. It takes one drawing and exits.

## What it looks like

```text
You     Add a dashboard page. Let me sketch the layout.
Claude  Open this URL on your phone or on this computer, draw, and press Done:
        http://192.168.0.12:53210/?t=<token>
You     (taps the URL, draws and presses Done)
Claude  I see a sidebar with four menu items on the left, three cards in a row at the top
        and a wide chart below them. The third card is circled in red. Is that right?
```

<p align="center">
  <img src="./docs/example.png" width="520" alt="A rough dashboard layout drawn in rakugaki: a sidebar, three cards, a chart, and a red circle around the third card">
</p>

That picture is the PNG the agent reads. Next to it the command writes [an SVG](./docs/example.svg) with the same strokes as data, for when positions and sizes matter.

Good moments to draw instead of type:

- "Let me draw where the sidebar and the cards go."
- "I'll sketch the shape I want for the logo."
- "Let me draw how this level is laid out."
- "I'll draw how these three services talk to each other."

## How it works

1. **The agent runs one command.** `p2d --description "Sketch the dashboard layout"` starts a small page on your machine and prints its URL.
2. **You draw.** Pen, lines, boxes, two erasers, move and edit, four colors and any color you pick, two widths and a width slider, undo and redo. Press **Done** when it looks right.
3. **The agent gets the files.** The command prints where it saved them and exits (a PNG by default; `--format svg` or `--format both` also or only write the SVG):

   ```text
   png=/tmp/p2d/20261206-022530/drawing.png
   strokes=12
   ```

   (The folder is under your system's temporary directory, so the real path differs by system.)

The paper starts at 1280×960. Use the buttons at the top of the page to swap its width and height or enter your own dimensions (100–4000 pixels per side). Above 1280×960 (960×1280 for taller paper), scroll in either direction with two fingers, the wheel or the scroll bars. Resizing keeps the strokes in place and starts a new Undo history. The file printed as `png=` uses the selected dimensions. With `--size` or `--image`, the paper size is fixed.

## Draw on your phone

<p align="center">
  <img src="./docs/phone.png" width="900" alt="The drawing page on a computer shows a QR code; the same page on a phone, held sideways, with the sketch drawn by finger">
</p>

The command prints one `url=`. Open that URL on your phone (tap it, or paste it), draw with your finger, press **Done**. The phone and the computer must be on the same Wi-Fi. The same URL also works in a browser on the computer, so there is one URL for both. There is nothing to turn on: the command always listens on your local network.

```sh
p2d --description "Sketch the dashboard layout"
```

If you add `--open`, the page that opens on the computer shows a QR code for the `url=` and the URL as text with a **Copy URL** button, for when the phone is next to you. If the computer has no network address, the command listens on `127.0.0.1` only and prints a note: then only this computer can open the URL.

The page is reachable from your network while it is open, so read [Safety](#safety) first, and do not use it on a shared or public Wi-Fi.

## Mark up a screenshot

Pass a picture with `--image`, and the page shows it under the pen: mark what you want changed (in red at first) and press **Done**. The agent gets the picture with your marks on it. Use it for feedback on a screen the agent built.

```sh
p2d --open --image shot.png --format both --description "Mark up what you want changed"
```

- **What comes back.** `png=` is the picture with the marks on it, the same size as the picture. With `--format both` (or `--format svg`) `svg=` is the marks only. Standard output has the same lines as without `--image`.
- **Coordinates are pixels of the picture.** The drawing is the size of the picture, so a point in the SVG is the pixel of the picture under it (divide by the `devicePixelRatio` of the screenshot for CSS pixels).
- **PNG or JPEG**, up to 16384 px a side, 40 million pixels and 20 MB. A JPEG turned by its Exif orientation is refused; save it upright as a PNG.
- **A tall picture** (a full-page screenshot) is shown as wide as the page and scrolls up and down. You can zoom in to mark small things.
- **The picture is on the network too.** The picture is served at the same URL as the page, so anyone on the same network who knows the URL can see it until you press **Done**, and it is not encrypted. The command says so when it starts. Do not mark up a private screen on a shared or public Wi-Fi.
- **No `--size`.** The drawing gets the size of the picture, so `--image` and `--size` cannot be used together (exit code 2).

## Install and use

### With Claude Code (plugin)

Add the marketplace `path2draw` and turn on the plugin in your user settings (`~/.claude/settings.json`). The next session fetches and installs it:

<!-- generated:p2d-settings -->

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

<!-- /generated:p2d-settings -->

Or in a session:

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

The plugin holds only the skill and a hook. It has no version number, so Claude Code takes the commit of `main` as its version, and updates it when the plugin changes (with `autoUpdate`). The hook installs the command `p2d` when a session starts, and updates it to the latest release of `path2draw` on npm (with pnpm, or npm when there is no pnpm). The details are in the [plugin's README](../../plugins/rakugaki#readme).

Then ask Claude Code for a sketch ("Let me draw the login screen" is enough; the skill is called `rakugaki`). The skill starts rakugaki and shows you one URL that you can tap on your phone (same Wi-Fi) or open on this computer; it does not ask where you will draw, and it does not send a QR code. When you press **Done**, Claude reads the PNG and tells you what it understood.

The drawing page is in English, and in Japanese when the browser's language is Japanese.

To try a change of your own, load the plugin's folder for one session: `claude --plugin-dir plugins/rakugaki`.

### With any other agent, or by hand

rakugaki is the command `p2d` of the package `path2draw` on npm. Install it first (see [Try it](#try-it)).

```sh
p2d --open --description "Draw the login screen"
```

`--open` opens the page in this computer's default browser. To draw on your phone, open the `url=` there (see [Draw on your phone](#draw-on-your-phone)). Without `--open` the command only prints the URL.

rakugaki is a plain command, so any agent that can run a shell command and look at an image file can use it. The command waits until you press **Done**, so the agent must run it in the background (or with a long tool timeout) and then read the `png=` file. Something like this in your `AGENTS.md`, or wherever your agent keeps its instructions, is enough:

```md
## Sketches

When a layout, a shape or a flow is hard to put into words, ask me to draw it.
Run `p2d --open --description "<what to draw>"` in the background:
it opens a drawing page and waits until I press Done (up to 10 minutes).
Then look at the image whose path follows `png=` in its output.
Exit code 3 means I cancelled, and 124 means it timed out.
```

## Reference

```text
p2d [options]
```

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

**The path of `--save`.** It is the name of the files without `.png` or `.svg`; the command adds those. It must not be empty or end with `/`, must not have a control character, and its file name (the part after the last `/`) must be at most 100 characters, must not start with `.`, start or end with a space, end with `.`, or end with `.png` or `.svg`. Anything else is exit code 2. An existing file of the same name is overwritten.

**Options that were removed.** `--lan` and `--host` are gone, because the command always listens on the local network now (see [Safety](#safety)). `--out <dir>` is now `--save <dir>/drawing`, and `--message` is `--description` (the old name still works). Giving a removed option exits with code 2 and says what to use.

**Output.** Standard error carries the human-readable part:

```text
url=http://192.168.0.12:53210/?t=<token>
Note: p2d listens on the local network, without encryption. Anyone on the same network who knows this URL can open it until the drawing is sent.
```

The `url=` has the first network address of this computer (a home or office one such as `192.168.x.x` or `10.x.x.x` before the others), so a phone and this computer can both open it. With no network address it is on `127.0.0.1`, and a note says that only this computer can open it. To use another address, set the environment variable `P2D_LAN_ADDRESS` (see [Troubleshooting](#troubleshooting)).

Standard output carries only `key=value` lines, and only when a drawing was received. Only the files that were written are listed:

```text
png=<absolute path to the .png>
svg=<absolute path to the .svg>      (only with --format svg or both)
strokes=<number of strokes>
```

The PNG is for looking at. The SVG has one `<path>` per stroke, with coordinates, color and width. If the user presses **Done** on an empty page, the exit code is still 0 and `strokes=0`.

**Exit codes.**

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

## Safety

rakugaki starts a small web server for as long as the page is open. What it does and does not do:

- **The command is reachable from your local network.** So that one URL works on a phone and on this computer, the server listens on `0.0.0.0`, and anyone on the same network who knows the URL can open the page and send a drawing until the first **Done** or **Cancel**. The traffic is plain HTTP, so it is not encrypted. The command prints a note about this every time it starts. **Do not use it on a shared or public Wi-Fi.** With no network address (offline), the server listens on `127.0.0.1` only and says so.
- **Every request needs a secret token.** The URL contains a random 128-bit token (`?t=...`), also on localhost. A request without the right token gets a `404` for the page and a `403` for a drawing. The token exists only in memory and in the printed URL; treat the URL like a password while the page is open. The server also rejects requests whose `Host` or `Origin` header is not its own address, which blocks other web pages from talking to it.
- **It accepts a single drawing.** After the first **Done** or **Cancel**, the command saves the files, closes the server and exits. Later requests get `409`, and then nothing is listening.
- **It stops by itself.** After the timeout (600 seconds by default) the command exits with code 124.
- **It makes no external connections.** The page loads nothing from the internet (its content security policy only allows talking to itself), there is no telemetry, and the command makes no network calls other than serving the page.
- **The drawing is treated as untrusted input.** The page sends the SVG text and a canvas-rendered PNG. The command accepts the SVG only if it has nothing but `svg`, `rect` and `path` elements with a short list of allowed attributes, and accepts the PNG only after checking its PNG signature, byte size limit, chunk structure (`IHDR`, `IDAT`, `IEND`), and `IHDR` dimensions against the expected drawing size.
- **`--image` goes over the network, too.** The picture is served at the same URL, with the same token, so anyone on the same network who knows the URL can see it until the drawing is sent, and it is not encrypted. The command says so when it starts. Do not mark up a private screen on a shared or public Wi-Fi.
- **The drawing stays on disk.** The files are written to a temporary folder (or to the `--save` path) and are not deleted afterwards. An existing file of the same name is overwritten. They are never copied into your project. Delete them when you no longer need them.
- **The `--description` text is plain text.** It is shown with `textContent`, never as HTML.

To report a security problem, see [SECURITY.md](../../SECURITY.md).

## Troubleshooting

- **The phone cannot open the URL.** Check, in this order:
  1. The phone and the computer are on the **same Wi-Fi** (not a guest network, not mobile data).
  2. The router does not use **client isolation** (also called AP isolation), which stops devices on the same Wi-Fi from reaching each other.
  3. The computer's **firewall** allows incoming connections for `node`. On macOS, allow it when the prompt appears.
  4. `url=` shows an address the phone can reach. With a VPN or several network adapters the automatically chosen address can be wrong; set the right one in the environment variable `P2D_LAN_ADDRESS` (for example `P2D_LAN_ADDRESS=192.168.0.12 p2d`); the command then prints it in `url=` and accepts requests for it.
- **It timed out (exit code 124).** Nothing was saved. Run it again, or give it more time with `--timeout`.
- **The port is in use (exit code 1).** Leave out `--port` to use a free port, or pick another one.
- **`--open` does nothing.** The command prints the URL anyway; open it by hand.

## Development

This folder is the source of `p2d`. It is a package of the path2draw workspace (not published on its own): it uses `path2draw` from [`packages/path2draw`](../path2draw) and bundles it into `dist/`, so a change to the drawing library reaches `p2d` in the same pull request. `bun run build` at the root copies the build into `packages/path2draw/dist/p2d/`, which is what the package ships. The built command needs nothing else at run time.

From the root of the repository: `bun install --frozen-lockfile`, `bun run build` (builds path2draw, then rakugaki's `dist/`, which is not committed, then copies it), then `bun run lint`, `bun run typecheck`, `bun run test` and `bun run test:browser`. The Claude Code plugin is in [`plugins/rakugaki`](../../plugins/rakugaki); it has only the skill and a hook, so there is nothing to build for it. See [docs/dev.md](./docs/dev.md) for the checks and [docs/design.md](./docs/design.md) for the design.

The demo at the top is recorded from the real command and the real page: `node scripts/demo-record.mjs`.

### Acknowledgements and licenses

rakugaki bundles path2draw (drawing) and [uqr](https://github.com/unjs/uqr) (QR codes). Their licenses and copyright notices are in `dist/THIRD-PARTY-LICENSES`, which the build writes.

_rakugaki_ (落書き) is Japanese for a doodle.

## License

[MIT](../../LICENSE)

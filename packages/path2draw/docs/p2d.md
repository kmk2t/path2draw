# The command p2d

`p2d` asks someone for a sketch: it prints a URL, waits until the drawing is done on that page (in a browser on this computer, or on a phone on the same Wi-Fi), saves it as a PNG (and an SVG if asked) and prints where. It is the command of the package `path2draw`; the Claude Code plugin [rakugaki](https://github.com/kmk2t/path2draw/tree/main/packages/rakugaki#readme) runs it. To install it, see [Install](install.md#the-p2d-command).

```sh
p2d --open --description "Sketch the dashboard layout"
```

## Draw on your phone

The command prints one `url=`. Open that URL on your phone (tap it, or paste it), draw with your finger, press **Done**. The phone and the computer must be on the same Wi-Fi. The same URL also works in a browser on the computer, so there is one URL for both. There is nothing to turn on: the command always listens on your local network.

```sh
p2d --description "Sketch the dashboard layout"
```

If you add `--open`, the page that opens on the computer shows the `url=` as text with a **Copy URL** button, for sending it to your phone. If the computer has no network address, the command listens on `127.0.0.1` only and prints a note: then only this computer can open the URL.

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

To report a security problem, see [SECURITY.md](../../../SECURITY.md).

## Troubleshooting

- **The phone cannot open the URL.** Check, in this order:
  1. The phone and the computer are on the **same Wi-Fi** (not a guest network, not mobile data).
  2. The router does not use **client isolation** (also called AP isolation), which stops devices on the same Wi-Fi from reaching each other.
  3. The computer's **firewall** allows incoming connections for `node`. On macOS, allow it when the prompt appears.
  4. `url=` shows an address the phone can reach. With a VPN or several network adapters the automatically chosen address can be wrong; set the right one in the environment variable `P2D_LAN_ADDRESS` (for example `P2D_LAN_ADDRESS=192.168.0.12 p2d`); the command then prints it in `url=` and accepts requests for it.
- **It timed out (exit code 124).** Nothing was saved. Run it again, or give it more time with `--timeout`.
- **The port is in use (exit code 1).** Leave out `--port` to use a free port, or pick another one.
- **`--open` does nothing.** The command prints the URL anyway; open it by hand.

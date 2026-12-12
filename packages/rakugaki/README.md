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
  <img src="./docs/phone.png" width="900" alt="The drawing page on a computer shows the URL to open on a phone; the same page on a phone, held sideways, with the sketch drawn by finger">
</p>

The command prints one `url=`. Open that URL on your phone and draw with your finger, or open it on the computer and draw with the mouse: it is one URL for both, as long as the phone and the computer are on the same Wi-Fi. What to know first, and what to check when the phone cannot open it: [Draw on your phone](../path2draw/docs/p2d.md#draw-on-your-phone) in the manual of `p2d`.

## Mark up a screenshot

Pass a picture with `--image`, and the page shows it under the pen: mark what you want changed and press **Done**. The agent gets the picture with your marks on it.

```sh
p2d --open --image shot.png --format both --description "Mark up what you want changed"
```

The sizes it takes and what goes over the network: [Mark up a screenshot](../path2draw/docs/p2d.md#mark-up-a-screenshot).

## Install and use

### With Claude Code (plugin)

Add the marketplace `path2draw` and turn on the plugin in your user settings (`~/.claude/settings.json`). The next session fetches and installs it:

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

rakugaki runs the command `p2d`. Its manual, [p2d.md](../path2draw/docs/p2d.md), has the options, the output, the exit codes, the safety of the page (it is on your local network while it is open: read it before you use it) and what to do when something does not work.

## Development

This folder holds what goes with the plugin: this README and its pictures, the check of the plugin, and the scripts that try the plugin and record the pictures. It is a package of the path2draw workspace and is not published. The command `p2d` and its page are a part of the package `path2draw` ([`packages/path2draw/src/p2d`](../path2draw/src/p2d)), which builds and ships them; see [The `p2d` command](../../CONTRIBUTING.md#the-p2d-command). The Claude Code plugin is in [`plugins/rakugaki`](../../plugins/rakugaki); it has only the skill and a hook, so there is nothing to build for it.

From the root of the repository: `bun install --frozen-lockfile`, `bun run build`, then `bun run lint`, `bun run typecheck` and `bun run test`. See [docs/dev.md](./docs/dev.md) for trying the plugin and recording the pictures, and [docs/design.md](./docs/design.md) for the design.

The demo at the top is recorded from the real command and the real page: `node scripts/demo-record.mjs`.

### The name

_rakugaki_ (落書き) is Japanese for a doodle.

## License

[MIT](../../LICENSE)

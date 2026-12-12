<h1 align="center">rakugaki</h1>

<p align="center">
  <b>Let your coding agent ask you for a sketch.</b><br>
  Some things are easier to draw than to describe. rakugaki opens a small drawing page in your browser, on your computer or your phone,<br>
  and hands what you drew back to the agent as a PNG (and an SVG when it asks for one).
</p>

<p align="center">
  <a href="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml"><img src="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022-brightgreen" alt="Node.js 22 or later">
</p>

<p align="center"><a href="README.ja.md">日本語</a></p>

<p align="center">
  <img src="../../media/demo.gif" width="900" alt="The agent runs p2d, the user sketches a dashboard in the browser and presses Done, and p2d prints the path of the PNG">
</p>

rakugaki is a Claude Code plugin with one skill: when a layout, a shape or a diagram is hard to put into words, Claude asks you to draw it. A sketch says in ten seconds what three rounds of text cannot. Everything stays on your machine: the page is served from your computer and talks only to the command, nothing is uploaded, and there is no telemetry.

## Try it

In Claude Code, add the plugin. There is nothing to build:

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

Then just say it: _"Let me sketch the dashboard layout."_ Other good moments: "I'll sketch the shape I want for the logo", "Let me draw how these three services talk to each other".

## How it works

1. **Claude runs one command.** The skill runs `p2d --description "Sketch the dashboard layout"`, which starts a small page on your machine and prints its URL.
2. **You draw and press Done.** Pen, lines, boxes, two erasers, move and edit, colors and widths, undo and redo.
3. **Claude gets the PNG.** The command prints its path and the number of strokes, then exits, and Claude tells you what it understood:

   ```text
   png=/tmp/p2d/20261206-022530/drawing.png
   strokes=12
   ```

   The default place is `$TMPDIR/p2d/<yyyyMMdd-HHmmss>/drawing.png` (the temporary folder differs by system). With `--format both`, the command also writes [an SVG](../../media/example.svg) with one `<path>` per stroke, for when positions and sizes matter; `--format svg` writes the SVG alone.

<p align="center">
  <img src="../../media/example.png" width="520" alt="A rough dashboard layout drawn in rakugaki: a sidebar, three cards, a chart, and a red circle around the third card">
</p>

## Draw in your browser

<p align="center">
  <img src="../../media/phone.png" width="900" alt="The drawing page on a computer shows the URL to open on a phone; the same page on a phone, held sideways, with the sketch drawn by finger">
</p>

You draw in a browser, on whichever device is at hand. The command prints one `url=`: open it in a browser on this computer and draw with the mouse, or on your phone and draw with your finger (the phone must be on the same Wi-Fi). The page on this computer also shows the URL with a **Copy URL** button, for sending it to your phone. The page is in English, and in Japanese when the browser's language is Japanese.

The page is reachable from your local network while it is open, so read [Safety](../../packages/path2draw/docs/p2d.md#safety) first, and do not use it on a shared or public Wi-Fi. When the phone cannot open the URL, see [Troubleshooting](../../packages/path2draw/docs/p2d.md#troubleshooting).

## Mark up a screenshot

Claude can also show a screenshot under the pen, of a screen it built or one you point at: you mark what you want changed and press **Done**, and Claude reads the marks.

```sh
p2d --open --image shot.png --format both --description "Mark up what you want changed"
```

The screenshot is on your local network like the page, until you press **Done**. The sizes it takes: [Mark up a screenshot](../../packages/path2draw/docs/p2d.md#mark-up-a-screenshot).

## Install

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

Once you have set the `source` of `extraKnownMarketplaces.path2draw`, do not change it. A marketplace whose source no longer matches the one installed is "added but ignored". To move it, give it a new name.

**The command `p2d`.** The skill runs `p2d`, the command of the npm package [`path2draw`](../../packages/path2draw#command-line-p2d) (Node.js 22 or later). When a session starts, the plugin's hook checks `p2d --version`. If `p2d` is missing, or at another version than the latest one of `path2draw` on npm (it looks at most once an hour), it installs that version globally with pnpm (npm when there is no pnpm), in the background. No token is needed. The log is `ensure-p2d.log` in the plugin's data folder (`~/.claude/plugins/data/`). To install it by hand:

```sh
pnpm add -g path2draw   # or: npm install -g path2draw
```

**Updates.** The plugin has no version number, so Claude Code takes the commit of `main` as its version and updates it (with `autoUpdate`) when the plugin changes. `p2d` follows the releases of `path2draw`: after a release, the hook installs the new version at a session start within the hour.

## Use it from another agent

`p2d` is a plain command, so any agent that can run a shell command and look at an image file can use it. The command waits until you press **Done**, so the agent must run it in the background (or with a long tool timeout) and then read the `png=` file. Something like this in your `AGENTS.md`, or wherever your agent keeps its instructions, is enough:

```md
## Sketches

When a layout, a shape or a flow is hard to put into words, ask me to draw it.
Run `p2d --open --description "<what to draw>"` in the background:
it opens a drawing page and waits until I press Done (up to 10 minutes).
Then look at the image whose path follows `png=` in its output.
Exit code 3 means I cancelled, and 124 means it timed out.
```

The options, the output and the exit codes are in the manual of `p2d`: [p2d.md](../../packages/path2draw/docs/p2d.md).

## License

[MIT](LICENSE). _rakugaki_ (落書き) is Japanese for a doodle.

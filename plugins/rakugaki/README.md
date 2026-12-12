# rakugaki

A Claude Code plugin with one skill: when a layout, a shape or a diagram is hard to put into words, Claude asks you to draw it. You get a URL, draw on your phone (same Wi-Fi) or on this computer, press Done, and Claude reads the drawing as a PNG. It runs locally and uploads nothing.

It can also show a screenshot of a screen Claude built (or one you point at) under the pen, so you mark it up and Claude reads the marks (`p2d --open --image <png> --format both`; the screenshot is on your local network like the page, until you press Done).

The skill runs the command `p2d` of the package [`path2draw`](../../packages/path2draw#command-line-p2d).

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

```
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

Once you have set the `source` of `extraKnownMarketplaces.path2draw`, do not change it. A marketplace whose source no longer matches the one installed is "added but ignored". To move it, give it a new name.

## The `p2d` command

When a session starts, the plugin's hook checks `p2d --version`. If `p2d` is missing, or at another version than the latest one of `path2draw` on npm (it looks at most once an hour), it installs that version globally with pnpm (npm when there is no pnpm), in the background. No token is needed. The log is `ensure-p2d.log` in the plugin's data folder (`~/.claude/plugins/data/`).

To install it by hand:

```sh
pnpm add -g path2draw   # or: npm install -g path2draw
```

More ways: [Install › The p2d command](../../packages/path2draw/docs/install.md#the-p2d-command).

## Update

The plugin has no version number, so Claude Code takes the commit of `main` as its version and updates it (with `autoUpdate`) when the plugin changes. `p2d` follows the releases of `path2draw`: after a release, the hook installs the new version at a session start within the hour.

## License

[MIT](LICENSE)

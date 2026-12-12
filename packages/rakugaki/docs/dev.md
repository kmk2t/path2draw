# Development notes

How to try the plugin rakugaki and record the pictures of its README. The design is in [design.md](design.md); usage is in the [README](../README.md). The command `p2d` is built, tested and checked in `packages/path2draw` (see [The `p2d` command](../../../CONTRIBUTING.md#the-p2d-command)).

## Setup

rakugaki is a package of the path2draw Bun workspace. It uses `path2draw` from `packages/path2draw` (`workspace:*`), so there is no registry and no token. From the root of the repository:

```sh
bun install --frozen-lockfile
bun run build
```

`bun run build` builds `path2draw`, with `p2d` in its `dist/p2d/`; the scripts here run that `p2d`. To run it by hand: `node packages/path2draw/bin/p2d.js --open --description "..."` from the root.

## Checks

- From the root, `bun run lint`, `bun run typecheck` and `bun run test` run every package. In this folder they run rakugaki only.
- `bun run lint` is Biome and `scripts/check-plugin-version.mjs`: `plugins/rakugaki/.claude-plugin/plugin.json` and the plugin's entry in the root `.claude-plugin/marketplace.json` have no `version` (see [Versions](#versions)), the entry's source is `./plugins/rakugaki`, the skill runs `p2d --description` and does not use `npx`, the plugin's folder or a version, and the READMEs install the plugin from the marketplace and run `p2d`.
- `bun run test` runs the test of the plugin's hook (`plugins/rakugaki/scripts/ensure-p2d.test.ts`; the plugin cannot hold a test runner of its own).
- `bun run docs` (`scripts/docs.mjs`) writes the `settings.json` of Claude Code (from the root `.claude-plugin/marketplace.json`) into the root `README.md`, `README.md` and `README.ja.md` here and `plugins/rakugaki/README.md`; `bun run docs:check`, which CI runs, fails when one of them is out of date.

## Trying the plugin locally

The plugin is `plugins/rakugaki` at the root of the repository: the skill and a hook, nothing to build. The marketplace `path2draw` is `.claude-plugin/marketplace.json` at the root, and it lists the plugin from `main`, so there is no branch or workflow that builds it. The skill runs the command `p2d`, which the hook installs.

1. Make `p2d` current (the skill runs the one on your `PATH`): `bun run build` at the root, then make `p2d` on your `PATH` run `packages/path2draw/bin/p2d.js` (a symlink or a one-line script is enough).
2. Validate: `claude plugin validate .` at the root (it checks the marketplace and the plugin).
3. Use it in a new session, in one of two ways (from the root):
   - Load it directly: `claude --plugin-dir plugins/rakugaki` (for that session only).
   - Add a local marketplace: `/plugin marketplace add .`, then `/plugin install rakugaki@path2draw`. When you are done, run `/plugin uninstall rakugaki@path2draw` and `/plugin marketplace remove path2draw`.
4. Ask for "Let me draw a rough login screen". The skill should run `p2d --description "..."` and read `png=`.

To check non-interactively (something else has to draw), see [Checking the plugin without a person](#checking-the-plugin-without-a-person).

## Checking the plugin without a person

`node scripts/real-check-plugin.mjs` (from `packages/rakugaki/`) runs a nested `claude -p --plugin-dir plugins/rakugaki` with "Let me draw a rough login screen". Playwright draws and presses Done on the page the skill opened (through a fake `open`), and Claude reads the PNG and answers. The checks of the command itself, by hand and on a phone, are in [The `p2d` command](../../../CONTRIBUTING.md#the-p2d-command).

## Demo material for the README

The pictures in the README are recorded from the built command (the `p2d` that `packages/path2draw` builds) and the real drawing page, so record them again after the page or the output changes. The script needs `bun run build` at the root first, opens one headless Chromium and closes it when done.

- `node scripts/demo-record.mjs [hero] [phone] [social]` (no argument: all three). It draws the sketch in `scripts/demo-sketch.mjs`.
  - `hero` writes `docs/demo.gif`, plus `docs/example.png` and `docs/example.svg` (the files the CLI wrote in that run). The left pane shows the command's real output; only the token is hidden. It needs `ffmpeg`, and it runs the CLI with `TMPDIR=/tmp` so the paths in the picture are short; delete `/tmp/p2d/` afterwards.
  - `phone` writes `docs/phone.png`: the URL on the PC's page, and the page on a phone-sized touch screen. It sets `P2D_LAN_ADDRESS=192.168.0.12` so the picture does not show a real address (the browser maps that host to `127.0.0.1`). `P2D_LAN_ADDRESS` is read by the built command (`packages/path2draw/src/p2d/cli-bin.ts`) and sets the address that `url=` shows; it is for this, and for a computer whose first address is the wrong one.
  - `social` writes `docs/social-preview.png` (1280×640), a picture for a social preview.
- Keep the GIF small (it is under 200 KB): the README loads it for every visitor.

## Versions

The version in this package's `package.json` is not used (it stays `0.0.0`): `--version` of `p2d` prints the version of `path2draw`, which builds it in. That version comes from the release tag: in the repository it is `0.0.0`, so a local build prints `0.0.0`, and the Publish workflow writes the tag's version before it builds ([Releasing](../../../CONTRIBUTING.md#releasing)). The plugin has no version of its own, so Claude Code uses the commit of `main` as its version and every change reaches the people who installed it (with a fixed version, their cache would never change). `plugins/rakugaki/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` have no `version` (`bun run lint` fails if they do). What follows the release is `p2d`: the plugin's hook installs the latest `path2draw` that is published, so a release needs no change to the plugin.

## Releasing

Start the Release workflow by hand; it makes the tag and runs Publish, which writes the version of the tag into `packages/path2draw/package.json`. The steps are in [Releasing](../../../CONTRIBUTING.md#releasing). The plugin has nothing to release: it is read from `main`.

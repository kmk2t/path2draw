# Development notes

How to set up, build and check rakugaki. The design is in [design.md](design.md); usage is in the [README](../README.md).

## Setup

rakugaki is a package of the path2draw Bun workspace. It uses `path2draw` from `packages/path2draw` (`workspace:*`), so there is no registry and no token. From the root of the repository:

```sh
bun install --frozen-lockfile
bun run build
```

`bun run build` builds path2draw first, then rakugaki: `tsdown` (the CLI), `vite build` (the page) and `packages/rakugaki/scripts/assemble.mjs` (one HTML file and `THIRD-PARTY-LICENSES` in `dist/`), and then copies `dist/` to `packages/path2draw/dist/p2d/` (`build:p2d` of path2draw), where the package's `bin/p2d.js` loads it. `dist/` is not committed. Run `bun run build` again after changing path2draw or rakugaki; the type check and the tests read the built files. To run the build by hand: `node packages/path2draw/bin/p2d.js --open --description "..."` from the root.

The commands below run from `packages/rakugaki` unless they say otherwise.

## Checks

- From the root, `bun run lint`, `bun run typecheck`, `bun run test` and `bun run test:browser` run every package. In this folder they run rakugaki only (`typecheck` with its `tsconfig.json`). CI on a pull request runs `lint`, `typecheck` and `test` (and the build), not `test:browser`, and you need not run `test:browser` yourself before you open a pull request. It runs in the full CI, which the Release workflow runs before it makes a tag (what fails there is fixed before the release), and on a pull request only when a person adds the label `ci:full`, which an ordinary pull request does not get; see [Contributing](../../../CONTRIBUTING.md).
- `bun run lint` is Biome and `packages/rakugaki/scripts/check-plugin-version.mjs`: `plugins/rakugaki/.claude-plugin/plugin.json` and the plugin's entry in the root `.claude-plugin/marketplace.json` have no `version` (see [Versions](#versions)), the entry's source is `./plugins/rakugaki`, and the skill runs `p2d --description` and does not use `npx`, the plugin's folder or a version. `bun run pack:check` runs the packed `p2d` alone, without `node_modules` (`--version`, and `--timeout 1` exits with 124 and prints `url=`).
- `bun run test` runs the `unit` project (always run in full; `src/cli.test.ts` starts the built CLI). `bun run test:browser` runs the `e2e` project (the built CLI and a real browser through Playwright) and the `browser` project; they need Chromium (`bunx playwright install chromium-headless-shell`). A new test file counts as `unit` until it is added to `e2eFiles` in `vitest.config.ts`.
- The full CI gives rakugaki's `test:browser` a time budget that grows with the number of tests, and a limit for one test and for one file (the root `ci.yml`, job `browser-rakugaki-examples`, step "The browser tests of rakugaki"; the rule and the numbers are in "The time of the browser tests" of the root `CONTRIBUTING.md`). They take about 20 seconds on CI. `tools/testing/e2e-limit-reporter.mjs` of the root (the package `path2draw-testing`, which path2draw uses too) checks them when the variables are set; locally there is no limit. Over a limit the run fails, and the log and the job summary list the tests or files.
- The options and the exit codes are written once, in `src/options.ts`: the lines of `--help` (`USAGE` is made from them), and the text of the tables in English and in Japanese. `bun run docs` (`scripts/docs.mjs`) writes the tables of options and exit codes into the root `README.md`, `README.md` and `README.ja.md` here, and the `settings.json` of Claude Code (from the root `.claude-plugin/marketplace.json`) into them and into `plugins/rakugaki/README.md`; `bun run docs:check`, which CI runs, fails when one of them is out of date. To change an option, change `src/options.ts` and `src/args.ts`, then run `bun run docs` (or `bun run docs` at the root, which does every package). `src/options.test.ts` checks that `parseArgs` takes every option of the list, and `src/options.readme.test.ts` that the READMEs have them.
- Source maps are not emitted because they would contain local paths.

## Trying the plugin locally

The plugin is `plugins/rakugaki` at the root of the repository: the skill and a hook, nothing to build. The marketplace `path2draw` is `.claude-plugin/marketplace.json` at the root, and it lists the plugin from `main`, so there is no branch or workflow that builds it. The skill runs the command `p2d`, which the hook installs.

1. Make `p2d` current (the skill runs the one on your `PATH`): `bun run build` at the root, then make `p2d` on your `PATH` run `packages/path2draw/bin/p2d.js` (a symlink or a one-line script is enough).
2. Validate: `claude plugin validate .` at the root (it checks the marketplace and the plugin).
3. Use it in a new session, in one of two ways (from the root):
   - Load it directly: `claude --plugin-dir plugins/rakugaki` (for that session only).
   - Add a local marketplace: `/plugin marketplace add .`, then `/plugin install rakugaki@path2draw`. When you are done, run `/plugin uninstall rakugaki@path2draw` and `/plugin marketplace remove path2draw`.
4. Ask for "Let me draw a rough login screen". The skill should run `p2d --description "..."` and read `png=`.

To check non-interactively (something else has to draw): `node scripts/real-check-plugin.mjs` in `packages/rakugaki/` below.

## Real-device checks

The scripts of rakugaki are in `packages/rakugaki/scripts/`, next to the `package.json` that runs them; run the commands below from `packages/rakugaki/`.

- `node scripts/real-check-pc.mjs <cli.js> <plain|open> <label> [desktop|portrait|landscape]` starts a built CLI, draws with Playwright, presses Done, and runs `png-stats.mjs` on the PNG. `open` puts a fake `open` on `PATH` to exercise the `--open` path (the real `open` would start your default browser, which Playwright cannot drive). `portrait` and `landscape` emulate a touch phone and also check that the page does not scroll or zoom while drawing.
- `node scripts/png-stats.mjs <png>...` counts the pixels that are neither the background (the most common color) nor a stroke or its edge (within 3 px of the stroke color): `strayPixels`. If it is not 0, something like a gray band or a diagonal patch got into the picture, and the exit code is 1.
- `node scripts/real-check-plugin.mjs` runs a nested `claude -p --plugin-dir plugins/rakugaki` with "Let me draw a rough login screen". Playwright draws and presses Done on the page the skill opened (through a fake `open`), and Claude reads the PNG and answers.
- `node scripts/image-check.mjs <folder>` checks `--image` with screenshots of a made-up page: it marks up a 1440×900 screen and a full page 1280 wide, saves screenshots of the page (whole, zoomed in, the top of the long page and scrolled down) and the `drawing.png` that came back (it runs `p2d` with `--format both`), then times two of the largest pictures (8000×5000 and 2560×15000) from Done until the CLI printed `png=`. It prints the times in milliseconds.
- On a phone, by hand: run `p2d --description "..." --save <folder>/drawing`, open the `url=` on the phone (or scan the QR code on the page that `--open` shows on the PC), draw, press Done, then run `png-stats.mjs` on `drawing.png` from `--save`.

## Demo material for the README

The pictures in the README are recorded from the built CLI and the real drawing page, so record them again after the page or the output changes. Run `bun run build` first. The scripts use headless Chromium and close the browser session when done.

- `node scripts/demo-record.mjs [hero] [phone] [social]` (no argument: all three). It draws the sketch in `scripts/demo-sketch.mjs`.
  - `hero` writes `docs/demo.gif` with `ffmpeg`. It shows `p2d --description` and the default PNG output. The CLI runs with `TMPDIR=/tmp` for a short save path. The terminal redacts the session token, and the browser's QR code uses an example token.
  - Run `node scripts/demo-record.mjs hero` to record just the GIF. If `PW_TEST_CONNECT_WS_ENDPOINT` is set, this invocation connects to a Playwright Chromium server on the same machine. Set `TMPDIR` for the recorder to choose where it puts the intermediate frames.
  - `phone` writes `docs/phone.png`: the QR code on the PC's page, and the page on a phone-sized touch screen. It sets `P2D_LAN_ADDRESS=192.168.0.12` so the QR code does not carry a real address (the browser maps that host to `127.0.0.1`). `P2D_LAN_ADDRESS` is read by the built command (`src/cli-bin.ts`) and sets the address that `url=` shows; it is for this, and for a computer whose first address is the wrong one.
  - `social` writes `docs/social-preview.png` (1280×640), a picture for a social preview.
- `node scripts/page-shots.mjs <folder> [en|ja]` takes screenshots of the page in its main states (empty, drawn, the notice with Undo after Clear, sent) on a desktop (1280×800) and on a touch phone (390×844), for comparing before and after a change.
- Keep the GIF small (it is under 200 KB): the README loads it for every visitor.

## Versions

The version in this package's `package.json` is not used (it stays `0.0.0`): `--version` prints the version of `path2draw` (`tsdown.config.ts` builds it in), because that package ships the CLI as `p2d`. That version comes from the release tag: in the repository it is `0.0.0`, so a local build prints `0.0.0`, and the Publish workflow writes the tag's version before it builds ([Releasing](../../../CONTRIBUTING.md#releasing)). The plugin has no version of its own, so Claude Code uses the commit of `main` as its version and every change reaches the people who installed it (with a fixed version, their cache would never change). `plugins/rakugaki/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` have no `version` (`bun run lint` fails if they do). What follows the release is `p2d`: the plugin's hook installs the latest `path2draw` that is published, so a release needs no change to the plugin.

## Releasing

Start the Release workflow by hand; it makes the tag and runs Publish, which writes the version of the tag into `packages/path2draw/package.json`. The steps are in [Releasing](../../../CONTRIBUTING.md#releasing). The plugin has nothing to release: it is read from `main`.

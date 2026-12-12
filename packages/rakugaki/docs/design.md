# rakugaki design

How the plugin rakugaki is put together. It runs the command `p2d` of the package path2draw, whose design is [p2d-design.md](../../path2draw/docs/p2d-design.md). For trying the plugin and recording the pictures, see [dev.md](dev.md).

## Distribution

- The plugin has no build. It is the skill and a hook in `plugins/rakugaki`, listed by the marketplace `path2draw` (`.claude-plugin/marketplace.json` at the root; `/plugin marketplace add kmk2t/path2draw`, `/plugin install rakugaki@path2draw`) and read from `main`. The hook installs `p2d` from npm. The plugin has no version, so Claude Code takes the commit of `main` as its version and every change reaches the people who installed it.
- `packages/rakugaki` holds what goes with the plugin and is not shipped with it: the README and its pictures, the check of the plugin (`scripts/check-plugin-version.mjs`), the `settings.json` of the READMEs (`scripts/docs.mjs`), and the scripts that try the plugin and record the pictures. It is **not published** (`private: true`). Its scripts run the `p2d` that `packages/path2draw` builds (`workspace:*`); `path2draw` does not depend on it.

## The Claude Code plugin

`plugins/rakugaki` is the plugin (`.claude-plugin/plugin.json`, `skills/rakugaki/SKILL.md`, and a hook that installs `p2d`), and `.claude-plugin/marketplace.json` at the root of the repository (named `path2draw`) lists it.

What the skill does: it is used when a look is hard to put into words. It first checks that `p2d` is installed. It does not ask where the user will draw: it always runs `p2d --description "<request>"` (no `--open`) and puts the `url=` in its reply as a bare, tappable URL on its own line, never as a QR code or a screenshot (the user may be on a phone, away from this computer). The same URL opens on the phone and on the PC. With no network address the CLI falls back to `127.0.0.1` and says so; the skill then tells the user that only this computer can open it. The skill then branches on the exit code (3 is "cancelled", 124 is a timeout), and reads `png=`. The skill never mentions a version.

---
name: release
description: Release path2draw for the maintainer. Lists the pull requests merged into main since the latest tag, grouped by the labels new-feature and breaking-change with their URLs, has the maintainer pick patch, minor or major, names that version in CHANGELOG.md, runs the Release workflow with that bump and checks the tag, npm and the GitHub Release. Use when asked to release, publish a new version, or "what would the next release ship?".
allowed-tools: Bash, Read, Edit, AskUserQuestion
---

# Release path2draw

**The maintainer picks the version, not you and not CI.** The labels of the pull requests (`new-feature`, `breaking-change`) are hints: this skill shows them and suggests a bump, and the maintainer decides. Never run the Release with a bump the maintainer did not choose, even the suggested one. Which pull request gets which label: [CONTRIBUTING.md, Release labels](../../../CONTRIBUTING.md#release-labels). How a release works (Release → tag → Publish → npm and a GitHub Release): [CONTRIBUTING.md, Releasing](../../../CONTRIBUTING.md#releasing).

Run every command from the root of the repository.

## 1. See what would ship

```sh
git fetch origin main --tags
node packages/path2draw/scripts/release-summary.mjs
```

It only reads (git and `gh`). It prints:

- the latest tag and the tag each bump makes (`patch → v0.0.3, minor → v0.1.0, major → v1.0.0`), worked out as the step "Pick the next tag" of `release.yml` does;
- the bump the labels point to: `major` if a pull request is `breaking-change`, `minor` if one is `new-feature`, else `patch`; "nothing to release" when nothing was merged since the latest tag (then say so and stop);
- whether `CHANGELOG.md` on `main` already names one of those versions;
- `release.yml` or `publish.yml` when they changed since the latest tag (read what changed before the release; do not start a dry run of Release for it, it runs the full CI);
- the pull requests by label, one per line with its URL, and the commits that came in without a pull request.

`--json` prints the same as JSON.

## 2. Check the labels

Labels are added by hand and are sometimes missed. In "Other pull requests" and "Commits of no pull request", read the titles, and for one that may add something users can newly do or break what they do now, read it (`gh pr view <number>`, `git show --stat <sha>`). Adding an optional argument, option or accepted value to what exists is patch and needs no label. If one was missed, add it (`gh pr edit <number> --add-label new-feature`; a merged pull request can take a label too) and run step 1 again, or tell the maintainer in step 3.

## 3. Have the maintainer pick the bump

First write the list in your reply: the pull requests by label, one short line each with the URL (for more than ten unlabeled ones, the count and the main ones), and what you found in step 2. Then ask, with AskUserQuestion when you have it:

- Question: "Release path2draw after <latest tag>: which version? (<n> new features, <m> breaking changes)".
- Options: patch, minor and major, each with the tag it makes in the label and when it fits in the description (patch: fixes, improvements, a new optional argument or option; minor: a new feature; major: existing code stops working). The bump the labels point to goes first, with "(suggested)" at the end of its label. A fourth option: "Not now".
- While the version is 0.x, say in the description of major that it makes `v1.0.0`, the first stable version.

On "Not now", or without an answer, stop: do not release.

## 4. Name the version in CHANGELOG.md

With the chosen version `X.Y.Z` (the tag without `v`), open a pull request that changes only:

- `packages/path2draw/CHANGELOG.md`: rename `## [Unreleased]` to `## [X.Y.Z] - <YYYY-MM-DD>` and add an empty `## [Unreleased]` above it. Its text becomes the description of the GitHub Release.
- `packages/path2draw/docs/install.md`: the version in the URLs of the release file (`releases/download/vX.Y.Z/path2draw-X.Y.Z.tgz`).

`bun run test` fails when the two differ. Merge it, `git fetch origin main`, and run step 1 again: it must say `CHANGELOG.md on main: [X.Y.Z] is ready for bump=<the chosen bump>`. If it names another bump, or a pull request other than this one was merged after the list the maintainer saw, show the new list and ask again.

## 5. Run the Release

Only on `main`, with the bump the maintainer chose:

```sh
gh workflow run release.yml --ref main -f bump=<patch|minor|major>
```

Do not pass `dry_run` (a dry run runs the full CI only to show the tag; step 1 shows it). Running a workflow is the maintainer's: if you are not allowed to run it, give the maintainer this command with the bump filled in, and go on with step 6 once it is started.

## 6. Check the result

1. Find the run (it may take a few seconds to show) and wait for it:
   `gh run list --workflow release.yml --limit 1 --json databaseId,url,status,createdAt`, then `gh run watch <id> --interval 60 --exit-status`. It runs the full CI before it makes the tag, so it takes a while.
2. Release starts Publish on the new tag. Wait for that run the same way (`--workflow publish.yml`).
3. Check what it made: `gh release view vX.Y.Z` (the tarball `path2draw-X.Y.Z.tgz` is attached, the description is the section of CHANGELOG.md), `npm view path2draw version` (`X.Y.Z`), and the install check at the end of [Releasing](../../../CONTRIBUTING.md#releasing).

If a run fails, read the log first (`gh run view <id> --log-failed`). Release that fails makes nothing: fix the cause and run step 5 again with the same bump. Publish that fails keeps its tag: follow [Releasing](../../../CONTRIBUTING.md#releasing) (re-run it, or `gh workflow run publish.yml --ref vX.Y.Z`); do not move or delete the tag.

## 7. Report

In one message: the version and the Release (`https://github.com/kmk2t/path2draw/releases/tag/vX.Y.Z`), what it ships by label (counts and the main pull requests, with URLs), the URLs of the Release and Publish runs, and the version on npm.

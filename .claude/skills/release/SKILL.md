---
name: release
description: Release path2draw for the maintainer. Lists what came in since the latest tag (the pull requests by the labels new-feature and breaking-change that CI set, and what changed for users between the tag and main), explains it, has the maintainer pick patch, minor or major without suggesting one, names that version in CHANGELOG.md, runs the Release workflow with that bump and checks the tag, npm and the GitHub Release. Use when asked to release, publish a new version, or "what would the next release ship?".
allowed-tools: Bash, Read, Edit, AskUserQuestion
---

# Release path2draw

**The maintainer judges and picks the version, not you and not CI.** CI sets the labels of the pull requests (`new-feature`, `breaking-change`) from what changed in what path2draw ships; your part is to see what came in and explain it. Do not suggest a version, do not rank the bumps, and never run the Release with a bump the maintainer did not choose. Do not add or remove the labels either: they are what the check found. What the labels mean and what the check sees: [CONTRIBUTING.md, Release labels](../../../CONTRIBUTING.md#release-labels). How a release works (Release → tag → Publish → npm and a GitHub Release): [CONTRIBUTING.md, Releasing](../../../CONTRIBUTING.md#releasing).

Run every command from the root of the repository.

## 1. See what would ship

```sh
git fetch origin main --tags
node packages/path2draw/scripts/release-summary.mjs
```

It only reads (git and `gh`). It prints:

- the latest tag and the tag each bump makes (`patch → v0.0.3, minor → v0.1.0, major → v1.0.0`), worked out as the step "Pick the next tag" of `release.yml` does;
- how many pull requests came in by label; "nothing was merged since the latest tag" when nothing was (then say so and stop);
- whether `CHANGELOG.md` on `main` already names one of those versions;
- `release.yml` or `publish.yml` when they changed since the latest tag (read what changed before the release; do not start a dry run of Release for it, it runs the full CI);
- the pull requests by label, one per line with its URL, and the commits that came in without a pull request;
- "What changed for users since <tag>, compared directly": the latest tag and `main` compared as the check of the labels does, each change with the label it points to. A pull request whose label was missed (from a fork, or a commit of no pull request) shows up here. When the tag is older than the public surface page, the library is not compared, and a note says so.

`--json` prints the same as JSON.

## 2. See what came in

The check of the labels sees only the names and types of the public API, the imports, the commands and the options and exit codes of `p2d`. Read what it does not see:

- For each pull request, read its title and description (`gh pr view <number>`), and for a commit of no pull request `git show --stat <sha>`. Read the diff (`gh pr diff <number>`) where the title does not say what changed for users.
- Note what changes for users but has no line in the summary: behaviour, defaults, the output of `p2d` (`png=`, `svg=`, `strokes=`), what the app of `path2draw/ui` shows or lets users do, errors that are thrown, and fixes users will notice.
- Note where a label and the direct comparison do not agree (a change in step 1 that no labeled pull request explains, a label whose change is gone from `main`).
- Read `## [Unreleased]` of `packages/path2draw/CHANGELOG.md` and note what it misses.

Do not decide from this what the version should be. You explain; the maintainer decides.

## 3. Have the maintainer pick the bump

First write in your reply what came in:

- the pull requests by label, one short line each with the URL and what it changes for users (for more than ten unlabeled ones, the count and the ones that change something for users);
- the changes of "compared directly" in step 1, in plain words;
- what you noted in step 2 (what the check does not see, where the labels and the comparison disagree, what CHANGELOG.md misses).

Then ask, with AskUserQuestion when you have it:

- Question: "Release path2draw after <latest tag>: which version?".
- Options: patch, minor and major, in that order, each with the tag it makes in the label and what the bump means in the description (patch: fixes and improvements, existing code keeps working; minor: something new users can use; major: existing code may stop working). Mark none of them as suggested or recommended. A fourth option: "Not now".
- While the version is 0.x, say in the description of major that it makes `v1.0.0`, the first stable version.

On "Not now", or without an answer, stop: do not release. When the maintainer asks what you think, answer with the facts of step 2 (what changes for users, what may break), not with a version.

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

If a run fails, read the log first (`gh run view <id> --log-failed`). Release that fails makes nothing: fix the cause and run step 5 again with the same bump. A failure from a dependency that Dependabot merged with no CI but the licenses is fixed on `main` by a pull request (fix the code, or pin the dependency back), as [Releasing](../../../CONTRIBUTING.md#releasing) says. Publish that fails keeps its tag: follow [Releasing](../../../CONTRIBUTING.md#releasing) (re-run it, or `gh workflow run publish.yml --ref vX.Y.Z`); do not move or delete the tag.

## 7. Report

In one message: the version and the Release (`https://github.com/kmk2t/path2draw/releases/tag/vX.Y.Z`), what it ships by label (counts and the main pull requests, with URLs), the URLs of the Release and Publish runs, and the version on npm.

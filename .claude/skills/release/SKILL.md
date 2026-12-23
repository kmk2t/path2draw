---
name: release
description: Release path2draw for the maintainer. Lists what came in since the latest tag (the pull requests by the labels new-feature and breaking-change that CI set, and what changed for users between the tag and main), explains it, releases a patch unless the maintainer asked for a minor or a major, names that version in CHANGELOG.md, runs the Release workflow with that bump and checks the tag, npm, the GitHub Release and the demo deployment. Use when asked to release, publish a new version, or "what would the next release ship?".
allowed-tools: Bash, Read, Edit, AskUserQuestion
---

# Release path2draw

**The version is a patch, unless the maintainer asked for a minor or a major.** Do not ask which one, and do not raise the bump yourself because of a label or a change: say in the report what changes for users instead. CI sets the labels of the pull requests (`new-feature`, `breaking-change`) from what changed in what path2draw ships; your part is to see what came in and explain it. Do not add or remove the labels either: they are what the check found. What the labels mean and what the check sees: [CONTRIBUTING.md, Release labels](../../../CONTRIBUTING.md#release-labels). How a release works (Release → tag → Publish → npm and a GitHub Release): [CONTRIBUTING.md, Releasing](../../../CONTRIBUTING.md#releasing).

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

The check of the labels sees only the names and types of the public API, the imports and the commands. Read what it does not see:

- For each pull request, read its title and description (`gh pr view <number>`), and for a commit of no pull request `git show --stat <sha>`. Read the diff (`gh pr diff <number>`) where the title does not say what changed for users.
- Note what changes for users but has no line in the summary: behaviour, defaults, what the app of `path2draw/ui` shows or lets users do, errors that are thrown, and fixes users will notice.
- Note where a label and the direct comparison do not agree (a change in step 1 that no labeled pull request explains, a label whose change is gone from `main`).
- Read `## [Unreleased]` of `packages/path2draw/CHANGELOG.md` and note what it misses.

## 3. Say what ships, and take the bump

Write in your reply what came in:

- the pull requests by label, one short line each with the URL and what it changes for users (for more than ten unlabeled ones, the count and the ones that change something for users);
- the changes of "compared directly" in step 1, in plain words;
- what you noted in step 2 (what the check does not see, where the labels and the comparison disagree, what CHANGELOG.md misses).

The bump is `patch`, or the `minor` or `major` that the maintainer asked for (while the version is 0.x, `major` makes `v1.0.0`, the first stable version). Name the tag it makes, and go on without asking. When the maintainer only asked what the next release would ship, stop here: do not release.

## 4. Name the version in CHANGELOG.md

With that version `X.Y.Z` (the tag without `v`), open a pull request that changes only:

- `packages/path2draw/CHANGELOG.md`: rename `## [Unreleased]` to `## [X.Y.Z] - <YYYY-MM-DD>` and add an empty `## [Unreleased]` above it. Its text becomes the description of the GitHub Release.
- `packages/path2draw/docs/install.md`: the version in the URLs of the release file (`releases/download/vX.Y.Z/path2draw-X.Y.Z.tgz`).

`bun run test` fails when the two differ. Merge it, `git fetch origin main`, and run step 1 again: it must say `CHANGELOG.md on main: [X.Y.Z] is ready for bump=<the bump>`. If it names another bump, or a pull request other than this one was merged after the list of step 3, do steps 2 to 4 again for what is new.

## 5. Run the Release

On the commit to release, run `bun run --filter path2draw-demo test:pages:ci` and check that the example page tests pass within the CI budgets. See [browser setup and budgets](../../../CONTRIBUTING.md#the-time-of-the-browser-tests).

Only on `main`, with the bump of step 3:

```sh
gh workflow run release.yml --ref main -f bump=<patch|minor|major>
```

Do not pass `dry_run` (a dry run runs the full CI only to show the tag; step 1 shows it). Running a workflow is the maintainer's: if you are not allowed to run it, give the maintainer this command with the bump filled in, and go on with step 6 once it is started.

## 6. Check the result

1. Find the run (it may take a few seconds to show) and wait for it:
   `gh run list --workflow release.yml --limit 1 --json databaseId,url,status,createdAt`, then `gh run watch <id> --interval 60 --exit-status`. It runs the full CI before it makes the tag, so it takes a while.
2. Release starts Publish on the new tag, then Pages on `main`. Wait for both runs the same way (`--workflow publish.yml --branch vX.Y.Z` and `--workflow pages.yml --branch main`). Pages can deploy while Publish is still running.
3. Check what Publish made: `gh release view vX.Y.Z` (the tarball `path2draw-X.Y.Z.tgz` is attached, the description is the section of CHANGELOG.md), `npm view path2draw version --prefer-online` (`X.Y.Z`; right after the publish it may still say the version before, and `https://registry.npmjs.org/path2draw/X.Y.Z` shows the new one), and the install check at the end of [Releasing](../../../CONTRIBUTING.md#releasing).

If a run fails, read the log first (`gh run view <id> --log-failed`). If Release fails before it creates the tag, fix the cause and run step 5 again with the same bump. If it fails to start Publish after tagging, start Publish on that tag as described below.

If Release reports a Pages dispatch failure, the tag and Publish run are already in place. Continue checking Publish and start Pages separately with `gh workflow run pages.yml --ref main`. The same command can retry a failed Pages deployment after the cause is fixed.

**When Release fails a second time in a row, stop fixing one test at a time**, also when it is another test each time:

1. Put the logs of the failed runs side by side and find what they have in common (a wait for a time or a frame, a limit that is too tight, the start of a browser, one browser only).
2. Look for the same weakness in every test and script, not only in the ones that failed, and fix all of it in one pull request.
3. Run the example page tests with the CI budgets as in step 5. For a failure that only shows up on CI, have the maintainer run Release on the fix branch with `dry_run=true` to verify the fix. Merge it when the checks pass, and only then run step 5 again.

A failure from a dependency that Dependabot merged is fixed on `main` by a pull request (fix the code, or pin the dependency back), as [Releasing](../../../CONTRIBUTING.md#releasing) says. Publish that fails keeps its tag: follow [Releasing](../../../CONTRIBUTING.md#releasing) (re-run it, or `gh workflow run publish.yml --ref vX.Y.Z`); do not move or delete the tag.

## 7. Report

In one message: the version and the Release (`https://github.com/kmk2t/path2draw/releases/tag/vX.Y.Z`), what it ships by label (counts and the main pull requests, with URLs), the URLs of the Release, Publish and Pages runs, the demo deployment result, and the version on npm.

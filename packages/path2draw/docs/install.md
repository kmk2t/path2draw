# Installing path2draw

The package is [`path2draw` on npm](https://www.npmjs.com/package/path2draw). Install it with your package manager; no token and no `.npmrc` are needed:

```sh
npm install path2draw
pnpm add path2draw
yarn add path2draw
bun add path2draw
```

**Requirements:** `path2draw` is an **ESM-only, browser-only** library (intended for bundlers or `<script type="module">` imports; it has no CommonJS build or server-side canvas entry). The bundled **`p2d` CLI** requires **Node.js 22 or newer** with zero runtime dependencies (contributing to this workspace requires **Node.js 24+** and Bun).

**0.x: the API may change between releases.** Pin the version. [CHANGELOG.md](../CHANGELOG.md) says what changed in each one.

To try path2draw without a bundler or package install, a page can import the one-file ESM build of the [demo](https://kmk2t.github.io/path2draw/) site in a `<script type="module">`: `import { draw, penTool } from "https://kmk2t.github.io/path2draw/path2draw.js"`. That file follows the `main` branch; for real use, install the package.

- [Where it comes from](#where-it-comes-from)
- [pnpm's minimumReleaseAge](#pnpms-minimumreleaseage)
- [The release file](#the-release-file)
- [The p2d command](#the-p2d-command)
- [When the install fails](#when-the-install-fails)

## Where it comes from

Each version is built and published by the Publish workflow of this repository (`.github/workflows/publish.yml`) with npm's trusted publishing, so no npm token is kept anywhere, and npm shows the [provenance](https://docs.npmjs.com/generating-provenance-statements) of the build: the commit and the workflow run it came from. Check it after an install with `npm audit signatures`.

## pnpm's minimumReleaseAge

**If you use `minimumReleaseAge`**, pnpm does not install a version that was published more recently than that, and the error is `ERR_PNPM_NO_MATCHING_VERSION`. To take a new version of path2draw at once, exclude it in `pnpm-workspace.yaml`:

```yaml
minimumReleaseAge: 10080
minimumReleaseAgeExclude:
  - "path2draw"
```

## The release file

Every [release](https://github.com/kmk2t/path2draw/releases) also has the package as `path2draw-<version>.tgz`, the same file as the version on npm. A package manager installs it from the URL, without the registry:

```sh
pnpm add https://github.com/kmk2t/path2draw/releases/download/v0.0.3/path2draw-0.0.3.tgz
npm install https://github.com/kmk2t/path2draw/releases/download/v0.0.3/path2draw-0.0.3.tgz
bun add https://github.com/kmk2t/path2draw/releases/download/v0.0.3/path2draw-0.0.3.tgz
```

The name of the package is still `path2draw`, so the imports are the same. The URL is kept in your `package.json` and lockfile. To update, run the command again with the new version in both places of the URL. If it fails with 404, check that the version exists on the releases page and that the file name has the same version as the tag.

## The p2d command

The package has the command `p2d` (see its manual, [p2d.md](p2d.md)). Install it globally to run it from anywhere:

```sh
npm install -g path2draw
p2d --version
```

`pnpm add -g path2draw` works too. The command needs Node 22 or newer and nothing else.

## When the install fails

- **`ERR_PNPM_NO_MATCHING_VERSION` right after a release.** See [pnpm's minimumReleaseAge](#pnpms-minimumreleaseage).
- **401 for `path2draw`.** An `.npmrc` sends the package to another registry. Look for a `registry=` line in the `.npmrc` of the project and in `~/.npmrc`.

# Installing path2draw

The package is [`path2draw` on npm](https://www.npmjs.com/package/path2draw):

```sh
npm install path2draw
pnpm add path2draw
yarn add path2draw
bun add path2draw
```

**Requirements:** `path2draw` is an **ESM-only** library that draws in a browser (intended for bundlers or `<script type="module">` imports; it has no CommonJS build or server-side canvas entry; the [JSON Schema of a saved drawing](format.md) is imported in Node too).

**0.x: the API may change between releases.** [CHANGELOG.md](../CHANGELOG.md) says what changed in each one.

To try path2draw without a bundler or package install, a page can import the one-file ESM build of the [demo](https://kmk2t.github.io/path2draw/) site in a `<script type="module">`: `import { draw, penTool } from "https://kmk2t.github.io/path2draw/path2draw.js"`. That file follows the `main` branch; for real use, install the package.

## The drawing app in one file

With Vite, `path2draw/ui` builds without any setting. With Rollup, set `inlineDynamicImports` to put your page and the app into one file:

```js
// rollup.config.mjs
import { nodeResolve } from "@rollup/plugin-node-resolve";

export default {
  input: "src/main.js",
  output: {
    file: "dist/app.js",
    format: "iife", // or "es"
    inlineDynamicImports: true,
  },
  plugins: [nodeResolve()], // nodeResolve({ browser: true }) works too
};
```

Without it, the build stops with an error, also with `trace: false`: the app loads **Convert to shapes** with `import()`, which Rollup makes a file of its own. If you write several files (`output.dir` with `format: "es"`), you do not need it.

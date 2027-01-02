# Questions and help

- [Build](#build)
- [Display](#display)
- [Saving and export](#saving-and-export)
- [Receiving drawings](#receiving-drawings)
- [Need help?](#need-help)

## Build

These need no setting: Vite 7 and 8 (also with `format: "iife"` or `"umd"`, and with a plugin that makes one HTML file), webpack, esbuild (without code splitting), Bun, Rolldown (`iife`, `umd`, or `es` into a folder), Rollup (`es` into a folder), and a page that imports the ES modules without a build.

These need a change:

| Tool                              | What to do                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| Rollup, output in one file        | [Set `inlineDynamicImports`](#rollup-stops-with-an-error-when-the-output-is-one-file) |
| Parcel                            | [Turn on `packageExports`](#parcel-cannot-resolve-path2drawui)                        |
| Rolldown, `es` output in one file | It stops with an error: write `iife` or `umd`, or `es` into a folder                  |

### Rollup stops with an error when the output is one file

The app loads **Convert to shapes** with `import()`, which Rollup makes a file of its own, so `iife`, `umd` and `es` into `output.file` need `inlineDynamicImports`, also with `trace: false`:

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

### Parcel cannot resolve `path2draw/ui`

Parcel does not read the `exports` of a `package.json` by default. Turn it on in the `package.json` of your project:

```json
{
  "@parcel/resolver-default": {
    "packageExports": true
  }
}
```

### "Could not load Convert to shapes. Press it again."

The app loads this part when it is first used, from a file beside your entry file. Put all the files of the output on your server, not only the entry one.

## Display

### The app is only 320 px tall

The app fills the height of its element, and is 320 px tall when the element has none. [Give the element a height](getting-started.md#the-whole-app).

### It fails in server-side rendering

A server has no DOM and no canvas, so call `draw` and `mountDrawingApp` only in the browser: see [React, Vue, Svelte and SSR frameworks](../../../demo/examples/react#ssr-frameworks-nextjs-nuxt-sveltekit).

## Saving and export

### "The saved drawing could not be opened. It is kept as it was"

A newer version of path2draw saved something that this one does not know, or the text is not a drawing. The version that saved it opens it again: see [`storageKey`](reference/path2draw-ui.md#drawingappoptions).

### "The drawing could not be kept here. Save it as a file"

`localStorage` is full (photos fill it quickly) or blocked by the browser: see [Saving and restoring](saving.md#keep-in-mind).

### **Copy image** is not in the Save menu

A browser copies images only on a page on `https:` or `localhost`.

### Two SVG drawings in one page get each other's shadows or blur

Their filters can have the same id. Show each SVG as an image (`<img>`): see [Receiving drawings](receiving-drawings.md).

## Receiving drawings

### "path2draw needs WebAssembly, which this page cannot run"

What a drawing computes runs in WebAssembly. When your server sends a `Content-Security-Policy` with a `script-src`, add `'wasm-unsafe-eval'` to it, which allows WebAssembly and not `eval`:

```text
Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval'
```

Chrome and Edge before version 115, and browsers with WebAssembly turned off (an iPhone in Lockdown Mode), cannot draw.

### Ajv fails under a Content Security Policy

Ajv builds its check with `new Function`. Where that is not allowed (Cloudflare Workers, a page with a strict Content Security Policy), compile the [check of a drawing](format.md#check-a-drawing-without-a-canvas) ahead of time, or use a validator that generates no code.

## Need help?

- For a bug, [open an issue](https://github.com/kmk2t/path2draw/issues) with the smallest code that shows it, the browser and its version, and the package version.
- For an idea, open an issue that says what you want to do and why.
- For a security problem, see [SECURITY.md](../../../SECURITY.md).

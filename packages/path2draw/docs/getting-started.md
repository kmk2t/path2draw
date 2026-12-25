# Getting started

## Install

```sh
npm install path2draw
```

`path2draw` is **ESM only** and draws only in a browser: there is no CommonJS build and no canvas on a server. It is at **0.x**, so the API may change between releases; [CHANGELOG.md](../CHANGELOG.md) says what changed in each one.

## The whole app

The drawing app, its CSS included, in an element with a height:

```html
<div id="app" style="height: 480px"></div>
```

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

`storageKey` keeps the drawing in `localStorage` and loads it next time.

## Your own canvas

With a UI of your own, `draw` turns a `<canvas>` into a drawing, with the tool you give it:

```html
<canvas></canvas>
```

```ts
import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});
```

## Without a bundler

To try path2draw, a page can import the one-file build of the [demo](https://kmk2t.github.io/path2draw/) site:

```html
<canvas></canvas>
<script type="module">
  import { draw, penTool } from "https://kmk2t.github.io/path2draw/path2draw.js";

  draw(document.querySelector("canvas"), { width: 800, height: 600, tool: penTool() });
</script>
```

That file follows the `main` branch; for real use, install the package.

## Build

Vite, webpack, esbuild and Bun need no setting with their defaults. Put all the files of the output on your server, not only the entry one. If your build fails or a part of the app does not work, see [Build](faq.md#build).

## Next

- [Saving and restoring](saving.md) and [export and upload](export.md)
- [Shapes in code](shapes-in-code.md)
- [React, Vue, Svelte and SSR frameworks](../../../demo/examples/react)
- [Questions and help](faq.md)
- [Reference](reference/README.md) and [examples](https://kmk2t.github.io/path2draw/examples/)

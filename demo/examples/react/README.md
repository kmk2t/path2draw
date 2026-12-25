# React, Vue, Svelte, and SSR frameworks

Two React components to copy into an app.

- [`Board.tsx`](Board.tsx): `draw` on a canvas, with an Undo button of your own (`path2draw`).
- [`DrawingApp.tsx`](DrawingApp.tsx): the whole drawing app (`path2draw/ui`).

In both:

- Attach in an effect, and destroy in its cleanup (`drawing.destroy()`, `app.destroy()`).
- Keep the drawing in a ref, not in the state: it changes on every pointer move and draws on the canvas by itself. Copy into state only what the UI shows (`canUndo`, `shapes.length`), inside `onChange`.
- To keep a drawing when the component unmounts, save `drawing.toJSON()` before `destroy()`, and pass it as `data` the next time.

## SSR frameworks (Next.js, Nuxt, SvelteKit)

`path2draw` and `path2draw/ui` can be imported on the server: they touch no `window`, `document`, `navigator` or `Path2D` when they load. `draw()`, `mountDrawingApp()` and `openDrawingAppDialog()` need the DOM and a canvas, so call them only on the client (in the mount hook or an effect, and destroy on unmount). In Next.js, `next/dynamic` with `ssr: false` is not needed.

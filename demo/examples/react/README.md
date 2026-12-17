# React, Vue, Svelte, and SSR frameworks

Two React components to copy into an app. They are type-checked with the rest of the repository, but there is no page for them.

- [`Board.tsx`](Board.tsx): `draw` on a canvas, with an Undo button of your own (`path2draw`).
- [`DrawingApp.tsx`](DrawingApp.tsx): the whole drawing app (`path2draw/ui`).

Both follow the same rules:

- **Attach in an effect, and take it away in the cleanup** (`drawing.destroy()`, `app.destroy()`). React's Strict Mode mounts a component twice in development; with the cleanup, the first one is gone before the second comes.
- **Keep the drawing out of the state.** It changes on every pointer move and draws on the canvas by itself. Keep it in a ref, and copy into state only what the UI shows (`canUndo`, `shapes.length`), once at the start and inside `onChange`.
- **A drawing does not outlive its canvas.** To keep it when the component unmounts, save `drawing.toJSON()` before `destroy()`, and pass it as `data` the next time.

## SSR frameworks (Next.js, Nuxt, SvelteKit)

Top-level imports from `path2draw` and `path2draw/ui` do not evaluate `window`, `document`, `navigator`, or `Path2D` at module load time, so server-side rendering can import the modules safely without throwing. However, `draw()`, `mountDrawingApp()`, and `openDrawingAppDialog()` require a browser DOM and canvas, so call them only on the client:

- **Next.js (App Router):** add `"use client"` at the top of your drawing component file (`Board.tsx` / `DrawingApp.tsx`), and call `draw` / `mountDrawingApp` inside `useEffect` (or `openDrawingAppDialog` inside a click handler). Because `useEffect` only runs in the browser, you do not need `next/dynamic` with `ssr: false` unless you want to split the bundle from SSR HTML.
- **Nuxt:** attach in `onMounted` and call `destroy()` in `onBeforeUnmount`. If your layout depends on browser measurements or avoids rendering an empty shell on the server, wrap the component in `<ClientOnly>`.
- **Svelte / SvelteKit:** attach in `onMount` and return `() => drawing.destroy()` (or `() => app.destroy()`) from it. If you touch `window` or `document` outside `onMount`, guard with `browser` from `$app/environment`.

# Accessibility

A screen reader sees a canvas as one picture, and a canvas of your own has no controls for the keyboard. When you build your own UI with `draw`, name the canvas, use real buttons, and say in text what the drawing holds. (The app of `path2draw/ui` has its own buttons, labels and [keys](keys-and-undo.md).)

```html
<button type="button" id="undo">Undo</button>
<canvas role="img" aria-label="Drawing area. Draw with a mouse, a pen or a finger."></canvas>
<p id="status" role="status"></p>
```

```ts
import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});
const undo = document.querySelector<HTMLButtonElement>("#undo")!;
const status = document.querySelector("#status")!;
undo.addEventListener("click", () => drawing.undo());

const sync = () => {
  undo.disabled = !drawing.canUndo;
  const count = drawing.shapes.length;
  status.textContent = count === 0 ? "The drawing is empty." : `Shapes in the drawing: ${count}.`;
};
sync();
drawing.onChange(() => {
  if (!drawing.active) sync(); // not on every move of a stroke
});
```

## Keep in mind

- A `<button>` is reached and pressed with the keyboard without more code. A `<div>` that listens for clicks is not.
- A `role="status"` element is read when its text changes. Change it when a stroke ends, not while it is drawn: [`drawing.active`](reference/path2draw.md#drawingactive) is `true` until then.
- Drawing a line needs a pointer. Where drawing must work without one, offer a way to add shapes from controls of your own, with [`drawing.update`](shapes-in-code.md).

A working page with buttons of its own: [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/).

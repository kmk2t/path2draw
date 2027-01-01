# Keys, undo and redo

The drawing keeps its own history. The app of `path2draw/ui` also has the keys; a canvas of your own (`draw`) has none until you add them.

## In the drawing app

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, {
  shortcuts: "window", // true (the default): while the focus is in the app. false: no keys
});
```

| Keys                                         | What they do                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Ctrl or ⌘ + Z                                | Undo                                                                                        |
| Ctrl or ⌘ + Shift + Z, Ctrl or ⌘ + Y         | Redo                                                                                        |
| Ctrl or ⌘ + A                                | Select every shape                                                                          |
| Ctrl or ⌘ + D                                | Duplicate the selected shapes                                                               |
| Ctrl or ⌘ + G, with Shift                    | Group, ungroup                                                                              |
| Delete, Backspace                            | Remove the selected shapes                                                                  |
| Escape                                       | Let the selection go (it leaves the points of a shape first)                                |
| P, L, T, R, Shift + R, O, E, Shift + E, V, A | Pen, line, text, rectangle, rounded rectangle, ellipse, eraser, part eraser, select, points |
| `[`, `]`                                     | Make the selected shapes smaller, bigger                                                    |
| Arrows (10 times as far with Shift)          | Move the selected shapes; with nothing selected, scroll the view                            |
| `+`, `-`, `0`                                | Zoom in, zoom out, reset the view                                                           |

**Align**, beside the selected shapes, works for two or more and has no key of its own: Tab goes to it, Enter opens it, Tab and Enter pick a way, and Escape closes it.

A key of a tool works when the app has that tool. Keys do nothing while a text field has the focus. The full rules are with [`DrawingAppOptions`](reference/path2draw-ui.md#drawingappoptions). Use `"window"` only on a page that is the app and nothing else, or the keys take over the rest of your page.

## On your own canvas

`undo`, `redo`, `canUndo` and `canRedo` are all you need:

```ts
import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});

// In a text field, these keys undo the typing: leave them to it.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  if (key === "y" || event.shiftKey) drawing.redo();
  else drawing.undo();
});
```

For buttons, set `disabled` from [`canUndo`](reference/path2draw.md#drawingcanundo) and [`canRedo`](reference/path2draw.md#drawingcanredo), once at the start and then in [`drawing.onChange`](reference/path2draw.md#drawingonchange).

## Keep in mind

- One stroke, one `update` and one `remove` are each one step. To make "Clear" one step, remove all the ids in one call: `drawing.remove(drawing.shapes.map((shape) => shape.id))`.
- The drawing keeps 200 steps by default ([`historyLimit`](reference/path2draw.md#drawoptionshistorylimit)).
- The history is not saved: a drawing loaded from [saved data](saving.md) starts with none.

A working page with undo buttons of its own: [own-toolbar](https://kmk2t.github.io/path2draw/examples/own-toolbar/).

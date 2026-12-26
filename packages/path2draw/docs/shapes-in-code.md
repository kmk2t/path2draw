# Shapes in code

Every shape of a drawing is SVG path data with an id. Your code can add, change and remove them, next to what the person draws: to load a diagram, to mark a result, to build an editor of your own.

```ts
import { draw, penTool, shapeAt } from "path2draw";

const canvas = document.querySelector("canvas")!;
const drawing = draw(canvas, { width: 800, height: 600, tool: penTool() });

// d is SVG path data (a string) or a function that draws on a CanvasPath. You may choose the id.
drawing.update([
  { id: "triangle", d: "M100 100L420 100L260 420Z", style: { fillStyle: "#36c" } },
  {
    id: "circle",
    d: (path) => path.arc(260, 220, 100, 0, Math.PI * 2),
    style: { strokeStyle: "#c33" },
  },
]);

// An item with a known id changes that shape, and only in what it names.
drawing.update([{ id: "triangle", style: { fillStyle: "#2f9e44" } }]);
drawing.update([{ id: "circle", transformBy: [1, 0, 0, 1, 40, 0] }]); // 40 to the right

// Remove the shape under a double click.
canvas.addEventListener("dblclick", (event) => {
  const { x, y } = drawing.pointOf(event); // in drawing coordinates
  const hit = shapeAt(drawing.shapes, x, y); // the topmost shape there, or undefined
  if (hit) drawing.remove([hit.id]);
});
```

[`drawing.shapes`](reference/path2draw.md#drawingshapes) lists every shape as plain data, bottom to top: its `id`, `d`, `style` and, once moved, `transform`.

## Line shapes up

[`alignShapes`](reference/path2draw.md#alignshapes) does what **Align** in the app does: it lines shapes up at an edge or in the middle, or makes the gaps between them equal.

```ts
import { alignShapes, draw } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
drawing.update([
  { id: "a", d: "M40 40H140V100H40Z", style: { fillStyle: "#36c" } },
  { id: "b", d: "M200 90H260V190H200Z", style: { fillStyle: "#c33" } },
  { id: "c", d: "M400 60H520V120H400Z", style: { fillStyle: "#2f9e44" } },
]);

alignShapes(drawing, ["a", "b", "c"], "top");
alignShapes(drawing, ["a", "b", "c"], "spaceHorizontally"); // the first and the last stay
```

## Keep in mind

- One call of [`update`](reference/path2draw.md#drawingupdate) or [`remove`](reference/path2draw.md#drawingremove) is one undo step, however many shapes it names.
- So is one call of `alignShapes`, and it is none when the shapes are already in place. A group counts as one shape.
- `transformBy` moves a shape from where it is; `transform` replaces where it is drawn.
- A new shape needs `d`. An item without an `id` gets one, and `update` returns the ids.
- Input from outside can be wrong: see [Errors](errors.md).
- [`shapeAt`](reference/path2draw.md#shapeat) does not hit hidden or locked shapes.

A working page that groups and changes shapes: [groups](https://kmk2t.github.io/path2draw/examples/groups/).

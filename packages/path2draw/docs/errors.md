# Errors

Path data, styles and saved drawings often come from outside your code: a text field, a server, a file. When one is not valid, path2draw throws a `ValidationError`, writes nothing, and says where the problem is. Catch it wherever you pass on such input.

```ts
import { draw, isValidationError, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});

export function addPath(d: string): string {
  try {
    drawing.update([{ d, style: { strokeStyle: "#1c7ed6", lineWidth: 6 } }]);
    return "Added.";
  } catch (error) {
    if (!isValidationError(error)) throw error; // anything else is a bug of yours
    const [issue] = error.issues;
    return `${issue?.path}, ${issue?.code}, offset ${issue?.offset}: ${issue?.message}`;
  }
}
```

Each of [`error.issues`](reference/path2draw.md#validationissue) has:

| Field     | What it says                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------ |
| `path`    | where the problem is: a dot-separated path, `"d"` for path data, `""` for the value as a whole   |
| `message` | what is wrong, for a person                                                                      |
| `code`    | the kind, when known: `"invalid_path"`, `"invalid_type"`, `"out_of_range"`, `"invalid_value"`, … |
| `offset`  | for path data that does not parse, the character it fails at, counted from 0                     |

## Saved drawings

`draw` checks `data` before it touches the canvas and throws the same error for anything that is not a saved drawing, so `JSON.parse(text) as DrawingData` is safe inside the `try`:

```ts
import { draw, type DrawingData, isValidationError } from "path2draw";

const canvas = document.querySelector("canvas")!;

export function open(text: string) {
  try {
    return draw(canvas, { data: JSON.parse(text) as DrawingData });
  } catch (error) {
    if (!isValidationError(error) && !(error instanceof SyntaxError)) throw error;
    return draw(canvas, { width: 800, height: 600 }); // start blank
  }
}
```

Where there is no canvas, as on a server, [`readDrawing`](reference/path2draw.md#readdrawing) makes the same check and throws the same error: see [The format of a saved drawing](format.md#check-a-drawing-without-a-canvas).

## Keep in mind

- Use [`isValidationError`](reference/path2draw.md#isvalidationerror), not `instanceof`: it also works when a page holds two copies of the package.
- `drawing.update` is all or nothing: one wrong item, and no item is written.
- A `TypeError` or a `RangeError` means the call itself is wrong (a missing `d`, a number that is not finite): fix the code, do not show it to the person. What each method throws is in [the reference](reference/path2draw.md#drawingupdate).
- The tools of [`path2draw/agent`](agent.md#the-five-tools) do not throw; they return the same `issues`.

A working page that uses it: [edit](https://kmk2t.github.io/path2draw/examples/edit/).

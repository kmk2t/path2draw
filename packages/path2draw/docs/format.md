# The format of a saved drawing

A drawing saved by `JSON.stringify(drawing)` is one JSON value. The same value is kept in a file or a database, sent to a server, and opened again with `draw(canvas, { data })`, in a page or in a desktop app.

```json
{
  "schema": 2,
  "width": 800,
  "height": 600,
  "background": "#ffffff",
  "shapes": {
    "line-1": {
      "type": "path",
      "id": "line-1",
      "z": "a1",
      "d": "M10 10L90 60",
      "style": { "strokeStyle": "#1c7ed6", "lineWidth": 6, "lineCap": "round" }
    }
  }
}
```

| Question                  | Answer                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| How to tell the format    | `schema`, a whole number. There is no other mark: a value that passes the check is a drawing |
| File name                 | `<name>.path2draw.json`. A convention for people; nothing reads the name                     |
| Media type                | `application/json`                                                                           |
| Size of the drawing       | `width` and `height`, or `infinite: true` and neither of them                                |
| Pictures                  | Inside the drawing, as base64 `data:` URLs (PNG, JPEG, WebP, GIF). Never an address to load  |
| Fields that are not known | Refused. A drawing is not opened with a part missing                                         |
| Limit of the size         | None. The code that receives drawings sets its own                                           |

What each field of a shape means is in [`ShapeData`](reference/path2draw.md#shapedata). The saved data has one field more: `type`, which is always `"path"`.

## Check a drawing without a canvas

[`readDrawing`](reference/path2draw.md#readdrawing) checks a value and gives it back in the current format. It runs in Node, in a worker and in a page:

```ts
import { isValidationError, readDrawing } from "path2draw";

const MAX_LENGTH = 10_000_000; // your own limit

export function importDrawing(text: string): string | null {
  if (text.length > MAX_LENGTH) return null;
  try {
    return JSON.stringify(readDrawing(JSON.parse(text)));
  } catch (error) {
    if (isValidationError(error) || error instanceof SyntaxError) return null;
    throw error;
  }
}
```

It accepts exactly what `draw` accepts, and throws the same [`ValidationError`](errors.md). TypeScript code without the types of the DOM needs `skipLibCheck: true`, because the types of the package name browser types.

## Check a drawing in any language

A [JSON Schema](https://json-schema.org/) (draft 2020-12) describes a drawing of `schema: 2`:

- in the package, as `path2draw/schema`: the one of that version
- at <https://kmk2t.github.io/path2draw/schema/drawing-2.json>, which is also its `$id`: the latest one

`path2draw/schema` is the schema of the format that the installed version saves, so when the number goes up to `3`, it is the schema of `3`. The schema of each number stays at its own fixed URL.

```ts
import schema from "path2draw/schema" with { type: "json" };

export const id: string = schema.$id;
```

Two rules are not in it, so check them yourself:

1. The key of a shape in `shapes` is the `id` of the shape.
2. The keys of `groupMotions` are in the `groups` of the same shape.

It also counts the 200 characters of a color as code points, where path2draw counts UTF-16 code units, so it passes some strings of emoji that path2draw refuses. Neither the schema nor `readDrawing` checks that `d` is valid SVG path data.

## Data you do not trust

- Limit the length of the text before `JSON.parse`.
- Check the value with `readDrawing`, or with the JSON Schema and the two rules above.
- A drawing that passes still holds text that a person chose (`text.value`, colors, `d`). Escape it when you write it into HTML or SVG of your own.

## Versions

| Change to the format                                       | `schema`       | JSON Schema                                            | An older version of path2draw                       |
| ---------------------------------------------------------- | -------------- | ------------------------------------------------------ | --------------------------------------------------- |
| A new optional field, or a new value of a field            | Stays `2`      | The same file gains it                                 | Opens drawings without it, refuses the ones with it |
| A field changes its meaning, goes away or becomes required | Goes up to `3` | A new file, `drawing-3`. `drawing-2` stays where it is | Refuses all of them (`unsupported_schema`)          |

- **An old drawing in a new version** always opens.
- **A new drawing in an older version** opens, or is refused as a whole. Nothing is dropped without a word. When a drawing is refused, keep the text you received, and update path2draw on the side that reads before the side that writes.
- `schema: 1` (0.0.10 and earlier) has no JSON Schema. `draw` and `readDrawing` read it, and `readDrawing` gives it back as `schema: 2`.

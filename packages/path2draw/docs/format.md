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

## The JSON Schema

A [JSON Schema](https://json-schema.org/) (draft 2020-12) describes a drawing of `schema: 2`. It is in the package, as a JavaScript module:

```ts
import { drawingSchema } from "path2draw/schema/drawing/v2";

export const text: string = JSON.stringify(drawingSchema);
```

It is a plain object: give it to any validator that reads that draft. It needs no DOM, so Node, a worker and a page can import it, and no other import of path2draw carries it.

The number in the path is that of the format, not of the package: `v2` describes the drawings that say `"schema": 2`.

## Check a drawing without a canvas

A server that receives drawings checks them with a validator of its own. This example uses [Ajv](https://ajv.js.org/) (`npm install ajv`); path2draw does not depend on it.

```ts
import { Ajv2020 } from "ajv/dist/2020.js";
import { drawingSchema } from "path2draw/schema/drawing/v2";

const MAX_LENGTH = 10_000_000; // your own limit
const passesSchema = new Ajv2020().compile(drawingSchema);

type Shape = { id: string; groups?: string[]; groupMotions?: object };

export function isDrawing(text: string): boolean {
  if (text.length > MAX_LENGTH) return false;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return false;
  }
  if (!passesSchema(data)) return false;
  // The two rules that a JSON Schema cannot say
  const { shapes } = data as { shapes: Record<string, Shape> };
  return Object.entries(shapes).every(
    ([key, shape]) =>
      key === shape.id &&
      Object.keys(shape.groupMotions ?? {}).every((id) => shape.groups?.includes(id)),
  );
}
```

The check changes nothing in the data, and its error messages are those of the validator, not the `issues` of a [`ValidationError`](errors.md). Ajv builds its check with `new Function`. Where that is not allowed (Cloudflare Workers, a page with a strict Content Security Policy), compile it ahead of time, or use a validator that generates no code.

## What the schema does not check

Two rules that `draw` checks cannot be said in JSON Schema, so add them yourself, as the example does:

1. The key of a shape in `shapes` is the `id` of the shape.
2. The keys of `groupMotions` are in the `groups` of the same shape.

It also counts the 200 characters of a color as code points, where path2draw counts UTF-16 code units, so it passes some strings of emoji that `draw` refuses. Neither the schema nor `draw` checks that `d` is valid SVG path data.

A pen line that an old version saved as points (`type: "stroke"`) is not in the schema, although `draw` still reads it and writes it back as a path.

## Data you do not trust

- Limit the length of the text before `JSON.parse`.
- Check the value with the JSON Schema and the two rules above. `draw` checks all of it again when the drawing is opened.
- A drawing that passes still holds text that a person chose (`text.value`, colors, `d`). Escape it when you write it into HTML or SVG of your own.

## Versions

| Change to the format                                       | `schema`       | JSON Schema                                  | An older version of path2draw                       |
| ---------------------------------------------------------- | -------------- | -------------------------------------------- | --------------------------------------------------- |
| A new optional field, or a new value of a field            | Stays `2`      | `drawing/v2` gains it                        | Opens drawings without it, refuses the ones with it |
| A field changes its meaning, goes away or becomes required | Goes up to `3` | A new path, `drawing/v3`. `drawing/v2` stays | Refuses all of them (`unsupported_schema`)          |

- **An old drawing in a new version** always opens.
- **A new drawing in an older version** opens, or is refused as a whole. Nothing is dropped without a word. The same holds for the schema of an older version. When a drawing is refused, keep the text you received, and update path2draw on the side that reads before the side that writes.
- The export is named `drawingSchema` for every number, so moving to a new number changes only the path. Code that takes two numbers imports both, renames them with `as`, and chooses by the `schema` of the data.
- `schema: 1` (0.0.10 and earlier) has no JSON Schema, so there is no `drawing/v1`. `draw` still reads it, and `toJSON()` writes it as `schema: 2`. A check with `drawingSchema` refuses it: where such drawings are still kept, open them in a page and save them again, or keep a check of your own for them.

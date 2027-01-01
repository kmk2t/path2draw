# `path2draw/schema/drawing/v2`

<!-- Made by `bun run api` from src/schema/drawing/v2.ts. Do not edit: change it and run it again. -->

The JSON Schema of a saved drawing, to check a drawing without a canvas.

The number in the path is that of the format, not of the package. It is an entry of the same
package as `path2draw`, it needs no DOM, and no other entry carries it. See
[The format of a saved drawing](../format.md) for the two rules that a JSON Schema cannot say.

```ts
import { … } from "path2draw/schema/drawing/v2";
```

| Constants | |
| --- | --- |
| [`drawingSchema`](#drawingschema) | The JSON Schema (draft 2020-12) of a saved drawing, as a plain object. |

## Constants

### `drawingSchema`

```ts
const drawingSchema: Readonly<Record<string, unknown>>;
```

The JSON Schema (draft 2020-12) of a saved drawing, as a plain object.

It describes `JSON.stringify(drawing)` with `schema: 2`. Give it to a validator that reads that
draft, and check two rules in your own code: the key of a shape in `shapes` is its `id`, and the
keys of `groupMotions` and `groupFilters` are in the `groups` of the shape.

// Type-only check (never run): the saved shapes and the "change" event as a user of the package sees them.
import type {
  DrawingChangeEvent,
  DrawingData,
  PathInfo,
  ShapeChanges,
  ShapeData,
} from "./index.ts";
import { draw } from "./index.ts";

declare const canvas: HTMLCanvasElement;
const drawing = draw(canvas);

const shapes: Readonly<Record<string, ShapeData>> = drawing.toJSON().shapes;
const size: [number, number] = [drawing.toJSON().width, drawing.toJSON().height];
const background: string | undefined = drawing.toJSON().background;

// The kinds can be told apart by `type`
for (const shape of Object.values(shapes)) {
  if (shape.type === "path") shape.d satisfies string;
  else shape.points satisfies readonly number[];
}

// @ts-expect-error: a value with only `schema` is not a saved drawing
const onlySchema: DrawingData = { schema: 1 };

drawing.addEventListener("change", (event) => {
  const changed: ShapeChanges = event.shapes;
  const written: boolean = event.applied;
  for (const [id, shape] of Object.entries(changed)) {
    if (shape === null) id satisfies string;
    else shape.id satisfies string;
  }
  event satisfies DrawingChangeEvent;
  event satisfies Event;
  return [changed, written];
});
const plain = (event: Event): void => void event.type;
drawing.addEventListener("change", plain);
drawing.removeEventListener("change", plain);
const typed = (event: DrawingChangeEvent): void => void event.shapes;
drawing.addEventListener("change", typed);
drawing.removeEventListener("change", typed);

const byPath: PathInfo | undefined = drawing.get(drawing.paths[0] as Path2D);
const id: string | undefined = byPath?.id;
const byId: PathInfo | undefined = drawing.get(id ?? "");

// What one copy's "change" tells is what another copy's `apply` takes
declare const other: typeof drawing;
other.addEventListener("change", (event) => {
  if (!event.applied) drawing.apply(event.shapes) satisfies boolean;
});
drawing.apply({ gone: null });

export { background, byId, onlySchema, size };

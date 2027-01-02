import { shapePath } from "../canvas/draw.ts";
import type { Shape, ShapeId } from "../core/types.ts";

function sameGeometry(a: Shape, b: Shape): boolean {
  if (a.type === "path") return b.type === "path" && a.d === b.d;
  return b.type === "stroke" && a.points === b.points;
}

/** The `Path2D` of each shape that is shown: to make one takes a tenth of the time of its line */
export class ShapePaths {
  readonly #byId = new Map<ShapeId, { shape: Shape; path: Path2D }>();

  get(shape: Shape): Path2D {
    const entry = this.#byId.get(shape.id);
    if (entry && sameGeometry(entry.shape, shape)) {
      entry.shape = shape;
      return entry.path;
    }
    const path = shapePath(shape);
    this.#byId.set(shape.id, { shape, path });
    return path;
  }

  set(): void {}

  drop(ids: readonly ShapeId[]): void {
    for (const id of ids) this.#byId.delete(id);
  }
}

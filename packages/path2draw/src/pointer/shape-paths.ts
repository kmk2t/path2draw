import { shapePath } from "../canvas/draw.ts";
import type { Shape, ShapeId } from "../core/types.ts";

function sameGeometry(a: Shape, b: Shape): boolean {
  if (a.type === "path") return b.type === "path" && a.d === b.d;
  return b.type === "stroke" && a.points === b.points;
}

export class ShapePaths {
  readonly #byId = new Map<ShapeId, { shape: Shape; path: Path2D }>();
  /** Of shapes that are gone or have another form now, for when an undo brings them back */
  readonly #before = new WeakMap<Shape, Path2D>();

  get(shape: Shape): Path2D {
    const entry = this.#byId.get(shape.id);
    if (entry && sameGeometry(entry.shape, shape)) {
      entry.shape = shape;
      return entry.path;
    }
    if (entry) this.#before.set(entry.shape, entry.path);
    const path = this.#before.get(shape) ?? shapePath(shape);
    this.#byId.set(shape.id, { shape, path });
    return path;
  }

  set(): void {}

  drop(ids: readonly ShapeId[]): void {
    for (const id of ids) {
      const entry = this.#byId.get(id);
      if (!entry) continue;
      this.#before.set(entry.shape, entry.path);
      this.#byId.delete(id);
    }
  }
}

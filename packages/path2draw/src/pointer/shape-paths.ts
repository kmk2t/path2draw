import { shapePath } from "../canvas/draw.ts";
import type { Shape, ShapeId } from "../core/index.ts";

function sameGeometry(a: Shape, b: Shape): boolean {
  if (a.type === "path") return b.type === "path" && a.d === b.d;
  return b.type === "stroke" && a.points === b.points;
}

export class ShapePaths {
  readonly #byId = new Map<ShapeId, { shape: Shape; path: Path2D }>();
  readonly #idMadeFor = new WeakMap<Path2D, ShapeId>();
  readonly #pathAfterPrune = new WeakMap<Shape, Path2D>();

  get(shape: Shape): Path2D {
    const entry = this.#byId.get(shape.id);
    if (entry && sameGeometry(entry.shape, shape)) {
      if (entry.shape !== shape) {
        entry.shape = shape;
        this.#pathAfterPrune.set(shape, entry.path);
      }
      return entry.path;
    }
    const path = this.#pathAfterPrune.get(shape) ?? shapePath(shape);
    this.#byId.set(shape.id, { shape, path });
    this.#idMadeFor.set(path, shape.id);
    this.#pathAfterPrune.set(shape, path);
    return path;
  }

  set(): void {}

  shapeOf(path: Path2D, shapes: Readonly<Record<ShapeId, Shape>>): Shape | undefined {
    const id = this.#idMadeFor.get(path);
    const shape = id !== undefined && Object.hasOwn(shapes, id) ? shapes[id] : undefined;
    return shape && this.get(shape) === path ? shape : undefined;
  }

  prune(keep: (id: ShapeId) => boolean): void {
    for (const id of [...this.#byId.keys()]) if (!keep(id)) this.#byId.delete(id);
  }
}

import { type Bounds, commandsBounds } from "../core/bounds.ts";
import { type Command, serializeCommands, transformCommands } from "../core/commands.ts";
import type { Matrix } from "../core/matrix.ts";
import { parsePathData } from "../core/parse.ts";
import { PathData } from "../core/path-data.ts";
import { readPath } from "../core/read-path.ts";
import { traceStroke } from "../core/stroke.ts";
import type { Shape } from "../core/types.ts";

const DECIMALS = 2;

function commandsOf(shape: Shape): Command[] | undefined {
  switch (shape.type) {
    case "path":
      return parsePathData(shape.d).commands;
    case "stroke": {
      const curve = new PathData();
      traceStroke(curve, shape);
      return [...curve.commands];
    }
    default:
      shape satisfies never;
      return undefined;
  }
}

function drawnCommands(shape: Shape): Command[] | undefined {
  const commands = commandsOf(shape);
  if (!commands) return undefined;
  return shape.transform ? transformCommands(commands, shape.transform as Matrix) : commands;
}

const curves = new WeakMap<Shape, Readonly<Bounds> | null>();

/** The `bounds` of `shapeGeometry`, without the path data, which takes longer to write */
export function curveBounds(shape: Shape): Readonly<Bounds> | null {
  let box = geometries.get(shape)?.bounds ?? curves.get(shape);
  if (box === undefined) {
    box =
      shape.type === "path" && !shape.transform
        ? readPath(shape.d).box
        : commandsBounds(drawnCommands(shape) ?? []);
    curves.set(shape, box);
  }
  return box;
}

export function shapePathData(shape: Shape): string | undefined {
  return shapeGeometry(shape)?.d;
}

type Geometry = { readonly d: string; readonly bounds: Readonly<Bounds> | null };

const geometries = new WeakMap<Shape, Geometry | undefined>();

export function shapeGeometry(shape: Shape): Geometry | undefined {
  if (geometries.has(shape)) return geometries.get(shape);
  const commands = drawnCommands(shape);
  const geometry = commands && {
    d: serializeCommands(commands, DECIMALS),
    bounds: commandsBounds(commands),
  };
  geometries.set(shape, geometry);
  return geometry;
}

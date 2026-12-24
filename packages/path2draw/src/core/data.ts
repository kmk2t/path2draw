import { fittedPathData, penTolerance, relativePathData, type Writable } from "./bezier.ts";
import { unwrap, ValidationError } from "./result.ts";
import type { PathShape, Scene, SceneData, Shape, StrokeShape } from "./types.ts";
import { isObj, SCHEMA, sceneAsData, validateScene } from "./validate.ts";

export function sceneToData(scene: Scene): SceneData {
  return { ...structuredClone(sceneAsData(scene)), schema: SCHEMA };
}

/**
 * A pen line kept as points by an earlier version, as the path the pen writes now on release: the
 * same curve fitting, the width as saved, and no pressures.
 */
export function strokeAsPath(stroke: StrokeShape, straight = false): PathShape {
  const { type: _type, points, pressures: _pressures, ...rest } = stroke;
  const pts = points.length === 2 ? [...points, ...points] : points;
  const d = straight
    ? relativePathData(
        Array.from(
          { length: pts.length / 2 },
          (_, i): Writable => [i ? "L" : "M", pts[2 * i] as number, pts[2 * i + 1] as number],
        ),
      )
    : fittedPathData(pts, penTolerance(stroke.style.lineWidth ?? 1));
  return { ...rest, type: "path", d };
}

/** The scene with each pen line kept as points turned into a path ({@link strokeAsPath}); the same scene if it has none */
export function withPathsOnly(scene: Scene): Scene {
  const shapes = Object.values(scene.shapes);
  if (!shapes.some((shape) => shape.type === "stroke")) return scene;
  return {
    ...scene,
    shapes: Object.fromEntries(
      shapes.map((shape): [string, Shape] => [
        shape.id,
        shape.type === "stroke" ? strokeAsPath(shape) : shape,
      ]),
    ),
  };
}

export function sceneFromData(data: unknown): Scene {
  let copy: unknown;
  try {
    copy = structuredClone(data);
  } catch {
    copy = undefined;
  }
  if (!isObj(copy)) {
    throw new ValidationError([
      {
        path: "",
        code: "invalid_type",
        message: "the data must be an object, as returned by toJSON()",
      },
    ]);
  }
  const { schema } = copy;
  if (typeof schema === "number" && Number.isInteger(schema) && schema > SCHEMA) {
    throw new ValidationError([
      {
        path: "schema",
        code: "unsupported_schema",
        message: `schema ${schema} is newer than this version of path2draw reads (up to ${SCHEMA})`,
      },
    ]);
  }
  return unwrap(validateScene(copy));
}

export function readDrawing(data: unknown): SceneData {
  return JSON.parse(JSON.stringify(sceneToData(withPathsOnly(sceneFromData(data)))));
}

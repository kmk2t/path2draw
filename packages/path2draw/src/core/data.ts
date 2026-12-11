import { unwrap, ValidationError } from "./result.ts";
import type { Scene } from "./types.ts";
import { isObj, validateScene } from "./validate.ts";

const SCHEMA: Scene["schema"] = 1;

export function sceneToData(scene: Scene): Scene {
  return structuredClone(scene);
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

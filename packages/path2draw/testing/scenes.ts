/** Asks the module about drawings that need not be valid, for the tests of what it takes and writes. */
import { sceneAsData } from "../src/core/data.ts";
import { ValidationError } from "../src/core/result.ts";
import type { Scene, SceneData, Shape } from "../src/core/types.ts";
import type { ValidationIssue } from "../src/publicInterface.ts";
import { storeOfData } from "../src/wasm/new-store.ts";
import { issuesOfPatch } from "../src/wasm/shapes.ts";
import { newModule } from "../src/wasm/shared.ts";
import { createWasmStore, type SceneStoreOptions, type WasmStore } from "../src/wasm/store.ts";

export type Checked = { ok: true } | { ok: false; issues: ValidationIssue[] };

const checked = (issues: ValidationIssue[]): Checked =>
  issues.length ? { ok: false, issues } : { ok: true };

/** Whether it throws a ValidationError, with its issues */
export const tried = (work: () => unknown): Checked => {
  try {
    work();
    return { ok: true };
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return { ok: false, issues: [...error.issues] };
  }
};

/** A store that starts with a scene, whose lines may be kept as points */
export const storeOf = (scene: Scene, options?: SceneStoreOptions): WasmStore =>
  createWasmStore(newModule(), sceneAsData(scene), options);

/** The scene that a saved drawing is read as */
export const sceneFromData = (data: unknown): Scene => storeOfData(data, {}).getScene();

/** Reads all that is only to be checked, as a new module takes longer than that */
const reader = newModule();

/** Whether a saved drawing is read */
export const isRead = (data: unknown): boolean =>
  tried(() => createWasmStore(reader, data, {}, true)).ok;

/** As `sceneFromData`, but lines kept as points stay so */
export function sceneAsSaved(data: unknown): Scene {
  storeOfData(data, {});
  return createWasmStore(newModule(), structuredClone(data) as SceneData).getScene();
}

export const validateScene = (scene: unknown): Checked =>
  tried(() => createWasmStore(reader, scene as SceneData));

export const renderToSVG = (scene: Scene): string => storeOf(scene).inModule.svg() as string;

const inside = (path: string, patch: unknown): Checked =>
  checked(issuesOfPatch(patch).map((i) => ({ ...i, path: i.path.replace(path, "") })));

export const validateShape = (shape: unknown): Checked => inside("shape.", { op: "put", shape });

export const validateStyle = (style: unknown): Checked =>
  inside("shape.", { op: "put", shape: { type: "path", id: "a", z: "V", d: "", style } });

/** A line kept as points, as the path that it is read as */
export function strokeAsPath(stroke: Shape & { type: "stroke" }): Shape & { type: "path" } {
  const scene = { schema: 1, width: 10, height: 10, shapes: { [stroke.id]: stroke } };
  return sceneFromData(scene).shapes[stroke.id] as Shape & { type: "path" };
}

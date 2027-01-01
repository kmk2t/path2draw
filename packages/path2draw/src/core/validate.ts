import { isValidZ } from "./fractional.ts";
import { isImageSrc } from "./image.ts";
import type { Issue, Result } from "./result.ts";
import { isTextFamily, TEXT_FAMILIES } from "./text.ts";
import type { Patch, Scene, SceneData, Shape, ShapeFilter, Style } from "./types.ts";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** Names that are dangerous to use as object keys. They are not allowed as IDs. */
const FORBIDDEN_IDS = new Set(["__proto__", "constructor", "prototype"]);

type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Unlike `every`, it does not skip the holes of a sparse array: a hole would become `null` in JSON.
 */
function allNums(v: readonly unknown[], min?: number): v is number[] {
  for (let i = 0; i < v.length; i++) {
    const n = v[i];
    if (!isNum(n) || (min !== undefined && n < min)) return false;
  }
  return true;
}

function result<T>(issues: Issue[], value: T): Result<T> {
  return issues.length === 0 ? { ok: true, value } : { ok: false, issues };
}

function pushIssue(issues: Issue[], path: string, code: string, message: string): void {
  issues.push({ path, code, message });
}

function checkColorStr(v: unknown, path: string, issues: Issue[]): void {
  if (v === undefined) return;
  const msg = "a string of up to 200 characters (a CSS color)";
  if (typeof v !== "string") pushIssue(issues, path, "invalid_type", msg);
  else if (v.length > 200) pushIssue(issues, path, "out_of_range", msg);
}

function checkNumVal(
  v: unknown,
  path: string,
  ok: (n: number) => boolean,
  message: string,
  issues: Issue[],
): void {
  if (typeof v !== "number") pushIssue(issues, path, "invalid_type", message);
  else if (!Number.isFinite(v) || !ok(v)) pushIssue(issues, path, "out_of_range", message);
}

function rejectUnknown(o: Obj, allowed: readonly string[], path: string, issues: Issue[]): void {
  for (const k of Object.keys(o)) {
    if (!allowed.includes(k)) {
      pushIssue(issues, join(path, k), "unknown_property", "unknown property");
    }
  }
}

function join(path: string, key: string): string {
  return path ? `${path}.${key}` : key;
}

function checkId(v: unknown, path: string, issues: Issue[]): void {
  if (typeof v !== "string" || !ID_PATTERN.test(v) || FORBIDDEN_IDS.has(v)) {
    pushIssue(
      issues,
      path,
      "invalid_format",
      "ID must be 1 to 64 characters of letters, digits, _ or - (__proto__ etc. not allowed)",
    );
  }
}

function checkZ(v: unknown, path: string, issues: Issue[]): void {
  if (!isValidZ(v)) {
    pushIssue(issues, path, "invalid_format", "z must be a string of 0-9A-Za-z not ending in '0'");
  }
}

function checkMatrix(v: unknown, path: string, issues: Issue[]): void {
  if (!Array.isArray(v) || v.length !== 6 || !allNums(v)) {
    pushIssue(issues, path, "invalid_value", "transform must be an array of 6 finite numbers");
  }
}

function checkNumArray(v: unknown, path: string, issues: Issue[], min?: number): v is number[] {
  const ok = Array.isArray(v) && allNums(v, min);
  if (!ok) {
    pushIssue(
      issues,
      path,
      "invalid_value",
      min === undefined
        ? "an array of finite numbers"
        : `an array of finite numbers, each at least ${min}`,
    );
  }
  return ok;
}

const AT_LEAST_0 = "a finite number of at least 0";

const MAX_GROUPS = 32;

/** Every type has the same fields */
const FILTER_TYPES: Readonly<Record<ShapeFilter["type"], true>> = { glitch: true, mosaic: true };

export const VALUES = {
  filter: Object.keys(FILTER_TYPES),
  fillRule: ["nonzero", "evenodd"],
  lineCap: ["butt", "round", "square"],
  lineJoin: ["bevel", "round", "miter"],
  family: TEXT_FAMILIES,
  to: ["in", "out", "in-out"],
  easing: ["linear", "ease-in", "ease-out", "ease-in-out"],
  repeat: ["once", "loop", "alternate"],
  order: ["sequence", "together"],
  maxGroups: MAX_GROUPS,
  id: ID_PATTERN,
  forbiddenIds: [...FORBIDDEN_IDS],
} as const;

const MOTION_AMOUNTS: Readonly<Record<string, readonly string[]>> = {
  move: ["x", "y"],
  rotate: ["turns"],
  scale: ["scale"],
  fade: ["to", "stay"],
  blink: [],
  draw: ["to", "stay", "order"],
  morph: ["d", "to", "stay"],
};

const LEGACY_STROKE_KEYS = ["points", "pressures"];

const SHAPE_V1 = ["id", "z", "transform", "style", "hidden", "locked", "type"];

const DRAWING_V1 = ["schema", "width", "height", "background", "shapes"];

export const KEYS = {
  drawing: [...DRAWING_V1, "infinite"],
  shape: [
    ...SHAPE_V1,
    "d",
    "text",
    "image",
    "groups",
    "motion",
    "groupMotions",
    "filter",
    "groupFilters",
  ],
  style: [
    "fillStyle",
    "fillRule",
    "strokeStyle",
    "lineWidth",
    "lineCap",
    "lineJoin",
    "miterLimit",
    "lineDash",
    "lineDashOffset",
    "globalAlpha",
    "shadowColor",
    "shadowBlur",
    "shadowOffsetX",
    "shadowOffsetY",
    "blur",
  ],
  text: ["value", "size", "family"],
  image: ["src", "width", "height", "grayscale", "sepia", "brightness", "contrast"],
  filter: ["type", "amount", "to", "stay", "duration", "delay", "repeat", "easing"],
  motion: Object.fromEntries(
    Object.entries(MOTION_AMOUNTS).map(([type, amounts]) => [
      type,
      ["type", "duration", "delay", "repeat", "easing", ...amounts],
    ]),
  ),
} as const;

function checkStyle(v: unknown, path: string, issues: Issue[]): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "style must be an object");
    return;
  }
  rejectUnknown(v, KEYS.style, path, issues);
  const oneOf = (k: string, values: readonly string[]) => {
    const val = v[k];
    if (val !== undefined && !(typeof val === "string" && values.includes(val))) {
      pushIssue(issues, join(path, k), "invalid_value", `one of ${values.join(" / ")}`);
    }
  };
  const num = (k: string, ok: (n: number) => boolean, message: string) => {
    if (v[k] !== undefined) checkNumVal(v[k], join(path, k), ok, message, issues);
  };
  checkColorStr(v.fillStyle, join(path, "fillStyle"), issues);
  checkColorStr(v.strokeStyle, join(path, "strokeStyle"), issues);
  checkColorStr(v.shadowColor, join(path, "shadowColor"), issues);
  oneOf("fillRule", VALUES.fillRule);
  oneOf("lineCap", VALUES.lineCap);
  oneOf("lineJoin", VALUES.lineJoin);
  num("lineWidth", (n) => n > 0, "a finite number greater than 0");
  num("miterLimit", (n) => n > 0, "a finite number greater than 0");
  for (const k of ["lineDashOffset", "shadowOffsetX", "shadowOffsetY"]) {
    num(k, () => true, "a finite number");
  }
  for (const k of ["shadowBlur", "blur"]) num(k, (n) => n >= 0, AT_LEAST_0);
  num("globalAlpha", (n) => n >= 0 && n <= 1, "a number from 0 to 1");
  if (v.lineDash !== undefined) checkNumArray(v.lineDash, join(path, "lineDash"), issues, 0);
}

export function validateStyle(input: unknown): Result<Style> {
  const issues: Issue[] = [];
  checkStyle(input, "style", issues);
  return result(issues, input as Style);
}

function checkFlags(v: Obj, path: string, issues: Issue[], removable?: true): void {
  for (const k of ["hidden", "locked"]) {
    if (v[k] !== undefined && v[k] !== true && !(removable && v[k] === null)) {
      pushIssue(
        issues,
        join(path, k),
        "invalid_value",
        removable ? "true or null" : "true or absent",
      );
    }
  }
}

function checkText(v: unknown, path: string, issues: Issue[]): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "text must be an object: { value, size, family }");
    return;
  }
  rejectUnknown(v, KEYS.text, path, issues);
  if (typeof v.value !== "string") {
    pushIssue(issues, join(path, "value"), "invalid_type", "value must be a string");
  }
  checkNumVal(v.size, join(path, "size"), (n) => n > 0, "a finite number greater than 0", issues);
  if (!isTextFamily(v.family)) {
    pushIssue(issues, join(path, "family"), "invalid_value", `one of ${TEXT_FAMILIES.join(" / ")}`);
  }
}

const SHARES = ["grayscale", "sepia"];
const ADJUSTMENTS = [...SHARES, "brightness", "contrast"];

function checkImage(v: unknown, path: string, issues: Issue[]): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "image must be an object: { src, width, height }");
    return;
  }
  rejectUnknown(v, KEYS.image, path, issues);
  if (!isImageSrc(v.src)) {
    pushIssue(
      issues,
      join(path, "src"),
      "invalid_format",
      "src must be a base64 data: URL of a PNG, JPEG, WebP or GIF",
    );
  }
  for (const side of ["width", "height"]) {
    checkNumVal(v[side], join(path, side), (n) => n > 0, "a finite number greater than 0", issues);
  }
  for (const k of ADJUSTMENTS) {
    if (v[k] === undefined) continue;
    const share = SHARES.includes(k);
    const ok = (n: number) => n >= 0 && (!share || n <= 1);
    checkNumVal(v[k], join(path, k), ok, share ? "a number from 0 to 1" : AT_LEAST_0, issues);
  }
}

/** What has the motion: a group has both forms of a morph, a shape one and the `d` of the other. */
type MotionOf = "shape" | "group" | "text or image";

function checkMotion(v: unknown, path: string, issues: Issue[], of: MotionOf): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "motion must be an object: { type, duration, … }");
    return;
  }
  const oneOf = (k: string, values: readonly string[]): boolean => {
    const ok = values.includes(v[k] as string);
    if (!ok) pushIssue(issues, join(path, k), "invalid_value", `one of ${values.join(" / ")}`);
    return ok;
  };
  if (oneOf("type", Object.keys(MOTION_AMOUNTS))) {
    const amounts = MOTION_AMOUNTS[v.type as string] as readonly string[];
    rejectUnknown(v, KEYS.motion[v.type as string] as readonly string[], path, issues);
    if (v.type === "morph" && of === "text or image") {
      const message = "the motion of a text or an image cannot be a morph";
      pushIssue(issues, join(path, "type"), "invalid_value", message);
    }
    for (const k of amounts) {
      const size = k === "scale";
      if (k === "to") {
        if (v.to !== undefined || v.type === "fade") oneOf(k, VALUES.to);
      } else if (k === "d") {
        if (of === "group") {
          if (v.d !== undefined) {
            const message = "a group has no d: its two shapes are the two forms";
            pushIssue(issues, join(path, k), "invalid_value", message);
          }
        } else if (typeof v.d !== "string") {
          pushIssue(issues, join(path, k), "invalid_type", "d must be a string");
        }
      } else if (k === "order") {
        if (v.order !== undefined) oneOf(k, VALUES.order);
      } else if (k === "stay") {
        if (v.stay !== undefined) {
          checkNumVal(v.stay, join(path, k), (n) => n >= 0, AT_LEAST_0, issues);
        }
      } else {
        const message = size ? AT_LEAST_0 : "a finite number";
        checkNumVal(v[k], join(path, k), (n) => !size || n >= 0, message, issues);
      }
    }
  }
  const above0 = "a finite number greater than 0";
  checkNumVal(v.duration, join(path, "duration"), (n) => n > 0, above0, issues);
  if (v.delay !== undefined) {
    checkNumVal(v.delay, join(path, "delay"), (n) => n >= 0, AT_LEAST_0, issues);
  }
  if (v.repeat !== undefined) oneOf("repeat", VALUES.repeat);
  if (v.easing !== undefined) oneOf("easing", VALUES.easing);
}

function checkFilters(v: unknown, path: string, issues: Issue[]): void {
  if (!Array.isArray(v)) {
    pushIssue(issues, path, "invalid_type", "filter must be an array: [{ type, … }]");
    return;
  }
  if (!v.length) pushIssue(issues, path, "out_of_range", "1 filter or more, or no filter");
  const seen = new Set<unknown>();
  v.forEach((one: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(one)) {
      pushIssue(issues, at, "invalid_type", "a filter must be an object: { type, … }");
      return;
    }
    const oneOf = (key: "type" | "to" | "repeat" | "easing", values: readonly string[]) => {
      if (values.includes(one[key] as string) || (key !== "type" && one[key] === undefined)) return;
      pushIssue(issues, join(at, key), "invalid_value", `one of ${values.join(" / ")}`);
    };
    rejectUnknown(one, KEYS.filter, at, issues);
    oneOf("type", VALUES.filter);
    if (seen.has(one.type)) {
      pushIssue(issues, join(at, "type"), "invalid_value", "a filter of this type is there twice");
    }
    seen.add(one.type);
    const above0 = "a finite number greater than 0";
    checkNumVal(one.duration, join(at, "duration"), (n) => n > 0, above0, issues);
    for (const key of ["amount", "stay", "delay"]) {
      if (one[key] !== undefined) {
        checkNumVal(one[key], join(at, key), (n) => n >= 0, AT_LEAST_0, issues);
      }
    }
    oneOf("to", VALUES.to);
    oneOf("repeat", VALUES.repeat);
    oneOf("easing", VALUES.easing);
  });
}

/** Checks an object with something for the id of each group. */
function checkOfGroups(
  v: unknown,
  groups: unknown,
  at: { readonly path: string; readonly name: string; readonly what: string },
  issues: Issue[],
  check: (one: unknown, path: string) => void,
): void {
  const { path, name, what } = at;
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", `${name} must be an object (group id to ${what})`);
    return;
  }
  const ids = Object.keys(v);
  if (!ids.length) pushIssue(issues, path, "out_of_range", `1 ${what} or more, or no ${name}`);
  for (const id of ids) {
    if (Array.isArray(groups) && groups.includes(id)) check(v[id], join(path, id));
    else
      pushIssue(issues, join(path, id), "invalid_value", "the shape is in no group with this id");
  }
}

function checkGroups(v: unknown, path: string, issues: Issue[]): void {
  if (!Array.isArray(v)) {
    pushIssue(issues, path, "invalid_type", "groups must be an array of ids");
    return;
  }
  if (v.length < 1 || v.length > MAX_GROUPS) {
    pushIssue(issues, path, "out_of_range", `1 to ${MAX_GROUPS} ids, or no groups`);
  } else if (new Set(v).size < v.length) {
    pushIssue(issues, path, "invalid_value", "an id is there twice");
  }
  for (const id of v) checkId(id, path, issues);
}

function checkShape(v: unknown, path: string, issues: Issue[], schema: number): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "a shape must be an object");
    return;
  }
  checkId(v.id, join(path, "id"), issues);
  checkZ(v.z, join(path, "z"), issues);
  if (v.transform !== undefined) checkMatrix(v.transform, join(path, "transform"), issues);
  checkStyle(v.style, join(path, "style"), issues);
  checkFlags(v, path, issues);
  if (v.type === "path") {
    rejectUnknown(v, schema > 1 ? KEYS.shape : [...SHAPE_V1, "d"], path, issues);
    if (typeof v.d !== "string") {
      pushIssue(issues, join(path, "d"), "invalid_type", "d must be a string");
    }
    if (schema > 1 && v.text !== undefined) checkText(v.text, join(path, "text"), issues);
    if (schema > 1 && v.groups !== undefined) checkGroups(v.groups, join(path, "groups"), issues);
    if (schema > 1 && v.motion !== undefined) {
      const notAPath = v.text !== undefined || v.image !== undefined;
      checkMotion(v.motion, join(path, "motion"), issues, notAPath ? "text or image" : "shape");
    }
    if (schema > 1 && v.filter !== undefined) checkFilters(v.filter, join(path, "filter"), issues);
    if (schema > 1 && v.groupMotions !== undefined) {
      const at = { path: join(path, "groupMotions"), name: "groupMotions", what: "motion" };
      checkOfGroups(v.groupMotions, v.groups, at, issues, (motion, place) =>
        checkMotion(motion, place, issues, "group"),
      );
    }
    if (schema > 1 && v.groupFilters !== undefined) {
      const at = { path: join(path, "groupFilters"), name: "groupFilters", what: "filter" };
      checkOfGroups(v.groupFilters, v.groups, at, issues, (filter, place) =>
        checkFilters(filter, place, issues),
      );
    }
    if (schema > 1 && v.image !== undefined) {
      checkImage(v.image, join(path, "image"), issues);
      if (v.text !== undefined) {
        pushIssue(
          issues,
          join(path, "image"),
          "invalid_value",
          "a shape is a text or an image, not both",
        );
      }
    }
  } else if (v.type === "stroke") {
    rejectUnknown(v, [...SHAPE_V1, ...LEGACY_STROKE_KEYS], path, issues);
    const points = v.points;
    const ok = checkNumArray(points, join(path, "points"), issues);
    if (ok && points.length % 2 !== 0) {
      pushIssue(issues, join(path, "points"), "invalid_value", "x, y pairs, so an even count");
    }
    const pressures = v.pressures;
    if (pressures !== undefined) {
      const pok = checkNumArray(pressures, join(path, "pressures"), issues, 0);
      if (pok && ok && pressures.length !== points.length / 2) {
        pushIssue(
          issues,
          join(path, "pressures"),
          "invalid_value",
          "same count as the points (points.length / 2)",
        );
      }
    }
  } else {
    pushIssue(issues, join(path, "type"), "invalid_value", "type must be 'path' or 'stroke'");
  }
}

export function validateShape(input: unknown): Result<Shape> {
  const issues: Issue[] = [];
  checkShape(input, "", issues, SCHEMA);
  return result(issues, input as Shape);
}

export const SCHEMA = 2;

const SCENE_KEYS: Record<Scene["schema"], readonly string[]> = {
  1: DRAWING_V1,
  2: KEYS.drawing,
};

/** Whether the scene is an infinite canvas (no size). */
export const isInfinite = (scene: { width: number }): boolean =>
  scene.width === Number.POSITIVE_INFINITY;

/** The scene as it is saved: an infinite canvas has `infinite: true` and no size. */
export function sceneAsData(scene: Scene): SceneData {
  if (!isInfinite(scene)) return scene;
  const { width: _width, height: _height, ...rest } = scene;
  return { ...rest, infinite: true };
}

/**
 * Checks saved data (an infinite canvas is `infinite: true` with no size), and gives the scene,
 * with a size of `Infinity` for an infinite canvas.
 */
export function validateScene(input: unknown): Result<Scene> {
  const issues: Issue[] = [];
  if (!isObj(input)) {
    return {
      ok: false,
      issues: [{ path: "", code: "invalid_type", message: "Scene must be an object" }],
    };
  }
  const { schema } = input;
  const keys = typeof schema === "number" ? SCENE_KEYS[schema as Scene["schema"]] : undefined;
  if (keys) rejectUnknown(input, keys, "", issues);
  else pushIssue(issues, "schema", "invalid_value", `schema must be 1 to ${SCHEMA}`);
  const infinite = input.infinite;
  if (infinite !== undefined && infinite !== true) {
    pushIssue(issues, "infinite", "invalid_value", "infinite must be true, or left out");
  }
  for (const k of ["width", "height"] as const) {
    if (infinite !== true) {
      checkNumVal(input[k], k, (n) => n > 0, "a finite number greater than 0", issues);
    } else if (input[k] !== undefined) {
      pushIssue(issues, k, "invalid_value", "an infinite drawing has no width or height");
    }
  }
  checkColorStr(input.background, "background", issues);
  if (!isObj(input.shapes)) {
    pushIssue(issues, "shapes", "invalid_type", "shapes must be an object (ID to shape)");
  } else {
    for (const [key, shape] of Object.entries(input.shapes)) {
      const path = join("shapes", key);
      checkShape(shape, path, issues, schema === 1 ? 1 : SCHEMA);
      if (isObj(shape) && shape.id !== key) {
        pushIssue(issues, join(path, "id"), "invalid_value", "key and id differ");
      }
    }
  }
  if (infinite !== true) return result(issues, input as unknown as Scene);
  const { infinite: _infinite, ...rest } = input;
  const size = Number.POSITIVE_INFINITY;
  return result(issues, { ...rest, width: size, height: size } as unknown as Scene);
}

const PROP_KEYS = [
  "z",
  "transform",
  "style",
  "d",
  "points",
  "pressures",
  "hidden",
  "locked",
  "text",
  "image",
] as const;

/** Validation of the shape of `update`'s `props` only. The combination with the kind is checked by `applyPatch`, on the resulting shape. */
function checkProps(v: unknown, path: string, issues: Issue[]): void {
  if (!isObj(v)) {
    pushIssue(issues, path, "invalid_type", "props must be an object");
    return;
  }
  rejectUnknown(v, PROP_KEYS, path, issues);
  checkFlags(v, path, issues, true);
  if (v.z !== undefined) checkZ(v.z, join(path, "z"), issues);
  if (v.transform !== undefined && v.transform !== null)
    checkMatrix(v.transform, join(path, "transform"), issues);
  if (v.style !== undefined) checkStyle(v.style, join(path, "style"), issues);
  if (v.d !== undefined && typeof v.d !== "string") {
    pushIssue(issues, join(path, "d"), "invalid_type", "d must be a string");
  }
  if (v.points !== undefined) checkNumArray(v.points, join(path, "points"), issues);
  if (v.pressures !== undefined && v.pressures !== null)
    checkNumArray(v.pressures, join(path, "pressures"), issues, 0);
  if (v.text !== undefined) checkText(v.text, join(path, "text"), issues);
  if (v.image !== undefined) checkImage(v.image, join(path, "image"), issues);
}

export function validatePatch(input: unknown): Result<Patch> {
  const issues: Issue[] = [];
  if (!isObj(input)) {
    return {
      ok: false,
      issues: [{ path: "", code: "invalid_type", message: "a patch must be an object" }],
    };
  }
  if (input.op === "put") {
    rejectUnknown(input, ["op", "shape"], "", issues);
    checkShape(input.shape, "shape", issues, SCHEMA);
  } else if (input.op === "update") {
    rejectUnknown(input, ["op", "id", "props"], "", issues);
    checkId(input.id, "id", issues);
    checkProps(input.props, "props", issues);
  } else if (input.op === "delete") {
    rejectUnknown(input, ["op", "id"], "", issues);
    checkId(input.id, "id", issues);
  } else {
    pushIssue(issues, "op", "invalid_value", "op must be put / update / delete");
  }
  return result(issues, input as unknown as Patch);
}

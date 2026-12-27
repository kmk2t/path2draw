import { newShapeId } from "../core/id.ts";
import { parsePathData } from "../core/parse.ts";
import { isValidationError } from "../core/result.ts";
import { isTextFamily, TEXT_FAMILIES } from "../core/text.ts";
import { textBox } from "../pointer/text-box.ts";
import type {
  Drawing,
  PathStyle,
  ShapeData,
  ShapeUpdate,
  ValidationIssue,
} from "../publicInterface.ts";
import { type DrawingTool, type Input, isPlain, issuesError, orError } from "./kit.ts";
import { drawingState, STATE_SCHEMA } from "./state.ts";

const MAX_ITEMS = 100;
const MAX_POINTS = 1000;
const MAX_TEXT_LENGTH = 1000;
const MAX_TEXT_SIZE = 10_000;
const MAX_TEXT_PLACE = 1_000_000;
const ID_FORM = /^[A-Za-z0-9_-]{1,64}$/;
const FORMS = ["path", "rect", "ellipse", "line", "polyline"] as const;

type Path = NonNullable<ShapeUpdate["d"]>;
type Matrix = readonly [number, number, number, number, number, number];

const number = { type: "number" } as const;

const SHAPE_PROPERTIES = {
  path: { type: "string", description: "SVG path data, in drawing units" },
  rect: {
    type: "object",
    properties: {
      x: { ...number, description: "Left edge" },
      y: { ...number, description: "Top edge" },
      width: { ...number, exclusiveMinimum: 0 },
      height: { ...number, exclusiveMinimum: 0 },
      radius: { ...number, minimum: 0, description: "Corner radius. Square corners without it" },
    },
    required: ["x", "y", "width", "height"],
    additionalProperties: false,
  },
  ellipse: {
    type: "object",
    properties: {
      cx: { ...number, description: "Center" },
      cy: { ...number, description: "Center" },
      rx: { ...number, exclusiveMinimum: 0, description: "Half the width" },
      ry: { ...number, exclusiveMinimum: 0, description: "Half the height" },
    },
    required: ["cx", "cy", "rx", "ry"],
    additionalProperties: false,
  },
  line: {
    type: "object",
    properties: { x1: number, y1: number, x2: number, y2: number },
    required: ["x1", "y1", "x2", "y2"],
    additionalProperties: false,
  },
  polyline: {
    type: "object",
    properties: {
      points: {
        type: "array",
        minItems: 2,
        maxItems: MAX_POINTS,
        items: { type: "array", items: number, minItems: 2, maxItems: 2 },
        description: "Corners as [x, y], in order",
      },
      closed: { type: "boolean", description: "Join the last corner to the first" },
    },
    required: ["points"],
    additionalProperties: false,
  },
} as const;

const TEXT_PLACE = { ...number, minimum: -MAX_TEXT_PLACE, maximum: MAX_TEXT_PLACE } as const;

const TEXT_PROPERTY = {
  type: "object",
  description:
    "Words, such as a label. Its color is style.fillStyle (the color of the pen without it); a text has no line, so no strokeStyle",
  properties: {
    value: {
      type: "string",
      minLength: 1,
      maxLength: MAX_TEXT_LENGTH,
      description: "The words, not only spaces; a line break starts a new line. Nothing wraps",
    },
    x: { ...TEXT_PLACE, description: "Left edge" },
    y: { ...TEXT_PLACE, description: "Top edge of the first line, not its baseline" },
    size: {
      ...number,
      exclusiveMinimum: 0,
      maximum: MAX_TEXT_SIZE,
      description: "The size of the font, in drawing units. 20 when left out",
    },
    family: {
      type: "string",
      enum: TEXT_FAMILIES,
      description: "sans-serif when left out",
    },
  },
  required: ["value", "x", "y"],
  additionalProperties: false,
} as const;

const STACK_PROPERTIES = {
  above: { type: "string", description: "The id of the shape to put this one just above" },
  below: { type: "string", description: "The id of the shape to put this one just below" },
} as const;

const STYLE_PROPERTY = {
  type: "object",
  description:
    "The paint, named as in CanvasRenderingContext2D: strokeStyle, fillStyle, lineWidth, lineCap, lineJoin, lineDash, globalAlpha. A color is any CSS color",
  additionalProperties: true,
} as const;

const GROUPS_PROPERTY = {
  type: "array",
  maxItems: 32,
  items: { type: "string", pattern: ID_FORM.source },
  description:
    "The groups the shape is in, as ids from the outermost in. The person selects and moves the shapes of a group together, so give one group to all the shapes of a picture drawn with several",
} as const;

const IDS = { type: "array", items: { type: "string" } } as const;

const INPUT_SCHEMA = {
  type: "object",
  properties: {
    add: {
      type: "array",
      maxItems: MAX_ITEMS,
      description:
        "Shapes to draw, on top of the others. Give each exactly one of path, rect, ellipse, line, polyline and text",
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            pattern: ID_FORM.source,
            description: "Names the shape. Made up when left out; it is in the result",
          },
          ...SHAPE_PROPERTIES,
          text: TEXT_PROPERTY,
          style: {
            ...STYLE_PROPERTY,
            description: `${STYLE_PROPERTY.description}. What it leaves out is taken from the pen the person draws with now: the color, fill and line width, with round ends and corners. A style with a fillStyle and no strokeStyle is a fill with no line`,
          },
          groups: GROUPS_PROPERTY,
          ...STACK_PROPERTIES,
        },
        additionalProperties: false,
      },
    },
    change: {
      type: "array",
      maxItems: MAX_ITEMS,
      description:
        "Shapes to change, each by its id. Give only what changes; give at most one of path, rect, ellipse, line and polyline to redraw it, and not both moveBy and transform. A redrawn shape keeps its transform, so after moveBy the new form is drawn moved too; set transform to [1,0,0,1,0,0] to draw it where it says",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "The id of a shape in the drawing" },
          ...SHAPE_PROPERTIES,
          style: {
            ...STYLE_PROPERTY,
            description: `${STYLE_PROPERTY.description}. What is named replaces what the shape has; the rest stays`,
          },
          moveBy: {
            type: "object",
            properties: { dx: number, dy: number },
            required: ["dx", "dy"],
            additionalProperties: false,
            description: "Moves the shape from where it is drawn now, in drawing units",
          },
          transform: {
            type: "array",
            items: number,
            minItems: 6,
            maxItems: 6,
            description: "Where the shape is drawn: the a, b, c, d, e, f of a 2D matrix",
          },
          groups: {
            ...GROUPS_PROPERTY,
            description: `${GROUPS_PROPERTY.description}. They replace those the shape has; [] takes it out of all. moveBy still moves this shape only`,
          },
          ...STACK_PROPERTIES,
          hidden: { type: "boolean", description: "A hidden shape is not drawn or exported" },
          locked: { type: "boolean", description: "The person cannot select or move it" },
        },
        required: ["id"],
        additionalProperties: false,
      },
    },
    remove: {
      type: "array",
      maxItems: MAX_ITEMS,
      items: { type: "string" },
      description:
        "The ids of the shapes to remove. When all of a group that the person can select is removed, its hidden and locked shapes go too",
    },
  },
  additionalProperties: false,
} as const;

const OUTPUT_SCHEMA = orError({
  type: "object",
  properties: {
    added: { ...IDS, description: "The ids of the shapes added, in the order of add" },
    changed: { ...IDS, description: "The ids of the shapes in change" },
    removed: { ...IDS, description: "The ids of the shapes removed" },
    undoSteps: {
      type: "integer",
      description: "How many steps of the undo tool take this call back: 0 when nothing changed",
    },
    ...STATE_SCHEMA.properties,
  },
  required: ["added", "changed", "removed", "undoSteps", ...STATE_SCHEMA.required],
});

const join = (at: string, key: string | number): string =>
  typeof key === "number" ? `${at}[${key}]` : at === "" ? key : `${at}.${key}`;

class Issues {
  readonly list: ValidationIssue[] = [];

  add(path: string, message: string, offset?: number): void {
    this.list.push(offset === undefined ? { path, message } : { path, message, offset });
  }
}

function toObject(value: unknown, at: string, issues: Issues): Input | undefined {
  if (isPlain(value)) return value;
  issues.add(at, "pass an object");
  return undefined;
}

function onlyKeys(item: Input, allowed: readonly string[], at: string, issues: Issues): void {
  for (const key of Object.keys(item)) {
    if (!allowed.includes(key)) {
      issues.add(join(at, key), `not an input here; it takes ${allowed.join(", ")}`);
    }
  }
}

type Rule = "any" | "positive" | "nonnegative";

function numberAt(
  item: Input,
  key: string,
  at: string,
  issues: Issues,
  rule: Rule = "any",
): number | undefined {
  const value = item[key];
  const path = join(at, key);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    issues.add(path, "pass a finite number");
  } else if (rule === "positive" && !(value > 0)) {
    issues.add(path, "pass a number greater than 0");
  } else if (rule === "nonnegative" && value < 0) {
    issues.add(path, "pass a number that is not negative");
  } else {
    return value;
  }
  return undefined;
}

function numbersAt(item: Input, keys: readonly string[], at: string, issues: Issues) {
  const values = keys.map((key) => numberAt(item, key, at, issues));
  return values.every((value) => value !== undefined) ? (values as number[]) : undefined;
}

function readPath(value: unknown, at: string, issues: Issues): Path | undefined {
  if (typeof value !== "string") {
    issues.add(at, "pass SVG path data as a string");
    return undefined;
  }
  const { commands, error } = parsePathData(value);
  if (error) {
    issues.add(at, `not valid path data: ${error.message}`, error.index);
  } else if (commands.length === 0) {
    issues.add(at, "the path data draws nothing");
  } else {
    return value;
  }
  return undefined;
}

function readRect(value: unknown, at: string, issues: Issues): Path | undefined {
  const rect = toObject(value, at, issues);
  if (!rect) return undefined;
  onlyKeys(rect, ["x", "y", "width", "height", "radius"], at, issues);
  const x = numberAt(rect, "x", at, issues);
  const y = numberAt(rect, "y", at, issues);
  const width = numberAt(rect, "width", at, issues, "positive");
  const height = numberAt(rect, "height", at, issues, "positive");
  const radius =
    rect.radius === undefined ? 0 : numberAt(rect, "radius", at, issues, "nonnegative");
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    return undefined;
  }
  if (radius === undefined) return undefined;
  return (path) =>
    radius > 0 ? path.roundRect(x, y, width, height, radius) : path.rect(x, y, width, height);
}

function readEllipse(value: unknown, at: string, issues: Issues): Path | undefined {
  const ellipse = toObject(value, at, issues);
  if (!ellipse) return undefined;
  onlyKeys(ellipse, ["cx", "cy", "rx", "ry"], at, issues);
  const center = numbersAt(ellipse, ["cx", "cy"], at, issues);
  const x = numberAt(ellipse, "rx", at, issues, "positive");
  const y = numberAt(ellipse, "ry", at, issues, "positive");
  if (!center || x === undefined || y === undefined) return undefined;
  const [cx = 0, cy = 0] = center;
  return (path) => path.ellipse(cx, cy, x, y, 0, 0, Math.PI * 2);
}

function readLine(value: unknown, at: string, issues: Issues): Path | undefined {
  const line = toObject(value, at, issues);
  if (!line) return undefined;
  onlyKeys(line, ["x1", "y1", "x2", "y2"], at, issues);
  const ends = numbersAt(line, ["x1", "y1", "x2", "y2"], at, issues);
  if (!ends) return undefined;
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = ends;
  return (path) => {
    path.moveTo(x1, y1);
    path.lineTo(x2, y2);
  };
}

function readPoints(value: unknown, at: string, issues: Issues): [number, number][] | undefined {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_POINTS) {
    issues.add(at, `pass from 2 to ${MAX_POINTS} points, each [x, y]`);
    return undefined;
  }
  const points: [number, number][] = [];
  value.forEach((point, index) => {
    const [x, y] = Array.isArray(point) && point.length === 2 ? point : [];
    if (
      typeof x === "number" &&
      typeof y === "number" &&
      Number.isFinite(x) &&
      Number.isFinite(y)
    ) {
      points.push([x, y]);
    } else {
      issues.add(join(at, index), "pass [x, y], two finite numbers");
    }
  });
  return points.length === value.length ? points : undefined;
}

function readPolyline(value: unknown, at: string, issues: Issues): Path | undefined {
  const polyline = toObject(value, at, issues);
  if (!polyline) return undefined;
  onlyKeys(polyline, ["points", "closed"], at, issues);
  const points = readPoints(polyline.points, join(at, "points"), issues);
  const closed = polyline.closed;
  if (closed !== undefined && typeof closed !== "boolean") {
    issues.add(join(at, "closed"), "pass true or false");
    return undefined;
  }
  if (!points) return undefined;
  return (path) => {
    points.forEach(([x, y], index) => {
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    if (closed) path.closePath();
  };
}

const READERS = {
  path: readPath,
  rect: readRect,
  ellipse: readEllipse,
  line: readLine,
  polyline: readPolyline,
} as const;

function readShape(item: Input, at: string, issues: Issues, required: boolean): Path | undefined {
  const given = FORMS.filter((form) => item[form] !== undefined);
  const [form] = given;
  if (form === undefined) {
    if (required) issues.add(at, `give the shape: one of ${FORMS.join(", ")}`);
    return undefined;
  }
  if (given.length > 1) {
    issues.add(at, `give one shape, not ${given.join(" and ")}`);
    return undefined;
  }
  return READERS[form](item[form], join(at, form), issues);
}

function readWords(value: unknown, at: string, issues: Issues): string | undefined {
  if (typeof value === "string" && value.trim() !== "" && [...value].length <= MAX_TEXT_LENGTH) {
    return value;
  }
  issues.add(at, `pass from 1 to ${MAX_TEXT_LENGTH} characters, not only spaces`);
  return undefined;
}

function placeAt(item: Input, key: "x" | "y", at: string, issues: Issues): number | undefined {
  const value = numberAt(item, key, at, issues);
  if (value === undefined || Math.abs(value) <= MAX_TEXT_PLACE) return value;
  issues.add(join(at, key), `pass a number from -${MAX_TEXT_PLACE} to ${MAX_TEXT_PLACE}`);
  return undefined;
}

function readText(value: unknown, at: string, issues: Issues) {
  const item = toObject(value, at, issues);
  if (!item) return undefined;
  onlyKeys(item, ["value", "x", "y", "size", "family"], at, issues);
  const words = readWords(item.value, join(at, "value"), issues);
  const x = placeAt(item, "x", at, issues);
  const y = placeAt(item, "y", at, issues);
  const size = item.size === undefined ? 20 : numberAt(item, "size", at, issues, "positive");
  if (size !== undefined && size > MAX_TEXT_SIZE) {
    issues.add(join(at, "size"), `pass at most ${MAX_TEXT_SIZE}`);
  }
  const family = item.family ?? "sans-serif";
  if (!isTextFamily(family)) {
    issues.add(join(at, "family"), `pass one of ${TEXT_FAMILIES.join(", ")}`);
    return undefined;
  }
  if (words === undefined || x === undefined || y === undefined) return undefined;
  if (size === undefined || size > MAX_TEXT_SIZE) return undefined;
  const text = { value: words, size, family };
  return { d: textBox(text), text, transform: [1, 0, 0, 1, x, y] as const };
}

function readForm(item: Input, at: string, issues: Issues) {
  if (item.text === undefined) {
    const d = readShape(item, at, issues, true);
    return d === undefined ? undefined : { d };
  }
  const other = FORMS.find((form) => item[form] !== undefined);
  if (other === undefined) return readText(item.text, join(at, "text"), issues);
  issues.add(at, `give one shape, not ${other} and text`);
  return undefined;
}

function readStyle(item: Input, at: string, issues: Issues): PathStyle | undefined {
  if (item.style === undefined) return undefined;
  return toObject(item.style, join(at, "style"), issues) as PathStyle | undefined;
}

function readGroupStrings(item: Input, at: string, issues: Issues): readonly string[] | undefined {
  const { groups } = item;
  if (groups === undefined) return undefined;
  if (Array.isArray(groups) && groups.every((id) => typeof id === "string")) return groups;
  issues.add(join(at, "groups"), "pass an array of group ids (strings)");
  return undefined;
}

function readList(input: Input, key: string, issues: Issues): readonly unknown[] {
  const list = input[key];
  if (list === undefined) return [];
  if (!Array.isArray(list)) {
    issues.add(key, "pass an array");
    return [];
  }
  if (list.length > MAX_ITEMS) {
    issues.add(key, `pass at most ${MAX_ITEMS} items in one call`);
    return [];
  }
  return list;
}

function readStack(
  item: Input,
  at: string,
  issues: Issues,
  placed: ReadonlySet<string>,
): ShapeUpdate["z"] {
  const { above, below } = item;
  if (above !== undefined && below !== undefined) {
    issues.add(at, "give above or below, not both");
    return undefined;
  }
  const key = above !== undefined ? "above" : "below";
  const target = above ?? below;
  if (target === undefined) return undefined;
  if (typeof target !== "string" || !placed.has(target)) {
    issues.add(join(at, key), "no shape in the drawing has this id");
    return undefined;
  }
  return above !== undefined ? { above: target } : { below: target };
}

function readFlag(item: Input, key: "hidden" | "locked", at: string, issues: Issues) {
  const flag = item[key];
  if (flag !== undefined && typeof flag !== "boolean") {
    issues.add(join(at, key), "pass true or false");
    return undefined;
  }
  return flag;
}

function readMatrix(value: unknown, at: string, issues: Issues): Matrix | undefined {
  if (!Array.isArray(value) || value.length !== 6 || !value.every(Number.isFinite)) {
    issues.add(at, "pass 6 finite numbers: the a, b, c, d, e, f of a 2D matrix");
    return undefined;
  }
  return value as unknown as Matrix;
}

interface Plan {
  readonly updates: readonly ShapeUpdate[];
  readonly origins: readonly string[];
  readonly added: readonly string[];
  readonly changed: readonly string[];
  readonly removed: readonly string[];
}

const ADD_KEYS = ["id", ...FORMS, "text", "style", "groups", "above", "below"];
const CHANGE_KEYS = [
  "id",
  ...FORMS,
  "style",
  "moveBy",
  "transform",
  "groups",
  "above",
  "below",
  "hidden",
  "locked",
];

function defaultStyle(drawing: Drawing): PathStyle {
  return {
    strokeStyle: drawing.color,
    lineWidth: drawing.lineWidth,
    ...(drawing.fill !== null && { fillStyle: drawing.fill }),
    lineCap: "round",
    lineJoin: "round",
  };
}

function addedStyle(
  drawing: Drawing,
  given: PathStyle | undefined,
  isText: boolean,
  at: string,
  issues: Issues,
): PathStyle {
  if (isText) {
    if (given?.strokeStyle !== undefined) {
      issues.add(join(at, "style.strokeStyle"), "a text has no line; give its color as fillStyle");
    }
    return { fillStyle: drawing.color, ...given };
  }
  const fillOnly = given?.fillStyle !== undefined && given.strokeStyle === undefined;
  return fillOnly ? given : { ...defaultStyle(drawing), ...given };
}

function planAdd(
  drawing: Drawing,
  input: Input,
  issues: Issues,
  updates: ShapeUpdate[],
  origins: string[],
  placed: Set<string>,
): string[] {
  const ids: string[] = [];
  const groupIds = new Set(drawing.shapes.flatMap((shape) => shape.groups ?? []));
  readList(input, "add", issues).forEach((value, index) => {
    const at = join("add", index);
    const item = toObject(value, at, issues);
    if (!item) return;
    onlyKeys(item, ADD_KEYS, at, issues);
    let id: string | undefined;
    if (item.id === undefined) {
      do id = newShapeId();
      while (placed.has(id));
    } else if (typeof item.id !== "string" || !ID_FORM.test(item.id)) {
      issues.add(join(at, "id"), "pass 1 to 64 letters, digits, _ or -");
    } else if (placed.has(item.id)) {
      issues.add(join(at, "id"), "a shape has this id already; use change to change it");
    } else if (groupIds.has(item.id)) {
      issues.add(join(at, "id"), "a group has this id; give the shape another one");
    } else {
      id = item.id;
    }
    const form = readForm(item, at, issues);
    const given = readStyle(item, at, issues);
    const style = addedStyle(drawing, given, item.text !== undefined, at, issues);
    const groups = readGroupStrings(item, at, issues);
    for (const group of groups ?? []) groupIds.add(group);
    const z = readStack(item, at, issues, placed);
    if (id === undefined || form === undefined) return;
    updates.push({ id, ...form, style, ...(groups && { groups }), ...(z && { z }) });
    origins.push(at);
    placed.add(id);
    ids.push(id);
  });
  return ids;
}

function planChange(
  input: Input,
  issues: Issues,
  updates: ShapeUpdate[],
  origins: string[],
  placed: ReadonlySet<string>,
  existing: ReadonlyMap<string, ShapeData>,
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  readList(input, "change", issues).forEach((value, index) => {
    const at = join("change", index);
    const item = toObject(value, at, issues);
    if (!item) return;
    onlyKeys(item, CHANGE_KEYS, at, issues);
    const { id } = item;
    const shape = typeof id === "string" ? existing.get(id) : undefined;
    if (typeof id !== "string" || !shape) {
      issues.add(join(at, "id"), "no shape in the drawing has this id");
      return;
    }
    if (seen.has(id)) {
      issues.add(join(at, "id"), "this id is in change twice; give everything for it in one item");
      return;
    }
    seen.add(id);
    const update: { -readonly [K in keyof ShapeUpdate]: ShapeUpdate[K] } = { id };
    const d = readShape(item, at, issues, false);
    if (d !== undefined) update.d = d;
    const style = readStyle(item, at, issues);
    if (style) update.style = style;
    if (item.moveBy !== undefined && item.transform !== undefined) {
      issues.add(at, "give moveBy or transform, not both");
    } else if (item.moveBy !== undefined) {
      const moveBy = toObject(item.moveBy, join(at, "moveBy"), issues);
      if (moveBy) {
        onlyKeys(moveBy, ["dx", "dy"], join(at, "moveBy"), issues);
        const delta = numbersAt(moveBy, ["dx", "dy"], join(at, "moveBy"), issues);
        if (delta) {
          const [a, b, c, dd, e, f] = shape.transform ?? [1, 0, 0, 1, 0, 0];
          update.transform = [a, b, c, dd, e + (delta[0] ?? 0), f + (delta[1] ?? 0)];
        }
      }
    } else if (item.transform !== undefined) {
      const matrix = readMatrix(item.transform, join(at, "transform"), issues);
      if (matrix) update.transform = matrix;
    }
    const groups = readGroupStrings(item, at, issues);
    if (groups) update.groups = groups;
    const z = readStack(item, at, issues, placed);
    if (z) update.z = z;
    const hidden = readFlag(item, "hidden", at, issues);
    if (hidden !== undefined) update.hidden = hidden;
    const locked = readFlag(item, "locked", at, issues);
    if (locked !== undefined) update.locked = locked;
    if (Object.keys(update).length === 1 && Object.keys(item).length === 1) {
      issues.add(at, "nothing to change: give what changes besides the id");
    }
    updates.push(update);
    origins.push(at);
    ids.push(id);
  });
  return ids;
}

function planRemove(
  input: Input,
  issues: Issues,
  existing: ReadonlyMap<string, ShapeData>,
  changing: readonly string[],
): string[] {
  const ids: string[] = [];
  readList(input, "remove", issues).forEach((id, index) => {
    const at = join("remove", index);
    if (typeof id !== "string" || !existing.has(id)) {
      issues.add(at, "no shape in the drawing has this id");
    } else if (ids.includes(id)) {
      issues.add(at, "this id is in remove twice");
    } else if (changing.includes(id)) {
      issues.add(at, "this shape is changed in this call; remove it or change it, not both");
    } else {
      ids.push(id);
    }
  });
  return ids;
}

function plan(drawing: Drawing, input: Input): Plan | { issues: ValidationIssue[] } {
  const issues = new Issues();
  const existing = new Map(drawing.shapes.map((shape) => [shape.id, shape]));
  const updates: ShapeUpdate[] = [];
  const origins: string[] = [];
  const placed = new Set(existing.keys());
  const added = planAdd(drawing, input, issues, updates, origins, placed);
  const changed = planChange(input, issues, updates, origins, placed, existing);
  const removed = planRemove(input, issues, existing, changed);
  if (issues.list.length > 0) return { issues: issues.list };
  return { updates, origins, added, changed, removed };
}

function laidOnItem(error: unknown, origins: readonly string[]): ValidationIssue[] | undefined {
  if (!isValidationError(error)) return undefined;
  const index = /shapes\[(\d+)\]/.exec(error.message)?.[1];
  const at = index === undefined ? "" : (origins[Number(index)] ?? "");
  return error.issues.map((issue) => ({
    ...issue,
    path: join(at, issue.path.replace(/^shape\./, "")),
  }));
}

function wasWritten(before: ReadonlyMap<string, ShapeData>, drawing: Drawing): boolean {
  const after = drawing.shapes;
  return after.length !== before.size || after.some((shape) => before.get(shape.id) !== shape);
}

export const editShapes: DrawingTool = {
  name: "path2draw_edit_shapes",
  description:
    "Draws, changes and removes shapes in one call: draw a figure from a few shapes, label it with text, or move or recolor many at once. All of it is checked first, and if anything is wrong nothing changes and the error says which item. Read the drawing first to know the ids and where things are. The call can be taken back with the undo tool.",
  inputSchema: INPUT_SCHEMA,
  outputSchema: OUTPUT_SCHEMA,
  annotations: { readOnlyHint: false, untrustedContentHint: true },
  run(drawing, input) {
    const planned = plan(drawing, input);
    if ("issues" in planned) return issuesError(planned.issues);
    const { updates, origins, added, changed, removed } = planned;
    const before = new Map(drawing.shapes.map((shape) => [shape.id, shape]));
    let undoSteps = 0;
    if (updates.length > 0) {
      try {
        drawing.update(updates);
      } catch (error) {
        const issues = laidOnItem(error, origins);
        if (issues) return issuesError(issues);
        throw error;
      }
      if (wasWritten(before, drawing)) undoSteps += 1;
    }
    const gone = removed.length > 0 ? drawing.remove(removed) : [];
    if (gone.length > 0) undoSteps += 1;
    return { added, changed, removed: gone, undoSteps, ...drawingState(drawing) };
  },
};

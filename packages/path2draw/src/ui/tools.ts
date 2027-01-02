import {
  editTool,
  eraserTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
  type Tool,
  textTool,
} from "../index.ts";
import { selectTool } from "../pointer/select.ts";
import type { AppTool, Labels, ToolName } from "../publicInterface.ts";
import { createSvgIcon, type IconSpec } from "./svg.ts";

export type { AppTool, ToolName };

/**
 * What {@link ToolDef.make} gets to make a path2draw tool. The color and the width are not here:
 * the app keeps them in `drawing.color` and `drawing.lineWidth`, which `penTool()`, `polylineTool()`
 * and `shapeTool()` read when a line starts.
 */
export interface ToolContext {
  /** How far from the pointer a shape is hit: 16 for a finger, 8 for a mouse or a pen. */
  readonly reach: (event: PointerEvent) => number;
  /** The words of the app, for the names a tool gives its own fields. Left out, a tool uses its English default. */
  readonly labels?: Labels;
}

/**
 * A tool of the toolbar: its name, its icon and how to make the path2draw tool.
 * Give `tools` a whole one, with an id of its own, to put another button on the toolbar.
 */
export interface ToolDef {
  /** A name that is unique in the editor, such as `"pen"`. */
  readonly id: string;
  /** True if the tool uses the color and the width. A color picked while a tool that does not paint is on switches to the first tool that paints. */
  readonly paints: boolean;
  /** True if the tool shows the selected shape. Switching to a tool that does not clears the selection. */
  readonly selects: boolean;
  /** The icon: an SVG of 24 by 24 drawn with `currentColor`, as an SVG string or a factory returning an `SVGElement`. */
  readonly icon: IconSpec;
  /** A key of {@link Labels}, or the text itself. */
  readonly label: string;
  /** The keyboard shortcut, such as `"p"` or `"shift+e"`. */
  readonly key?: string;
  /**
   * Tools with the same `group` share one slot of the toolbar: it shows the one picked last, and a
   * ▾ button opens a menu of them. A group of one tool is an ordinary button. `rect`, `roundRect`
   * and `ellipse` are in `"shapes"`, `eraser` and `partEraser` in `"erasers"`, `select`,
   * `move` and `edit` in `"selection"`. The ▾ button is named by the group: a key of {@link Labels}, or the text
   * itself. `group: undefined` on a tool of the app gives it a button of its own again.
   */
  readonly group?: string;
  /** Makes the path2draw tool, when the tool is picked. A tool made without its own color and width draws with the app's. */
  make(context: ToolContext): Tool;
}

const svg =
  (d: string): (() => SVGSVGElement) =>
  () =>
    createSvgIcon(d);

/**
 * The pen: a freehand line of the editor's color and width.
 */
export function pen(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "pen",
    paints: true,
    selects: false,
    icon: svg("m4 20 1-4L16 5l3 3L8 19zM14 7l3 3"),
    label: "pen",
    key: "p",
    make: () => penTool(),
    ...options,
  };
}

/**
 * The line: a line of straight pieces. The first release draws a line from the press, and each
 * release after it adds a point to the end of the same line. A double press, Enter, Escape or a
 * release at the first point ends it.
 */
export function line(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "line",
    paints: true,
    selects: false,
    icon: svg("M5 19 19 5"),
    label: "line",
    key: "l",
    make: () => polylineTool(),
    ...options,
  };
}

/**
 * The text: a text field where the canvas is pressed, in the color of the editor.
 */
export function text(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "text",
    paints: true,
    selects: false,
    icon: svg("M5 6V4h14v2M12 4v16M9 20h6"),
    label: "text",
    key: "t",
    make: ({ labels }) => textTool({ label: labels?.text, sizeByDrag: true }),
    ...options,
  };
}

/**
 * The rectangle.
 */
export function rect(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "rect",
    paints: true,
    selects: false,
    icon: svg("M4 6h16v12H4z"),
    label: "rect",
    key: "r",
    group: "shapes",
    make: () => shapeTool(),
    ...options,
  };
}

/**
 * The rectangle with rounded corners (20% of the shorter side). Shift makes a square.
 */
export function roundRect(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "roundRect",
    paints: true,
    selects: false,
    icon: svg("M8 5h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"),
    label: "roundRect",
    key: "shift+r",
    group: "shapes",
    make: () => shapeTool({ shape: "roundRect" }),
    ...options,
  };
}

/**
 * The ellipse: fits the box from where the pointer goes down to where it goes up. Shift, or a
 * box that is almost square, makes a circle.
 */
export function ellipse(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "ellipse",
    paints: true,
    selects: false,
    icon: svg("M21 12a9 6 0 1 1-18 0 9 6 0 0 1 18 0z"),
    label: "ellipse",
    key: "o",
    group: "shapes",
    make: () => shapeTool({ shape: "ellipse" }),
    ...options,
  };
}

/**
 * The eraser: removes every shape it touches.
 */
export function eraser(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "eraser",
    paints: false,
    selects: false,
    icon: svg("M8 19 3.5 14.5l9-9 6 6L11 19zM8 10l6 6M11 19h9"),
    label: "eraser",
    key: "e",
    group: "erasers",
    make: ({ reach }) => eraserTool({ radius: reach }),
    ...options,
  };
}

/**
 * The part eraser: erases only the part of a line it touches.
 */
export function partEraser(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "partEraser",
    paints: false,
    selects: false,
    icon: svg("m7 11.5 6.5-6.5 4.5 4.5-6.5 6.5zM3 20h5.5M15.5 20H21"),
    label: "partEraser",
    key: "shift+e",
    group: "erasers",
    make: ({ reach }) => eraserTool({ part: true, radius: reach }),
    ...options,
  };
}

const makeEditToolKeepTheCaretInSight = (): void => {
  textTool();
};

const makeSelectTool: ToolDef["make"] = ({ reach, labels }) => {
  makeEditToolKeepTheCaretInSight();
  return selectTool({ tolerance: reach, textLabel: labels?.text ?? "Text" });
};

export function select(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "select",
    paints: false,
    selects: true,
    icon: svg("m6 3 13 9-6 1.5L10 20z"),
    label: "select",
    key: "v",
    group: "selection",
    make: makeSelectTool,
    ...options,
  };
}

/**
 * The move tool: selects a shape and drags it.
 */
export function move(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "move",
    paints: false,
    selects: true,
    icon: svg("M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"),
    label: "move",
    key: "v",
    group: "selection",
    make: ({ reach }) => moveTool({ tolerance: reach }),
    ...options,
  };
}

/**
 * The edit tool: selects a shape and drags its points.
 */
export function edit(options: Partial<ToolDef> = {}): ToolDef {
  return {
    id: "edit",
    paints: false,
    selects: true,
    icon: svg(
      "M6.4 16.2 9.9 9M13.2 8.6l4.3 5.8M7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM21 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
    ),
    label: "edit",
    key: "a",
    group: "selection",
    make: ({ reach, labels }) => {
      makeEditToolKeepTheCaretInSight();
      return editTool({ tolerance: reach, textLabel: labels?.text });
    },
    ...options,
  };
}

const DEFAULT_TOOLS: Record<ToolName, () => ToolDef> = {
  select,
  move,
  edit,
  pen,
  eraser,
  partEraser,
  line,
  rect,
  roundRect,
  ellipse,
  text,
};

type ToolPatch = Partial<Omit<ToolDef, "id">> & { readonly id: ToolName };

export const TOOL_NAMES = Object.keys(DEFAULT_TOOLS) as ToolName[];

const isPartOfSelect = (id: string): boolean => id === "move" || id === "edit";

export const DEFAULT_TOOL_NAMES = TOOL_NAMES.filter((name) => !isPartOfSelect(name));

/** The tool that is on at the start when the app is given no `tools`, though it is not the first on the toolbar. */
export const DEFAULT_FIRST_TOOL: ToolName = "pen";

export const findTool = (tools: readonly ToolDef[], id: string): ToolDef | undefined =>
  tools.find((t) => t.id === id) ??
  (isPartOfSelect(id) ? tools.find((t) => t.id === "select") : undefined);

export const canEditPoints = (tools: readonly ToolDef[]): boolean => {
  const tool = findTool(tools, "edit");
  return tool?.id === "edit" || tool?.make === makeSelectTool;
};

export function allTools(): ToolDef[] {
  return TOOL_NAMES.map((name) => DEFAULT_TOOLS[name]());
}

const isToolName = (id: unknown): id is ToolName =>
  typeof id === "string" && Object.hasOwn(DEFAULT_TOOLS, id);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isValidIcon = (value: unknown): value is IconSpec =>
  typeof value === "string" || typeof value === "function";

function fail(message: string): never {
  throw new TypeError(
    `mountDrawingApp: ${message}. Tools: ${TOOL_NAMES.map((n) => `"${n}"`).join(", ")}, one of them with fields to change, or a custom AppTool.`,
  );
}

function checkPatchFields(fields: Record<string, unknown>, id: string): void {
  if (fields.paints !== undefined && typeof fields.paints !== "boolean") {
    fail(`the tool "${id}" has an invalid paints`);
  }
  if (fields.selects !== undefined && typeof fields.selects !== "boolean") {
    fail(`the tool "${id}" has an invalid selects`);
  }
  if (fields.icon !== undefined && !isValidIcon(fields.icon)) {
    fail(`the tool "${id}" has an invalid icon`);
  }
  if (fields.label !== undefined && typeof fields.label !== "string") {
    fail(`the tool "${id}" has an invalid label`);
  }
  if (fields.key !== undefined && typeof fields.key !== "string") {
    fail(`the tool "${id}" has an invalid key`);
  }
  if (fields.group !== undefined && typeof fields.group !== "string") {
    fail(`the tool "${id}" has an invalid group`);
  }
  if (fields.make !== undefined && typeof fields.make !== "function") {
    fail(`the tool "${id}" has an invalid make`);
  }
}

export function resolveTools(list: readonly (string | AppTool)[]): ToolDef[] {
  const items: readonly unknown[] = Array.isArray(list) ? list : [];
  if (items.length === 0) fail("`tools` has no tool");
  const tools = items.map((item): ToolDef => {
    if (isToolName(item)) return DEFAULT_TOOLS[item]();
    if (typeof item === "string") fail(`there is no tool "${item}"`);
    if (!isRecord(item)) fail(`${String(item)} is not a tool`);
    if (isToolName(item.id)) {
      checkPatchFields(item, item.id);
      return { ...DEFAULT_TOOLS[item.id](), ...(item as ToolPatch) };
    }
    const missing: string[] = [];
    if (typeof item.id !== "string" || item.id === "") missing.push("id");
    if (typeof item.paints !== "boolean") missing.push("paints");
    if (typeof item.selects !== "boolean") missing.push("selects");
    if (!isValidIcon(item.icon)) missing.push("icon");
    if (typeof item.label !== "string") missing.push("label");
    if (typeof item.make !== "function") missing.push("make");
    if (missing.length > 0) {
      fail(`the tool "${String(item.id)}" is new and has no ${missing.join(", ")}`);
    }
    checkPatchFields(item, item.id as string);
    return item as unknown as ToolDef;
  });
  const ids = tools.map((t) => t.id);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice !== undefined) fail(`two tools have the id "${twice}"`);
  return tools;
}

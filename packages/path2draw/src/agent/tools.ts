import { isValidationError } from "../core/result.ts";
import type { Drawing, DrawingToolInfo, ValidationIssue } from "../publicInterface.ts";
import { drawingState, STATE_SCHEMA } from "./state.ts";

type Input = Readonly<Record<string, unknown>>;

export interface DrawingTool extends DrawingToolInfo {
  run(drawing: Drawing, input: Input): unknown;
}

export interface ToolError {
  readonly error: string;
  readonly issues?: readonly ValidationIssue[];
}

const ERROR_SCHEMA = {
  type: "object",
  description: "What went wrong, to fix the input and try again. Nothing was changed",
  properties: {
    error: { type: "string" },
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string", description: "Which part of the input is wrong" },
          message: { type: "string" },
          offset: {
            type: "number",
            description: "Where in the path data the error is, counted in characters",
          },
        },
        required: ["path", "message"],
      },
    },
  },
  required: ["error"],
} as const;

export const orError = (schema: Input): Input => ({ anyOf: [schema, ERROR_SCHEMA] });

export function inputError(path: string, message: string): ToolError {
  return { error: `${path}: ${message}`, issues: [{ path, message }] };
}

export function errorValue(error: unknown): ToolError {
  if (isValidationError(error)) {
    return { error: error.message, issues: error.issues.map((issue) => ({ ...issue })) };
  }
  return { error: error instanceof Error ? error.message : String(error) };
}

const isPlain = (value: unknown): value is Input =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function unknownInput(tool: DrawingTool, input: Input): ToolError | undefined {
  const known = Object.keys((tool.inputSchema.properties as Input | undefined) ?? {});
  const name = Object.keys(input).find((key) => !known.includes(key));
  if (name === undefined) return undefined;
  return inputError(
    name,
    known.length > 0
      ? `${tool.name} takes no such input; it takes ${known.join(", ")}`
      : `${tool.name} takes no input`,
  );
}

export function runTool(tool: DrawingTool, drawing: Drawing, input: unknown): unknown {
  const given = input ?? {};
  if (!isPlain(given)) return inputError("", "pass an object");
  const unknown = unknownInput(tool, given);
  if (unknown) return unknown;
  try {
    return structuredClone(tool.run(drawing, given));
  } catch (error) {
    return errorValue(error);
  }
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const readDrawing: DrawingTool = {
  name: "path2draw_read_drawing",
  description:
    "Reads the drawing: its size, each shape (its id, the box around it and its style), the shapes the person has selected, and whether there is something to undo. Use it before changing shapes, to find their ids and where they are, and after, to see the result.",
  inputSchema: {
    type: "object",
    properties: {
      ids: {
        type: "array",
        items: { type: "string" },
        description:
          "Read only the shapes with these ids, each with its SVG path data. Leave it out to read every shape",
      },
      includePathData: {
        type: "boolean",
        default: false,
        description:
          "Also give the SVG path data of every shape. A line drawn by hand has long path data",
      },
    },
    additionalProperties: false,
  },
  outputSchema: orError(STATE_SCHEMA),
  annotations: { readOnlyHint: true },
  run(drawing, { ids, includePathData }) {
    if (ids !== undefined && !isStrings(ids)) {
      return inputError("ids", "pass an array of the ids of shapes");
    }
    if (includePathData !== undefined && typeof includePathData !== "boolean") {
      return inputError("includePathData", "pass true or false");
    }
    return drawingState(drawing, { ids, includePathData });
  },
};

const exportDrawing: DrawingTool = {
  name: "path2draw_export",
  description:
    "Gives the whole drawing as SVG text, to show it or save it as a picture, or as the saved drawing in JSON, which the page can load again to go on editing.",
  inputSchema: {
    type: "object",
    properties: {
      format: {
        type: "string",
        enum: ["svg", "json"],
        description: "svg gives { svg: <the SVG text> }; json gives { json: <the saved drawing> }",
      },
    },
    required: ["format"],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
  run(drawing, { format }) {
    if (format === "svg") return { svg: drawing.toSVG() };
    if (format === "json") return { json: drawing.toJSON() };
    return inputError("format", 'pass "svg" or "json"');
  },
};

export const TOOLS: readonly DrawingTool[] = [readDrawing, exportDrawing];

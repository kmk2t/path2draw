import { isValidationError } from "../core/result.ts";
import type { Drawing, DrawingToolInfo, ValidationIssue } from "../publicInterface.ts";

export type Input = Readonly<Record<string, unknown>>;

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

export function issuesError(issues: readonly ValidationIssue[]): ToolError {
  return {
    error: issues.map(({ path, message }) => `${path || "(input)"}: ${message}`).join("; "),
    issues,
  };
}

export function errorValue(error: unknown): ToolError {
  if (isValidationError(error)) {
    return { error: error.message, issues: error.issues.map((issue) => ({ ...issue })) };
  }
  return { error: error instanceof Error ? error.message : String(error) };
}

export const isPlain = (value: unknown): value is Input =>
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

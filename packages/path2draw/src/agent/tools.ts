import { editShapes } from "./edit.ts";
import { redoTool, undoTool } from "./history.ts";
import { type DrawingTool, inputError, orError } from "./kit.ts";
import { drawingState, STATE_SCHEMA } from "./state.ts";

export { type DrawingTool, runTool } from "./kit.ts";

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const readDrawing: DrawingTool = {
  name: "path2draw_read_drawing",
  description:
    "Reads the drawing: its size (on an infinite canvas, the part the person sees now), each shape (its id, the box around it, its style, the words of a text, and the size of an image), the shapes the person has selected, and whether there is something to undo. Use it before changing shapes, to find their ids and where they are, and after, to see the result.",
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
  annotations: { readOnlyHint: true, untrustedContentHint: true },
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
  outputSchema: orError({
    type: "object",
    properties: {
      svg: { type: "string", description: "The SVG text, when format is svg" },
      json: { type: "object", description: "The saved drawing, when format is json" },
    },
  }),
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  run(drawing, { format }) {
    if (format === "svg") return { svg: drawing.toSVG() };
    if (format === "json") return { json: drawing.toJSON() };
    return inputError("format", 'pass "svg" or "json"');
  },
};

export const TOOLS: readonly DrawingTool[] = [
  readDrawing,
  editShapes,
  undoTool,
  redoTool,
  exportDrawing,
];

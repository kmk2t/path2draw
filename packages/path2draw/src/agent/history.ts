import type { Drawing } from "../publicInterface.ts";
import { type DrawingTool, inputError, orError } from "./kit.ts";
import { drawingState, STATE_SCHEMA } from "./state.ts";

const MAX_STEPS = 50;

function stepsOf(input: unknown): number | undefined {
  if (input === undefined) return 1;
  if (typeof input === "number" && Number.isInteger(input) && input >= 1 && input <= MAX_STEPS) {
    return input;
  }
  return undefined;
}

const inputSchema = {
  type: "object",
  properties: {
    steps: {
      type: "integer",
      minimum: 1,
      maximum: MAX_STEPS,
      default: 1,
      description: "How many steps to go back, or forward. Fewer happen when there are no more",
    },
  },
  additionalProperties: false,
} as const;

function stepTool(options: {
  name: string;
  description: string;
  counted: "undone" | "redone";
  canStep: (drawing: Drawing) => boolean;
  step: (drawing: Drawing) => void;
}): DrawingTool {
  const { counted, canStep, step } = options;
  return {
    name: options.name,
    description: options.description,
    inputSchema,
    outputSchema: orError({
      type: "object",
      properties: {
        [counted]: { type: "integer", description: "The number of steps that were taken" },
        ...STATE_SCHEMA.properties,
      },
      required: [counted, ...STATE_SCHEMA.required],
    }),
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    run(drawing, { steps }) {
      const wanted = stepsOf(steps);
      if (wanted === undefined) {
        return inputError("steps", `pass a whole number from 1 to ${MAX_STEPS}`);
      }
      let taken = 0;
      while (taken < wanted && canStep(drawing)) {
        step(drawing);
        taken += 1;
      }
      return { [counted]: taken, ...drawingState(drawing) };
    },
  };
}

export const undoTool = stepTool({
  name: "path2draw_undo",
  description:
    "Takes back the last changes to the drawing, the person's and your own alike: each call to the edit tool is one or two steps (its undoSteps), and each stroke or move the person made is one. Check the result to see what is left.",
  counted: "undone",
  canStep: (drawing) => drawing.canUndo,
  step: (drawing) => drawing.undo(),
});

export const redoTool = stepTool({
  name: "path2draw_redo",
  description:
    "Brings back the changes that the undo tool took back. It has nothing to bring back once the drawing was changed after an undo.",
  counted: "redone",
  canStep: (drawing) => drawing.canRedo,
  step: (drawing) => drawing.redo(),
});

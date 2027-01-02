import type { Patch } from "../core/types.ts";
import type { EraserToolOptions } from "../publicInterface.ts";
import {
  checkOptionalBoolean,
  checkOptionalNumberOrFunction,
  defineTool,
  resolvePositiveOption,
  type Tool,
} from "./tool.ts";
import type { PointerSample } from "./track.ts";

export type { EraserToolOptions };

/** An eraser that is pressed */
export interface Erasing {
  /** Goes straight on to a point. When that touched something more, the drawing shows it itself */
  to(x: number, y: number): "shown" | undefined;
  /** What to write */
  end(): readonly Patch[];
}

export function eraserTool(options: EraserToolOptions = {}): Tool {
  checkOptionalBoolean("eraserTool", "part", options.part);
  checkOptionalNumberOrFunction("eraserTool", "radius", options.radius, true);
  const isPart = options.part ?? false;
  return defineTool(
    (first, { store, erase: begin, setDraft }) => {
      const radius = resolvePositiveOption("eraserTool", "radius", options.radius, first.event, 8);
      const erasing = begin(radius, isPart);
      const erase = ({ x, y }: PointerSample): void => {
        const shown = erasing.to(x, y);
        if (shown) setDraft(shown);
      };
      erase(first);
      return {
        move: (samples) => samples.forEach(erase),
        end(last) {
          erase(last);
          const patches = erasing.end();
          if (patches.length > 0) {
            const step = store.beginStep();
            store.apply(patches);
            step.commit();
          }
          setDraft([]);
        },
        cancel: () => setDraft([]),
      };
    },
    // What is left of a line is cut where it is
    isPart ? { atRest: true } : undefined,
  );
}

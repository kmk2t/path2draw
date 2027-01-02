import type { Patch, ShapeId } from "../core/index.ts";
import { withOtherForms } from "../core/morph-pairs.ts";
import type { EraserToolOptions } from "../publicInterface.ts";
import { touchableFor } from "./hit.ts";
import { partEraserTool } from "./part-eraser.ts";
import {
  checkOptionalBoolean,
  checkOptionalNumberOrFunction,
  defineTool,
  resolvePositiveOption,
  type Tool,
  type ToolEnv,
  type ToolFunction,
} from "./tool.ts";
import type { Drag, PointerSample } from "./track.ts";

export type { EraserToolOptions };

/** An eraser that is pressed. It gives patches */
export interface Erasing {
  /** Goes straight on to a point. What to show when that touched something more */
  to(x: number, y: number): readonly Patch[] | undefined;
  /** What to write */
  end(): readonly Patch[];
}

/** The drag of an eraser that the drawing has itself */
export function erasingDrag(
  first: PointerSample,
  { store, setDraft }: ToolEnv,
  erasing: Erasing,
): Drag {
  const erase = ({ x, y }: PointerSample): void => {
    const patches = erasing.to(x, y);
    if (patches) setDraft(patches);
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
}

export function eraserTool(options: EraserToolOptions = {}): Tool {
  checkOptionalBoolean("eraserTool", "part", options.part);
  checkOptionalNumberOrFunction("eraserTool", "radius", options.radius, true);
  return options.part ? partEraserTool(options) : defineTool(eraserFunction(options));
}

function eraserFunction(options: EraserToolOptions): ToolFunction {
  return (first, env) => {
    const { store, hit, setDraft } = env;
    const radius = resolvePositiveOption("eraserTool", "radius", options.radius, first.event, 8);
    const erasing = env.erase?.(radius, false);
    if (erasing) return erasingDrag(first, env, erasing);
    const erased = new Set<ShapeId>();
    let last: { x: number; y: number } | null = null;

    const erase = (p: { x: number; y: number }): void => {
      const from = last ?? p;
      const dist = Math.hypot(p.x - from.x, p.y - from.y);
      // Check along the way, every half radius, so that a fast move skips nothing
      const stepSize = radius / 2;
      const steps =
        Number.isFinite(stepSize) && stepSize > 0 ? Math.max(1, Math.ceil(dist / stepSize)) : 1;
      const shapes = Object.values(store.getScene().shapes).filter((shape) =>
        touchableFor(env, shape),
      );
      const before = erased.size;
      for (let i = 1; i <= steps; i++) {
        const x = from.x + ((p.x - from.x) * i) / steps;
        const y = from.y + ((p.y - from.y) * i) / steps;
        for (const shape of shapes) {
          if (!erased.has(shape.id) && hit.test(shape, x, y, radius)) erased.add(shape.id);
        }
      }
      last = p;
      if (erased.size !== before) {
        setDraft([...gone()].map((id): Patch => ({ op: "delete", id })));
      }
    };

    const gone = (): ReadonlySet<ShapeId> => withOtherForms(store.getScene().shapes, erased);

    erase(first);
    return {
      move(samples) {
        for (const s of samples) erase(s);
      },
      end(sample) {
        erase(sample);
        const scene = store.getScene();
        const patches = [...gone()]
          .filter((id) => touchableFor(env, scene.shapes[id]))
          .map((id): Patch => ({ op: "delete", id }));
        if (patches.length > 0) {
          const step = store.beginStep();
          store.apply(patches);
          step.commit();
        }
        setDraft([]);
      },
      cancel() {
        setDraft([]);
      },
    };
  };
}

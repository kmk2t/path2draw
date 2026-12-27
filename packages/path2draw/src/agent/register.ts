import type {
  Drawing,
  DrawingToolInfo,
  DrawingTools,
  DrawingToolsSurface,
  RegisterDrawingToolsOptions,
} from "../publicInterface.ts";
import { type DrawingTool, runTool, TOOLS } from "./tools.ts";

interface ModelContext {
  registerTool(tool: object, options: { signal: AbortSignal }): unknown;
  waitForToolsUntil?(promise: Promise<unknown>): void;
}

const hasRegisterTool = (value: unknown): value is ModelContext =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Partial<ModelContext>).registerTool === "function";

function findModelContext(): [DrawingToolsSurface, ModelContext] | undefined {
  const candidates: [DrawingToolsSurface, () => unknown][] = [
    [
      "toolManager",
      () => (typeof window === "undefined" ? undefined : Reflect.get(window, "toolManager")),
    ],
    [
      "document.modelContext",
      () => (typeof document === "undefined" ? undefined : Reflect.get(document, "modelContext")),
    ],
    [
      "navigator.modelContext",
      () => (typeof navigator === "undefined" ? undefined : Reflect.get(navigator, "modelContext")),
    ],
  ];
  for (const [surface, read] of candidates) {
    const context = read();
    if (hasRegisterTool(context)) return [surface, context];
  }
  return undefined;
}

const infoOf = ({ name, description, inputSchema, outputSchema, annotations }: DrawingTool) =>
  structuredClone<DrawingToolInfo>({
    name,
    description,
    inputSchema,
    ...(outputSchema && { outputSchema }),
    annotations,
  });

function toolManagerForm(tool: DrawingTool, signal: AbortSignal): object {
  const { name, description, inputSchema, outputSchema, annotations } = infoOf(tool);
  return {
    name,
    naturalLanguageProperties: {
      description,
      inputSchema,
      outputSchema: outputSchema ?? {},
      annotations: {
        effectHint: annotations.readOnlyHint ? "none" : "modifies",
        outputTrustHint: annotations.untrustedContentHint ? "untrusted" : "unknown",
      },
    },
    signal,
  };
}

async function register(
  [surface, context]: [DrawingToolsSurface, ModelContext],
  drawing: Drawing,
  signal: AbortSignal,
  abort: () => void,
): Promise<DrawingToolsSurface | null> {
  const each = TOOLS.map(async (tool) =>
    context.registerTool(
      {
        ...(surface === "toolManager" ? toolManagerForm(tool, signal) : infoOf(tool)),
        execute: async (input: unknown) => runTool(tool, drawing, input),
      },
      { signal },
    ),
  );
  try {
    const all = Promise.all(each);
    context.waitForToolsUntil?.(all);
    await all;
  } catch {
    abort();
    return null;
  }
  return signal.aborted ? null : surface;
}

export function registerDrawingTools(
  drawing: Drawing,
  options: RegisterDrawingToolsOptions = {},
): DrawingTools {
  if (
    typeof drawing !== "object" ||
    drawing === null ||
    typeof drawing.update !== "function" ||
    !Array.isArray(drawing.shapes)
  ) {
    throw new TypeError("registerDrawingTools: pass a drawing of draw(), or app.drawing");
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  let disposed = false;
  const found = options.webMcp === false ? undefined : findModelContext();
  const registered = found
    ? register(found, drawing, controller.signal, abort)
    : Promise.resolve(null);
  return {
    registered,
    list: () => TOOLS.map(infoOf),
    async call(name, input) {
      if (disposed) {
        return { error: "The tools of this drawing were disposed of; register them again" };
      }
      const tool = TOOLS.find((each) => each.name === name);
      if (!tool) {
        return {
          error: `There is no tool named ${JSON.stringify(name)}; the tools are ${TOOLS.map((each) => each.name).join(", ")}`,
        };
      }
      return runTool(tool, drawing, input);
    },
    dispose() {
      disposed = true;
      abort();
    },
  };
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
// colocation-ignore: the tools are registered for a real drawing of draw
import { type Drawing, draw } from "../index.ts";
import { registerDrawingTools } from "./register.ts";

interface Registered {
  readonly tool: {
    readonly name: string;
    readonly annotations: unknown;
    execute(input: unknown): unknown;
  };
  readonly signal: AbortSignal;
}

function fakeSurface(fail?: { readonly at: number; readonly how: "throw" | "reject" }) {
  const registered: Registered[] = [];
  const waited: Promise<unknown>[] = [];
  return {
    registered,
    waited,
    registerTool: vi.fn((tool: Registered["tool"], { signal }: { signal: AbortSignal }) => {
      if (fail && registered.length === fail.at) {
        if (fail.how === "throw") throw new Error("refused");
        return Promise.reject(new Error("refused"));
      }
      registered.push({ tool, signal });
      return Promise.resolve();
    }),
    waitForToolsUntil: (promise: Promise<unknown>) => {
      waited.push(promise);
    },
  };
}

const NAMES = [
  "path2draw_read_drawing",
  "path2draw_edit_shapes",
  "path2draw_undo",
  "path2draw_redo",
  "path2draw_export",
];

let drawing: Drawing;
beforeEach(() => {
  drawing = draw(fakeCanvas(), { width: 400, height: 300 });
  vi.stubGlobal("document", {});
  vi.stubGlobal("navigator", {});
});
afterEach(() => {
  drawing.destroy();
  vi.unstubAllGlobals();
});

describe("registerDrawingTools: where the tools go", () => {
  it("registers every tool with window.toolManager alone when the page has all three", async () => {
    const toolManager = fakeSurface();
    const modelContext = fakeSurface();
    const navigatorContext = fakeSurface();
    vi.stubGlobal("window", { toolManager });
    vi.stubGlobal("document", { modelContext });
    vi.stubGlobal("navigator", { modelContext: navigatorContext });

    const tools = registerDrawingTools(drawing);

    expect(await tools.registered).toBe("toolManager");
    expect(toolManager.registered.map(({ tool }) => tool.name)).toEqual(NAMES);
    expect(modelContext.registerTool).not.toHaveBeenCalled();
    expect(navigatorContext.registerTool).not.toHaveBeenCalled();
    expect(toolManager.waited).toHaveLength(1);
    tools.dispose();
  });

  it("takes document.modelContext before navigator.modelContext", async () => {
    const modelContext = fakeSurface();
    const navigatorContext = fakeSurface();
    vi.stubGlobal("window", { toolManager: {} });
    vi.stubGlobal("document", { modelContext });
    vi.stubGlobal("navigator", { modelContext: navigatorContext });

    const tools = registerDrawingTools(drawing);

    expect(await tools.registered).toBe("document.modelContext");
    expect(modelContext.registered.map(({ tool }) => tool.name)).toEqual(NAMES);
    expect(navigatorContext.registerTool).not.toHaveBeenCalled();
    tools.dispose();
  });

  it("takes navigator.modelContext when it is the only one", async () => {
    const navigatorContext = fakeSurface();
    vi.stubGlobal("navigator", { modelContext: navigatorContext });

    const tools = registerDrawingTools(drawing);

    expect(await tools.registered).toBe("navigator.modelContext");
    expect(navigatorContext.registered).toHaveLength(NAMES.length);
    tools.dispose();
  });

  it("registers nothing on a page without WebMCP, and list and call still work", async () => {
    const tools = registerDrawingTools(drawing);

    expect(await tools.registered).toBeNull();
    expect(tools.list().map((tool) => tool.name)).toEqual(NAMES);
    expect(await tools.call("path2draw_read_drawing")).toMatchObject({ width: 400, height: 300 });
  });

  it("writes nothing on window", () => {
    const window = {};
    vi.stubGlobal("window", window);
    registerDrawingTools(drawing).dispose();
    expect(window).toEqual({});
  });

  it("registers each tool with what list gives, read-only hints included, and runs it as call does", async () => {
    const modelContext = fakeSurface();
    vi.stubGlobal("document", { modelContext });
    drawing.update([{ id: "a", d: "M0 0L10 10", style: { strokeStyle: "#000" } }]);

    const tools = registerDrawingTools(drawing);
    await tools.registered;

    const [read] = modelContext.registered;
    const { execute, ...info } = read?.tool ?? { execute: () => undefined };
    expect(info).toEqual(tools.list()[0]);
    expect(read?.tool.annotations).toEqual({ readOnlyHint: true, untrustedContentHint: true });
    expect(await execute({})).toEqual(await tools.call("path2draw_read_drawing", {}));
    tools.dispose();
  });

  it("gives window.toolManager each tool in its form: the description, schemas and hints in naturalLanguageProperties, and the signal in the tool too", async () => {
    const toolManager = fakeSurface();
    vi.stubGlobal("window", { toolManager });

    const tools = registerDrawingTools(drawing);
    await tools.registered;

    const listed = tools.list();
    expect(toolManager.registered).toHaveLength(listed.length);
    toolManager.registered.forEach(({ tool, signal }, index) => {
      const info = listed[index];
      const { execute, ...rest } = tool as unknown as Record<string, unknown>;
      expect(execute).toBeTypeOf("function");
      expect(rest).toEqual({
        name: info?.name,
        naturalLanguageProperties: {
          description: info?.description,
          inputSchema: info?.inputSchema,
          outputSchema: info?.outputSchema,
          annotations: {
            effectHint: info?.annotations.readOnlyHint ? "none" : "modifies",
            outputTrustHint: "untrusted",
          },
        },
        signal,
      });
      expect(info?.outputSchema).toBeTypeOf("object");
    });
    expect(toolManager.registered.some(({ signal }) => signal.aborted)).toBe(false);
    tools.dispose();
    expect(toolManager.registered.every(({ signal }) => signal.aborted)).toBe(true);
  });

  it("marks what every tool returns as untrusted", () => {
    const tools = registerDrawingTools(drawing);
    expect(tools.list().map((tool) => tool.annotations.untrustedContentHint)).toEqual(
      NAMES.map(() => true),
    );
    tools.dispose();
  });

  it("registers nothing with WebMCP when webMcp is false, and list and call still work", async () => {
    const toolManager = fakeSurface();
    const modelContext = fakeSurface();
    vi.stubGlobal("window", { toolManager });
    vi.stubGlobal("document", { modelContext });

    const tools = registerDrawingTools(drawing, { webMcp: false });

    expect(await tools.registered).toBeNull();
    expect(toolManager.registerTool).not.toHaveBeenCalled();
    expect(modelContext.registerTool).not.toHaveBeenCalled();
    expect(tools.list().map((tool) => tool.name)).toEqual(NAMES);
    expect(await tools.call("path2draw_read_drawing")).toMatchObject({ width: 400, height: 300 });
    tools.dispose();
  });
});

describe("registerDrawingTools: when the browser refuses a tool", () => {
  for (const how of ["throw", "reject"] as const) {
    it(`takes back the tools it registered, and gives null (registerTool that does ${how})`, async () => {
      const modelContext = fakeSurface({ at: 1, how });
      vi.stubGlobal("document", { modelContext });

      const tools = registerDrawingTools(drawing);

      expect(await tools.registered).toBeNull();
      expect(modelContext.registered).toHaveLength(1);
      expect(modelContext.registered.every(({ signal }) => signal.aborted)).toBe(true);
    });

    it(`still answers list and call after the refusal (registerTool that does ${how})`, async () => {
      vi.stubGlobal("document", { modelContext: fakeSurface({ at: 1, how }) });

      const tools = registerDrawingTools(drawing);
      await tools.registered;

      expect(tools.list()).toHaveLength(5);
      expect(await tools.call("path2draw_read_drawing", {})).toMatchObject({ shapes: [] });
      tools.dispose();
      expect(await tools.call("path2draw_read_drawing", {})).toHaveProperty("error");
    });
  }
});

describe("DrawingTools.dispose", () => {
  it("aborts the signal of every tool, and call gives an error after it", async () => {
    const modelContext = fakeSurface();
    vi.stubGlobal("document", { modelContext });
    const tools = registerDrawingTools(drawing);
    expect(await tools.registered).toBe("document.modelContext");
    expect(modelContext.registered.some(({ signal }) => signal.aborted)).toBe(false);

    tools.dispose();
    tools.dispose();

    expect(modelContext.registered.every(({ signal }) => signal.aborted)).toBe(true);
    expect(await tools.call("path2draw_read_drawing")).toEqual({ error: expect.any(String) });
  });

  it("before the tools are registered, makes registered null", async () => {
    vi.stubGlobal("document", { modelContext: fakeSurface() });
    const tools = registerDrawingTools(drawing);
    tools.dispose();
    expect(await tools.registered).toBeNull();
  });
});

describe("DrawingTools.call", () => {
  it("gives an error, with the names of the tools, for the name of no tool", async () => {
    const tools = registerDrawingTools(drawing);
    expect(await tools.call("path2draw_paint")).toEqual({
      error: expect.stringContaining("path2draw_read_drawing"),
    });
  });

  it("gives a copy: changing one result changes neither the next one nor the drawing", async () => {
    drawing.update([{ id: "a", d: "M0 0L10 10", style: { strokeStyle: "#000" } }]);
    const tools = registerDrawingTools(drawing);
    const first = (await tools.call("path2draw_read_drawing")) as {
      shapes: { id: string; style: { strokeStyle?: string } }[];
    };
    const shape = first.shapes[0];
    if (shape) {
      shape.id = "changed";
      shape.style.strokeStyle = "red";
    }
    first.shapes.push(first.shapes[0] as never);

    expect(await tools.call("path2draw_read_drawing")).toMatchObject({
      shapes: [{ id: "a", style: { strokeStyle: "#000" } }],
    });
    expect(drawing.shapes[0]?.style.strokeStyle).toBe("#000");
  });

  it("gives copies in list too", () => {
    const tools = registerDrawingTools(drawing);
    const [first] = tools.list();
    (first?.annotations as { readOnlyHint: boolean }).readOnlyHint = false;
    expect(tools.list()[0]?.annotations.readOnlyHint).toBe(true);
  });
});

describe("registerDrawingTools: what it takes", () => {
  it("throws a TypeError for a value that is not a drawing", () => {
    expect(() => registerDrawingTools({} as Drawing)).toThrow(TypeError);
    expect(() => registerDrawingTools(null as unknown as Drawing)).toThrow(TypeError);
  });
});

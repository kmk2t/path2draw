import { describe, expect, it } from "vitest";
import type { AppTool, DrawingApp, DrawingAppOptions, Labels, ToolName } from "./ui.ts";

type Tool = ReturnType<Extract<AppTool, { make: unknown }>["make"]>;

describe("UI public type contracts", () => {
  it("enforces strict AppTool, exports ToolName, accepts readonly arrays, and exposes theme/tool", () => {
    const typeChecks = (app: DrawingApp, eraserTool: Tool, penTool: Tool) => {
      const toolName: ToolName = "line";
      const override: AppTool = { id: "eraser", make: () => eraserTool };
      const custom: AppTool = {
        id: "marker",
        paints: true,
        selects: false,
        icon: () => document.createElementNS("http://www.w3.org/2000/svg", "svg"),
        label: "Marker",
        make: () => penTool,
      };

      // @ts-expect-error custom tool missing required fields must fail to compile
      const invalidCustom: AppTool = { id: "marker", label: "Marker" };

      const readonlyTools = [toolName, override, custom] as const;
      const readonlyColors = ["#000", { value: "#f00", label: "Red" }] as const;
      const readonlyWidths = [2, { value: 5, label: "Medium" }] as const;
      const readonlyFormats = ["copy", "share", "svg", "png"] as const;
      const labels: Partial<Labels> = { paintTarget: "Stroke or fill" };
      const appOpts: DrawingAppOptions = {
        tools: readonlyTools,
        colors: readonlyColors,
        lineWidths: readonlyWidths,
        export: readonlyFormats,
        tool: "pen",
        fill: "#1c7ed6",
        labels,
      };
      const noFillOpts: DrawingAppOptions = { fill: null };

      app.theme = "dark";
      app.tool = "eraser";
      app.tool = "marker";

      return { invalidCustom, appOpts, noFillOpts };
    };

    expect(typeof typeChecks).toBe("function");
  });
});

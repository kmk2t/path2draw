import { expectTypeOf } from "vitest";
import {
  type DrawingToolInfo,
  type DrawingTools,
  type DrawingToolsSurface,
  registerDrawingTools,
} from "./agent.ts";
import type { Drawing } from "./index.ts";
import type { DrawingApp } from "./ui.ts";

declare const drawing: Drawing;
declare const app: DrawingApp;

const tools = registerDrawingTools(drawing);
expectTypeOf(tools).toEqualTypeOf<DrawingTools>();
expectTypeOf(registerDrawingTools(app.drawing)).toEqualTypeOf<DrawingTools>();

expectTypeOf(tools.registered).toEqualTypeOf<Promise<DrawingToolsSurface | null>>();
expectTypeOf<DrawingToolsSurface>().toEqualTypeOf<
  "toolManager" | "document.modelContext" | "navigator.modelContext"
>();
expectTypeOf(tools.list()).toEqualTypeOf<DrawingToolInfo[]>();
expectTypeOf(tools.call("path2draw_read_drawing")).toEqualTypeOf<Promise<unknown>>();
expectTypeOf(tools.call("path2draw_export", { format: "svg" })).toEqualTypeOf<Promise<unknown>>();
expectTypeOf(tools.dispose).toEqualTypeOf<() => void>();

declare const info: DrawingToolInfo;
expectTypeOf(info.annotations.readOnlyHint).toEqualTypeOf<boolean>();
expectTypeOf(info.outputSchema).toEqualTypeOf<Readonly<Record<string, unknown>> | undefined>();

// @ts-expect-error
registerDrawingTools();
expectTypeOf(info.annotations.untrustedContentHint).toEqualTypeOf<boolean>();
expectTypeOf(registerDrawingTools(drawing, {})).toEqualTypeOf<DrawingTools>();
expectTypeOf(registerDrawingTools(drawing, { webMcp: false })).toEqualTypeOf<DrawingTools>();
// @ts-expect-error
registerDrawingTools(drawing, { webMcp: "no" });

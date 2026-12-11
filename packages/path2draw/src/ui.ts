/**
 * The whole drawing app in one call, its CSS included, with `mountDrawingApp` or
 * `openDrawingAppDialog`. `mountDrawingApp` puts the app in a container, and
 * `openDrawingAppDialog` opens it in a dialog. Their options turn the parts on and off and take the
 * changes and the files. The drawing itself is the one of `path2draw`.
 *
 * @packageDocumentation
 */

import type * as Public from "./publicInterface.ts";
import { mountDrawingApp } from "./ui/app.ts";
import { openDrawingAppDialog } from "./ui/dialog.ts";

export type {
  AppTool,
  DrawingApp,
  DrawingAppDialogOptions,
  DrawingAppDialogResult,
  DrawingAppOptions,
  ExportedFile,
  Labels,
  ToolName,
} from "./publicInterface.ts";

export { mountDrawingApp, openDrawingAppDialog };

mountDrawingApp satisfies typeof Public.mountDrawingApp;
openDrawingAppDialog satisfies typeof Public.openDrawingAppDialog;

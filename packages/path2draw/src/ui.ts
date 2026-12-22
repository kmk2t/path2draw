/**
 * The whole drawing app in one call, its CSS included, with `mountDrawingApp` or
 * `openDrawingAppDialog`. `mountDrawingApp` puts the app in a container, and
 * `openDrawingAppDialog` opens it in a dialog. Their options turn the parts on and off and take the
 * changes and the files. The drawing itself is the one of `path2draw`.
 *
 * @remarks
 * It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
 * page that imports only `path2draw` carries none of it. The app has nine tools, colors and
 * widths, Undo and Redo, the list of shapes with the details of the selected one, SVG and PNG, the
 * keys, and its CSS. Because it picks its tools by name, every tool is always in it.
 *
 * Browsers. The app runs in Chrome 114, Edge 114, Firefox 125 and Safari 17.0, where container
 * queries, `color-mix()` and the Popover API all exist together; the drawing API of `path2draw`
 * itself supports older browsers. In older browsers that lack these features, container queries
 * fall back to the narrow layout, `color-mix()` falls back to solid surface and border colors,
 * and the tool, color and export menus fall back to a fixed-positioned panel instead of calling
 * the Popover API. CSS anchor positioning is used where supported, with viewport-clamped
 * positioning elsewhere.
 *
 * The app puts its CSS into the document (or the shadow root) of the container once, as a
 * constructed style sheet, or as a `<style>` element in a browser without them (Safari before
 * 16.4). A Content Security Policy of `style-src 'self'` does not stop the constructed style sheet;
 * only the `<style>` element of an older Safari needs `style-src 'unsafe-inline'`. All built-in
 * icons are created with `document.createElementNS` rather than `innerHTML`, so the default app
 * works under Strict Trusted Types (`require-trusted-types-for 'script'`). When adding a custom
 * tool under Trusted Types, pass `icon: () => SVGElement` instead of an SVG string. Importing the
 * entry at module top level does not touch browser globals, so SSR frameworks can import it as
 * long as the functions are only called on the client.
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

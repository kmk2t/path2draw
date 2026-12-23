/**
 * Turning a picture into shapes, with `traceImage`: a drawing on paper, a logo, an icon or a photo
 * becomes filled outlines or lines in one group.
 *
 * @remarks
 * `traceImage(image)` returns shapes to pass to `drawing.update` of `path2draw` (or of the
 * `app.drawing` of `path2draw/ui`). It traces black and white, or up to 16 colors with `colors`.
 * `method` says what the picture becomes: filled areas, lines with a width, or a photo in a few
 * colors.
 *
 * It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
 * page that does not import it carries none of it.
 *
 * @packageDocumentation
 */

import type * as Public from "./publicInterface.ts";
import { traceImage } from "./trace/trace.ts";

export type { TraceImageOptions } from "./publicInterface.ts";

export { traceImage };

traceImage satisfies typeof Public.traceImage;

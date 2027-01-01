/**
 * Shapes that move: `animate` plays the motions of a drawing on its canvas, and `toAnimatedSVG`
 * exports it as an SVG that moves.
 *
 * @remarks
 * The `motion` of a shape says how it moves (`drawing.update([{ id, motion }])` of `path2draw`):
 * it moves, turns, grows, fades, blinks or is drawn as if by a pen, once or again and again. It is part of the shape, so it
 * is saved, undone and sent with it. A `filter` changes the picture of a shape while it plays, as a
 * glitch or a mosaic. `animate(drawing).play()` plays it, and nothing plays before.
 *
 * It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
 * page that does not import it carries none of it.
 *
 * @packageDocumentation
 */

import { toAnimatedSVG } from "./animate/animated-svg.ts";
import { animate } from "./animate/player.ts";
import type * as Public from "./publicInterface.ts";

export type { DrawingPlayer, ToAnimatedSVGOptions, ToSVGOptions } from "./publicInterface.ts";

export { animate, toAnimatedSVG };

animate satisfies typeof Public.animate;
toAnimatedSVG satisfies typeof Public.toAnimatedSVG;

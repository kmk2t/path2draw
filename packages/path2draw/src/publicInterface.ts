/**
 * One problem found during validation.
 */
export interface ValidationIssue {
  /** Where the problem is: a dot-separated path (such as `"shapes.a1.style.lineWidth"`), `"d"` for path data, or `""` for the root value. */
  readonly path: string;
  /** Human-readable description of what is wrong. */
  readonly message: string;
  /** Machine-readable kind of problem, when known (such as `"invalid_path"`, `"invalid_type"`, `"out_of_range"`, `"invalid_value"`, `"invalid_format"`, or `"unknown_property"`). */
  readonly code?: string;
  /** 0-based character offset in the string that failed to parse (set for SVG path data syntax errors). */
  readonly offset?: number;
}

/**
 * Thrown by {@link Drawing.update}, {@link Drawing.preview} and {@link draw}
 * when path data, a style or saved drawing data fails validation. Its `issues` list every problem found.
 *
 * @remarks
 * Nothing is written when it is thrown, and for `data` nothing is done to the canvas, so you can
 * catch the error and attach a blank drawing instead. For `data`, the `path` of each issue says
 * where the problem is: `"schema"`, `"shapes.<id>.style.lineWidth"`, or `""` for a value that is
 * not an object at all. {@link isValidationError} recognizes it even across multiple copies of the
 * package.
 */
export declare class ValidationError extends Error {
  /** Every validation problem found, with its location and reason. */
  readonly issues: readonly ValidationIssue[];
  /**
   * Creates a `ValidationError` from one or more validation issues.
   *
   * @param issues - The problems found during validation.
   * @param message - Optional custom error message; defaults to a summary of `issues`.
   */
  constructor(issues: readonly ValidationIssue[], message?: string);
}
/**
 * `true` if `error` is a {@link ValidationError} thrown by `drawing.update`, `drawing.preview`
 * or `draw` for invalid path data, an invalid style, or `data` that is not a
 * saved drawing. It narrows the type so that `error.issues` (including `path`, `message`, `code`
 * and `offset`) can be read without a cast, even across multiple copies of the package.
 *
 * @param error The value to check, usually what a `catch` block got.
 * @returns `true` if `error` is a {@link ValidationError}, `false` otherwise
 */
export declare function isValidationError(error: unknown): error is ValidationError;
/**
 * A tool for {@link Drawing.tool}: it decides what a press and drag on the canvas do. Make one with
 * {@link penTool}, {@link lineTool}, {@link polylineTool}, {@link shapeTool}, {@link textTool},
 * {@link eraserTool}, {@link moveTool} or {@link editTool}.
 *
 * @remarks
 * Assign one to {@link Drawing.tool}; setting it cancels a drag in progress, and `null` means the
 * canvas only displays. One drag of any tool is one undo step. Every option has a default, so each
 * tool works with no options, and you pass only the ones you want to change
 * (`penTool({ lineWidth: 6 })`). The value a tool function returns is opaque: its inside is not
 * part of the interface, and you only assign it. You do not need to import any type.
 *
 * What the tools do:
 * - {@link penTool}: a freehand line with round ends.
 * - {@link lineTool}: a straight line from the press to the release.
 * - {@link polylineTool}: a line of straight pieces; each release adds a point to the line.
 * - {@link shapeTool}: a rectangle with the press and the release as opposite corners; with
 *   `shape: "roundRect"` a rectangle with round corners, and with `shape: "ellipse"` an ellipse that
 *   fits the same box.
 * - {@link textTool}: a text field where the canvas is pressed; what is typed becomes a text.
 * - {@link eraserTool}: removes every shape it touches; with `part: true` it erases the part of a
 *   line it touches and leaves the rest.
 * - {@link moveTool}: selects the pressed shape and moves it; its corner handles resize it, and the
 *   round handle above it rotates it.
 * - {@link editTool}: selects the pressed shape and shows its points as handles to drag; a double
 *   click on a text edits its words.
 *
 * The color, the fill and the width of the next shape are {@link Drawing.color},
 * {@link Drawing.fill} and {@link Drawing.lineWidth}. Set them from your color picker; there is no
 * need to make the tool again. A tool made with its own `strokeStyle`, `fillStyle` or `lineWidth`
 * uses that instead. The sizes in tool options are in drawing units, except where an option says
 * CSS pixels.
 *
 * A tool of your own is ordinary pointer code. Set `drawing.tool = null` so that no built-in tool
 * reacts, listen to the canvas, convert each event with {@link Drawing.pointOf}, show a draft with
 * {@link Drawing.preview} on `pointermove` (it is not in `shapes`, is not an undo step and calls no
 * `onChange`), and finish on `pointerup` with `preview(null)` and {@link Drawing.update} of an item
 * with a new `id`, which adds the shape as one undo step. Call `canvas.setPointerCapture` on
 * `pointerdown` so that the drag goes on outside the canvas. To put your own tool in the drawing
 * app, see {@link AppTool}.
 */
export interface Tool {
  /** Only marks the type, so that nothing but the result of a tool function fits. It does not exist at run time */
  readonly "~tool": unique symbol;
}
/** What `zoomGestures` takes. Every option has a default, so `zoomGestures()` works. */
export interface ZoomGesturesOptions {
  /** The largest zoom the gestures go to. Default: `drawing.view.maxZoom` (8 unless `draw` was given another `maxZoom`) */
  max?: number;
  /**
   * Under `moveTool` or `editTool`, two fingers that both go down inside the frame of the
   * selection resize the selected shapes instead of zooming: they grow and shrink around the
   * point between the fingers, as one undo step written when a finger lifts. `false` makes two
   * fingers always zoom. Default `true`
   */
  pinchResizesSelection?: boolean;
}
/**
 * Gestures that zoom and scroll the view, for the `zoom` option of `draw`. Make them with
 * `zoomGestures`. Their inside is not part of the interface.
 */
export interface ZoomGestures {
  /** Only marks the type, so that nothing but the result of `zoomGestures` fits. It does not exist at run time */
  readonly "~zoomGestures": unique symbol;
}
/**
 * Zooming and scrolling by hand, for the `zoom` option of {@link draw}:
 * `draw(canvas, { zoom: zoomGestures() })`.
 *
 * @remarks
 * What the gestures do:
 *
 * - Ctrl or ⌘ + wheel, and a pinch on a trackpad, zoom in and out around the pointer.
 * - While the view shows part of the drawing (zoomed in, or the drawing extends beyond the canvas
 *   with `fit: "width"` or `fit: { width }`), the wheel scrolls the view (Shift + wheel sideways).
 *   It stops at the edges of the drawing, also when `panMargin` lets the other gestures go
 *   further. Otherwise the wheel scrolls the page as usual. On an infinite canvas (a drawing
 *   without `width` and `height`), the wheel always scrolls the view, and no gesture has an edge.
 * - Dragging with the middle button, or with Space held down, scrolls the view. Space is taken
 *   only while the pointer is over the canvas or the canvas has focus.
 * - Two fingers pinch to zoom and move to scroll. A line the first finger started is cancelled,
 *   so nothing of it stays. A pen draws as usual.
 * - Under `moveTool` or `editTool`, two fingers inside the frame of the selection resize the
 *   selected shapes instead (see `pinchResizesSelection`).
 *
 * Without them `drawing.changeCanvas` still works, and the page has none of this code.
 *
 * @param options The options of the gestures (see {@link ZoomGesturesOptions}), such as `max` and
 * `pinchResizesSelection`. All of them are optional.
 * @returns The value to pass as the `zoom` option of {@link draw}
 * @throws `TypeError` if `max` is not a number or `pinchResizesSelection` is not a boolean
 * @throws `RangeError` if `max` is not a finite number of at least 1
 */
export declare function zoomGestures(options?: ZoomGesturesOptions): ZoomGestures;
/** What {@link Drawing.toSVG} takes. */
export interface ToSVGOptions {
  /** Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding */
  readonly precision?: number;
  /**
   * The background the colors are for. Left out, every color is as it was drawn (the `theme` of the
   * drawing app is `"auto"` when left out).
   *
   * @remarks
   * A drawing was made for the light theme, or for the dark one when its background is dark. In
   * the theme it was made for, the colors are as drawn. In the other one, black, white and the grays change places, the
   * background with them, and another color changes only when it could hardly be seen on the new
   * background. Pictures and shadows keep their colors. A color is read when it is a hex color,
   * `rgb()` or a common name such as `"black"`; any other stays as it is.
   *
   * `"auto"` has both: the SVG follows `prefers-color-scheme`, also as an `<img>`. The
   * colors for the other theme are CSS in a `<style>`, so a program that reads no CSS shows the
   * drawing as it was drawn.
   */
  readonly theme?: "light" | "dark" | "auto" | undefined;
  /** `false` leaves the `background` of the drawing out, so that what is behind the SVG shows. The default is `true` */
  readonly background?: boolean | undefined;
}
/** What {@link Drawing.toBlob} takes. The names follow `canvas.toBlob`. */
export interface ToBlobOptions {
  /** Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG */
  readonly type?: string;
  /** 0 to 1. Affects only lossy formats such as JPEG and WebP */
  readonly quality?: number;
  /** Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1. An image of over 16,777,216 pixels, or over 16,384 pixels on a side, is made smaller by lowering the scale until it fits */
  readonly scale?: number;
  /**
   * Called after the background and before the shapes, with a context in drawing units, as
   * {@link DrawOptions.beforeDraw} is on the screen. Pass the same function to put the picture
   * under the lines in the image too. The context is an `OffscreenCanvasRenderingContext2D` where
   * the browser has `OffscreenCanvas`
   *
   * @param ctx The context to draw on, in drawing coordinates.
   */
  beforeDraw?(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void;
}
/**
 * How a shape is painted. The names and values follow `CanvasRenderingContext2D` (`lineDash` is
 * what `setLineDash` takes, `fillRule` what `fill` takes).
 *
 * @remarks
 * A shape with neither `fillStyle` nor `strokeStyle` draws nothing and cannot be hit.
 *
 * A shape has one shadow, of all that is drawn of it (the fill, the line, the words or the
 * picture). The shadow and the blur are in drawing units, whatever the `transform` of the shape: a
 * shape that is turned or made larger keeps its shadow in the same direction and at the same
 * distance. A shadow with no `shadowBlur` and no offset is right behind the shape, and is not
 * drawn. A blurred shape throws a blurred shadow. Neither changes where the shape is hit: it is
 * hit as it is without them. They are on the canvas, in {@link Drawing.toBlob} and in
 * {@link Drawing.toSVG} alike.
 *
 * {@link Drawing.update} and {@link Drawing.preview} take an object literal
 * without this type. Name the type when you keep a style in a variable, because TypeScript widens
 * `lineCap: "round"` to `string`, and those methods reject it: `const style: PathStyle = { lineCap:
 * "round" }`, or `{ lineCap: "round" } satisfies PathStyle`.
 */
export interface PathStyle {
  /** The fill color (a CSS color). Without it the shape is not filled */
  fillStyle?: string;
  /** Which parts count as inside when filling. Default `"nonzero"` */
  fillRule?: "nonzero" | "evenodd";
  /** The line color (a CSS color). Without it the outline is not drawn */
  strokeStyle?: string;
  /** The line width, in drawing units. Default 1 */
  lineWidth?: number;
  /** The shape of the line ends. Default `"butt"` */
  lineCap?: "butt" | "round" | "square";
  /** The shape of the corners. Default `"miter"` */
  lineJoin?: "bevel" | "round" | "miter";
  /** How far a `"miter"` corner may extend before it is cut off. Default 10 */
  miterLimit?: number;
  /** Lengths of dashes and gaps in turn, in drawing units, as for `setLineDash`. Default `[]`, a solid line */
  lineDash?: readonly number[];
  /** Where the dash pattern starts along the line. Default 0 */
  lineDashOffset?: number;
  /** Opacity, from 0 to 1. Default 1 */
  globalAlpha?: number;
  /** The color of the shadow (a CSS color, with its opacity). Without it the shape has no shadow */
  shadowColor?: string;
  /** How soft the edge of the shadow is, in drawing units, 0 or more. Default 0, a sharp edge */
  shadowBlur?: number;
  /** How far to the right the shadow is, in drawing units; negative for the left. Default 0 */
  shadowOffsetX?: number;
  /** How far down the shadow is, in drawing units; negative for up. Default 0 */
  shadowOffsetY?: number;
  /**
   * How soft the shape itself is, in drawing units, 0 or more, as the length of `blur()` in CSS.
   * Default 0, a sharp shape
   */
  blur?: number;
}
/**
 * A saved drawing: what {@link Drawing.toJSON} returns, and what the `data` option of {@link draw}
 * takes.
 *
 * @remarks
 * `JSON.stringify(drawing)` gives the drawing as text (it calls `toJSON()`), and `data` starts a
 * drawing from it again. Keep it wherever text goes: `localStorage`, a file, a database. To save
 * after every change, save in {@link Drawing.onChange} when a shape changed and no tool is pressed
 * (`!drawing.active && Object.keys(change.shapes).length > 0`): a stroke that is still being drawn
 * comes when it ends, and a change of the selection or the view alone has no shapes.
 *
 * It is plain JSON (`JSON.stringify` and `JSON.parse` keep all of it) with a `schema` number, the
 * number of the format. It holds the size (or that the drawing is an infinite canvas), the
 * background and every shape, each with its style, its place and its flags. It does not hold the
 * undo history, a line a tool is still drawing or the preview. A loaded drawing starts with nothing
 * to undo, and uses its own size and background, not the `width`, `height` and `background`
 * options: data saved with a size opens as a sheet of that size, and data of an infinite canvas
 * opens as an infinite canvas.
 *
 * What is in it is described by a JSON Schema, `drawingSchema` of
 * `path2draw/schema/drawing/v2`, which checks a drawing without a canvas. Only `schema` is part of
 * this type: to change a drawing, use {@link Drawing.update}. `JSON.parse(text) as DrawingData` is
 * a safe cast, because `draw` checks the value.
 *
 * Data saved by one version of path2draw is read by every later version: when the format changes,
 * `schema` goes up, and the older numbers are still read. An older version is not promised to read
 * data from a newer one. `toJSON()` writes `schema: 2`, also for a drawing loaded from
 * `schema: 1` (what 0.0.10 and earlier save). 0.0.10 and earlier do not read `schema: 2`. A pen
 * line kept as points (`"stroke"`) by an earlier version is read as the path the pen writes now:
 * its points become path data, and its pressures are dropped.
 *
 * Data you do not trust can be passed in. `draw` checks all of it before it touches the canvas, and
 * throws a {@link ValidationError} if something is wrong. Loading runs no code and puts no string
 * of the data into the page. It does not limit the size, so limit the length of the text yourself
 * where that matters. `data` is an option of `draw`, so to load another drawing into the same
 * canvas, call {@link Drawing.destroy} and attach again.
 */
export interface DrawingData {
  /** The number of the format the data is in: `2` from `toJSON()`, and `1` or `2` read */
  readonly schema: number;
}
/**
 * One shape, as plain JSON: how you read a shape, and (with the same property names) how you
 * write one.
 *
 * @remarks
 * You read it in {@link Drawing.shapes} (every shape), {@link Drawing.getByIds} (the shapes you
 * name), {@link ShapeSelection.shapes} (the selected ones) and {@link DrawingChange.shapes} (the
 * ones that changed), and write it with {@link Drawing.update}. It holds what the saved data holds
 * for a shape, so it can be saved or sent as it is. Every shape is SVG path data (a pen line too,
 * once the pen is lifted), so no property says what kind of shape it is; a text shape also has
 * `text` and an image shape `image`, and the path data of each is its box. The object is frozen, and
 * stays the same object until the shape changes, so `===` tells what changed.
 */
export interface ShapeData {
  /**
   * The id of the shape: what {@link Drawing.update}, {@link Drawing.remove},
   * {@link Drawing.getByIds} and {@link Drawing.select} take. You choose it when you add a shape
   * with {@link Drawing.update} (`crypto.randomUUID()` fits); a tool's shape gets one the drawing
   * makes. It stays the same while the shape is in the drawing, whatever changes, also through
   * `undo()` and `redo()`. 1 to 64 letters, digits, `_` or `-`
   */
  readonly id: string;
  /**
   * The place of the shape in the stack: shapes are drawn from the smallest `z` to the largest
   * (as strings; the same `z` in the order of the ids). It is a key that sorts between the keys
   * of the shapes around it, not a count, so moving a shape changes its own `z` alone. Move a
   * shape with a `z` of `{ above: id }` or `{ below: id }` in {@link Drawing.update}
   */
  readonly z: string;
  /**
   * The SVG path data, before `transform` (a move or a resize is not in its numbers).
   * `new Path2D(d)` draws or hit-tests it on a context of your own, after `transform`
   */
  readonly d: string;
  /** How the shape is painted */
  readonly style: PathStyle;
  /**
   * Where the shape is drawn, as the `a, b, c, d, e, f` of a `DOMMatrix`; left out while it is
   * drawn where its path data is. `ctx.transform(...transform)` applies it, and
   * `new DOMMatrix(transform?.slice())` makes a `DOMMatrix` of it
   */
  readonly transform?: readonly [number, number, number, number, number, number];
  /** `true` while the shape is hidden: not drawn, exported, hit or selected. Never `false` */
  readonly hidden?: true;
  /** `true` while the shape is locked: drawn and exported, but not hit or selected. Never `false` */
  readonly locked?: true;
  /**
   * The words of a text shape; left out for every other shape. A text shape is drawn as its words,
   * in `style.fillStyle`, and `d` is its box (`M0 0H<width>V<height>H0Z`), which is what is hit,
   * selected and moved. See {@link ShapeText}
   */
  readonly text?: ShapeText;
  /**
   * The picture of an image shape; left out for every other shape. An image shape is drawn as the
   * picture stretched to its box, and `d` is that box (`M0 0H<width>V<height>H0Z`), which is
   * what is hit, selected and moved. See {@link ShapeImage}
   */
  readonly image?: ShapeImage;
  /**
   * The ids of the groups the shape is in, the outermost first; left out for a shape in no group.
   * Never empty. Two shapes are in the same group when their lists start the same way down to it.
   * {@link Drawing.group} makes a group, and its id stands for its shapes in the methods that take
   * ids of shapes. A group with one shape left counts as that shape
   */
  readonly groups?: readonly string[];
  /**
   * How the shape moves when the drawing is played with `animate` of `path2draw/animate`, and in
   * the SVG of `toAnimatedSVG`; left out for a shape that does not move. Everywhere else the
   * shape is drawn at rest, as if it had none. See {@link ShapeMotion}
   */
  readonly motion?: ShapeMotion;
  /**
   * How the groups of the shape move, by the id of the group: only groups that are in
   * {@link ShapeData.groups}; left out when none of them moves. Never empty. Every shape of the
   * group has the same motion of it, and the group moves as one ({@link ShapeMotion}). Write it
   * with the id of the group: `drawing.update([{ id: group, motion }])`
   */
  readonly groupMotions?: Readonly<Record<string, ShapeMotion>>;
  /**
   * What is done to the drawn shape while `animate` of `path2draw/animate` plays it and in the SVG of
   * `toAnimatedSVG`, the first one first; left out, and never empty, for a shape with no filter.
   * Everywhere else the shape is drawn as it is. See {@link ShapeFilter}
   */
  readonly filter?: readonly ShapeFilter[];
  /**
   * What is done to the groups of the shape, by the id of the group, as {@link ShapeData.groupMotions}:
   * the shapes of the group are one picture. Write it with the id of the group:
   * `drawing.update([{ id: group, filter }])`
   */
  readonly groupFilters?: Readonly<Record<string, readonly ShapeFilter[]>>;
}
/**
 * One thing that is done to a shape ({@link ShapeData.filter}) or a group
 * ({@link ShapeData.groupFilters}) after it is drawn, with its shadow and its blur, while the
 * drawing plays. At rest, in `toSVG` and in `toBlob` the shape is as it is.
 *
 * @remarks
 * Every `type` takes the same fields, and the times mean what they do in a {@link ShapeMotion}.
 * A filter goes with any motion: the motion says where and in which form the shape is drawn, and the
 * filter works on that picture. Of several filters, each works on the picture that the one before
 * leaves; each `type` can be there once. The bands of a glitch and the squares of a mosaic stay level
 * when the shape turns.
 *
 * A filter shows 12 pictures in a second, and the same ones each time it plays. A glitch breaks the
 * picture up in short bursts, never more than three in a second. A person who asked for less motion
 * sees the SVG of `toAnimatedSVG` with no filter.
 *
 * @example
 * ```ts
 * import { draw } from "path2draw";
 * import { animate } from "path2draw/animate";
 *
 * const drawing = draw(canvas, { width: 800, height: 600 });
 * drawing.update([{ id: "logo", d: "M100 100H300V200H100Z", style: { fillStyle: "#e33" } }]);
 *
 * // Comes out of coarse squares
 * drawing.update([
 *   { id: "logo", filter: [{ type: "mosaic", amount: 32, to: "in", duration: 1.5 }] },
 * ]);
 * animate(drawing).play();
 *
 * // Breaks up again and again
 * drawing.update([
 *   { id: "logo", filter: [{ type: "glitch", amount: 12, duration: 2, repeat: "loop" }] },
 * ]);
 * drawing.update([{ id: "logo", filter: null }]); // takes it away
 * ```
 */
export type ShapeFilter = {
  /**
   * What it does: `"glitch"` lets the shape slip sideways in bands, with its shadows in two colors, and
   * `"mosaic"` puts it in squares of one color
   */
  readonly type: "glitch" | "mosaic";
  /**
   * How strong it is, in drawing units, 0 or more: about how far a glitch slips, and how wide the
   * squares of a mosaic are. With 0 the shape is as it is. Default 16
   */
  readonly amount?: number;
  /**
   * `"in"` goes from the whole `amount` to the shape as it is, `"out"` from the shape to the whole
   * `amount`, `"in-out"` to the shape and back. Left out, the `amount` is the same for all the
   * `duration`, and the shape is as it is before and after it
   */
  readonly to?: "in" | "out" | "in-out";
  /** With `to: "in-out"`, how long the shape is as it is between the two, in seconds, 0 or more. Default 1 */
  readonly stay?: number;
  /** How long it takes once, in seconds; a finite number greater than 0. With `to: "in-out"`, each of the two ways */
  readonly duration: number;
  /** How long it waits before it starts, in seconds, 0 or more. Default 0 */
  readonly delay?: number;
  /** `"once"` (the default), `"loop"` again and again, or `"alternate"` there and back again and again */
  readonly repeat?: "once" | "loop" | "alternate";
  /** How the pace changes with which the `amount` goes `to`. Default `"ease-in-out"` */
  readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
};
/**
 * How a shape ({@link ShapeData.motion}) or a group ({@link ShapeData.groupMotions}) moves: one kind
 * of motion, how much, and when.
 *
 * @remarks
 * `path2draw` checks the motion and keeps it with the shape: it is saved, undone, and sent through
 * `path2draw/room`. The code that plays it is in `path2draw/animate` (`animate` and
 * `toAnimatedSVG`), so a page that does not import it carries none of it. A shape has one motion at
 * most, and so has a group. A wrong value is a `ValidationError`.
 *
 * The motion starts slowly and ends slowly (`ease-in-out` of CSS), and `"draw"` keeps an even pace;
 * `easing` changes that.
 * The kinds are:
 *
 * - `"move"`: from where the shape is, by `x` and `y` in drawing units.
 * - `"rotate"`: `turns` times around the middle of the box of the shape, clockwise, or the other
 *   way when it is negative. Half a turn is `0.5`.
 * - `"scale"`: from its size to `scale` times its size (0 or more), around the middle of its box.
 * - `"fade"`: `to: "in"` from invisible to how it is, `to: "out"` the other way. A shape that
 *   fades in is invisible during its `delay`. `to: "in-out"` makes it appear, stay for `stay` seconds
 *   and disappear.
 * - `"blink"`: away and back once in each `duration`.
 * - `"draw"`: drawn as if by a pen. A line grows from its start to its end, one line of the path
 *   after the other, and then its fill comes into sight from left to right. A text comes into sight
 *   from left to right, line by line, and so does an image. The shape is invisible during its
 *   `delay`. With `to: "out"` all of this goes backwards: the shape is whole during its `delay`,
 *   and what was drawn last is taken away first. `to: "in-out"` draws it, leaves it for `stay`
 *   seconds, and takes it away.
 * - `"morph"`: one form turns into another. For a group of two shapes, the lower one turns into the
 *   upper one: its form and place, its colors, line width and opacity. A fill that only one of them has
 *   comes into sight or fades away, and a line that only one of them has grows from no width or shrinks
 *   to none; the rest of the style is that of the lower one. Both stay shapes of the drawing, which can be changed as any other. While nothing
 *   plays, only the lower one is drawn (also by `toSVG` and `toBlob`) and can be pressed, and while one
 *   of the two alone is selected, the canvas shows that one, and the other one faintly. Without the
 *   motion both are drawn again. The motions of the two themselves do not play. A group that has not exactly two shapes, or has a text, an image or a
 *   hidden shape in it, is drawn as without the motion. For a shape alone: from its form to the form `d`. With `to: "in"` the other way: the shape
 *   has the form `d` during its `delay`, and ends as it is, so that it is the end that a PNG,
 *   `toSVG` and a person who asked for less motion see. `to: "in-out"` comes from `d`, stays as it is
 *   for `stay` seconds, and goes back to `d`. The lines of the two that are closest in
 *   place and size go together; a line or a hole that the other form does not have shrinks to a
 *   point, or grows from one. With a `d` only the form changes, not the colors or the line width. Not for a
 *   text or an image: a `ValidationError` there.
 *
 * The shadow of a shape moves with it and does not turn.
 *
 * A group ({@link Drawing.group}) moves as one: it turns and grows around the middle of the box of
 * all its shapes that are drawn (a hidden shape does not count), and it fades as one picture, so
 * what lies under a shape of the group does not show through it. Where another shape lies between
 * the shapes of a group, each side of it fades on its own. With `"draw"` its shapes are drawn one
 * after the other, from the bottom to the top, all in one `duration`: a letter whose strokes are
 * a group is written stroke by stroke. With `order: "together"` they are all drawn at the same time. A `"draw"` or a `"morph"` of a shape in it, or a `"draw"` of a group in it, does nothing then.
 * The shapes and the groups in the group
 * keep their own motions, and move with the group on top of them. A shape that comes into the group
 * later moves with it too.
 *
 * ```ts
 * drawing.update([
 *   { id: "sun", motion: { type: "rotate", turns: 1, duration: 4, repeat: "loop" } },
 *   { id: "title", motion: { type: "fade", to: "in", duration: 1, delay: 0.5 } },
 *   { id: "car", motion: { type: "move", x: 300, y: 0, duration: 2, repeat: "alternate" } },
 *   { id: "box", motion: { type: "morph", d: "M50 0L100 100H0Z", duration: 1 } },
 * ]);
 * drawing.update([{ id: "sun", motion: null }]); // takes it away
 *
 * const pair = drawing.group(["star", "heart"]);
 * if (pair) drawing.update([{ id: pair, motion: { type: "morph", duration: 1 } }]); // the star turns into the heart
 *
 * const group = drawing.group(["body", "wheel"]);
 * if (group) drawing.update([{ id: group, motion: { type: "move", x: 300, y: 0, duration: 2 } }]);
 * ```
 */
export type ShapeMotion = {
  /**
   * How long the motion takes once, in seconds; a finite number greater than 0. With `to: "in-out"`,
   * how long the shape takes to appear, and again to disappear
   */
  readonly duration: number;
  /** How long the shape waits before the motion starts, in seconds, 0 or more. Default 0 */
  readonly delay?: number;
  /**
   * `"once"` (the default) plays it once and stays at its end while the drawing plays, `"loop"`
   * starts it again and again, and `"alternate"` goes there and back again and again, each way in
   * one `duration`
   */
  readonly repeat?: "once" | "loop" | "alternate";
  /**
   * How its pace changes, as the keywords of CSS with the same names do: `"linear"` keeps it even,
   * `"ease-in"` starts slowly, `"ease-out"` ends slowly, and `"ease-in-out"` does both. The default is
   * `"linear"` for `"draw"`, and `"ease-in-out"` for the others. A `"blink"` eases each half of its
   * way, and `to: "in-out"` each of its two ways
   */
  readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
} & (
  | {
      /** Moves the shape */
      readonly type: "move";
      /** How far to the right, in drawing units; negative to the left */
      readonly x: number;
      /** How far down, in drawing units; negative up */
      readonly y: number;
    }
  | {
      /** Turns the shape */
      readonly type: "rotate";
      /** How many turns, clockwise; negative the other way */
      readonly turns: number;
    }
  | {
      /** Makes the shape larger or smaller */
      readonly type: "scale";
      /** How many times its size it gets, 0 or more */
      readonly scale: number;
    }
  | {
      /** Makes the shape appear or disappear */
      readonly type: "fade";
      /** `"in"` to appear, `"out"` to disappear, `"in-out"` to appear and disappear again */
      readonly to: "in" | "out" | "in-out";
      /** With `to: "in-out"`, how long the shape stays between the two, in seconds, 0 or more. Default 1 */
      readonly stay?: number;
    }
  | {
      /** Makes the shape disappear and come back */
      readonly type: "blink";
    }
  | {
      /** Draws the shape as if by a pen: its lines from start to end, a text from left to right */
      readonly type: "draw";
      /**
       * `"in"` (the default) to draw the shape, `"out"` to take it away, as if drawn backwards,
       * `"in-out"` to draw it and take it away again
       */
      readonly to?: "in" | "out" | "in-out";
      /** With `to: "in-out"`, how long the shape stays between the two, in seconds, 0 or more. Default 1 */
      readonly stay?: number;
      /**
       * For a group: `"sequence"` (the default) draws its shapes one after the other, from the
       * bottom to the top, all in one `duration`, and `"together"` draws all of them at the same
       * time. It changes nothing for a shape
       */
      readonly order?: "sequence" | "together";
    }
  | {
      /** Turns the lower shape of a group of two into the upper one, or a shape into the form `d`. Not for a text or an image */
      readonly type: "morph";
      /**
       * The form it turns into, or comes from with `to: "in"`, as SVG path data in the units of the shape: before its `transform`,
       * as its own {@link ShapeData.d}. A shape needs it, and a group has none: a `ValidationError` otherwise
       */
      readonly d?: string;
      /**
       * `"out"` (the default) from the form of the shape to the other one, `"in"` from the other one to
       * the form of the shape, `"in-out"` from the other one to the form of the shape and back. The
       * form of a group is that of its lower shape
       */
      readonly to?: "in" | "out" | "in-out";
      /** With `to: "in-out"`, how long the shape stays as it is between the two, in seconds, 0 or more. Default 1 */
      readonly stay?: number;
    }
);
/**
 * The picture of an image shape ({@link ShapeData.image}), kept in the shape as a `data:` URL, so
 * that the saved drawing, `toSVG` and `toBlob` need no file or request of their own.
 *
 * @remarks
 * `src` is a base64 `data:` URL of a PNG, JPEG, WebP or GIF (`data:image/png;base64,…`); an SVG
 * image, a URL that is fetched, and any other value are refused with a `ValidationError`, so that
 * a drawing never loads anything over the network. `width` and `height` are the size, in the
 * units of the shape (before `transform`), of the box the picture is stretched to: whoever writes
 * the image also writes its box as `d` (`M0 0H<width>V<height>H0Z`). An image has no fill and no
 * outline: `fillStyle` and `strokeStyle` are not drawn, and `globalAlpha` is its opacity. A shape
 * is a text or an image, not both. {@link Drawing.toSVG} writes it as an `<image>`,
 * {@link Drawing.toBlob} waits until it is decoded and draws it as the canvas does (a picture
 * that cannot be decoded is left out, and the export goes on). The erasers remove an image
 * whole. A large picture makes the saved drawing large: it is in `toJSON()` once as text, about a
 * third larger than the file.
 *
 * `grayscale`, `sepia`, `brightness` and `contrast` adjust its colors, in this order, as the
 * filter functions of CSS with the same names do. `src` stays as it is, so leaving them out
 * brings the colors back.
 */
export interface ShapeImage {
  /** A base64 `data:` URL of a PNG, JPEG, WebP or GIF picture */
  readonly src: string;
  /** The width of the box the picture is stretched to, in the units of the shape; a finite number greater than 0 */
  readonly width: number;
  /** The height of the box the picture is stretched to, in the units of the shape; a finite number greater than 0 */
  readonly height: number;
  /** How gray the picture is, from 0 (its own colors, the default) to 1 (only grays) */
  readonly grayscale?: number;
  /** How brown the picture is, as an old photo, from 0 (its own colors, the default) to 1 */
  readonly sepia?: number;
  /** How bright the picture is, 0 or more: 0 is black, 1 (the default) is unchanged, 2 is twice as bright */
  readonly brightness?: number;
  /** How much contrast the picture has, 0 or more: 0 is an even gray, 1 (the default) is unchanged */
  readonly contrast?: number;
}
/**
 * The words of a text shape ({@link ShapeData.text}): several lines, in one size and one family
 * of fonts, in the color of `style.fillStyle`.
 *
 * @remarks
 * The lines are drawn from the origin of the shape (the top-left of its box, before `transform`),
 * left-aligned, with no wrapping: each line is `1.2 × size` high, and its baseline is
 * `0.95 × size` below its top. {@link Drawing.toSVG} writes the text as a `<text>` with a
 * `<tspan>` for each line, and {@link Drawing.toBlob} draws it as the canvas does. The fonts are
 * those of the device (the generic family), so the letters can look a little different on
 * another device and in an SVG opened elsewhere. A text has no outline: `strokeStyle` is not
 * drawn, and without `fillStyle` the text is not drawn.
 *
 * `d` is not made from the text: whoever writes the text also writes its box (with
 * `measureText` of a canvas context, for one). The erasers remove a text whole.
 */
export interface ShapeText {
  /** The words. A line break (`\n`, also `\r\n` or `\r`) starts a new line */
  readonly value: string;
  /** The size of the font in the units of the shape (before `transform`); a finite number greater than 0 */
  readonly size: number;
  /** The family of the font: one of the generic families, with the fonts of the device */
  readonly family: "sans-serif" | "serif" | "monospace";
}
/**
 * Shapes by id, to carry changes between copies of a drawing: a {@link ShapeData} for a shape as
 * it is now, `null` for one that is gone; a shape not named did not change. Plain JSON.
 * {@link DrawingChange.shapes} is one.
 */
export type ShapeChanges = Readonly<Record<string, ShapeData | null>>;
/**
 * The properties of a {@link ShapeData} that {@link Drawing.update} writes: the same names with
 * the same meaning, each optional; only the ones named change. Each also takes a form easier to
 * write than the one a {@link ShapeData} has.
 */
export interface ShapeProps {
  /**
   * New path data, before `transform` (the shape keeps its transform unless the item gives one
   * too). Or a function that draws on the `CanvasPath` it is given (`moveTo`, `arc`,
   * `bezierCurveTo`, …), called once: the shape gets the path data of what it drew. Not a `Path2D`
   */
  readonly d?: string | ((path: CanvasPath) => void);
  /** Laid over the current style: the properties named are replaced, the others stay, and one set to `undefined` is removed */
  readonly style?: PathStyle;
  /**
   * Where the shape is drawn: the 6 numbers of {@link ShapeData}, or an object with `a` to `f`
   * such as a `DOMMatrix`. Any finite numbers (move, resize, rotate, skew, flip; the line is
   * transformed too). The identity is kept as no `transform`
   */
  readonly transform?: readonly [number, number, number, number, number, number] | DOMMatrix2DInit;
  /**
   * The place in the stack. `{ above: id }` puts the shape just above the shape with that id,
   * `{ below: id }` just below it: to move it one step, to the top or bottom, or to where a row of
   * a list was dropped. A string is a `z` as {@link ShapeData} has it (a shape read elsewhere).
   * Left out: a shape stays where it is, and a new shape goes on top
   */
  readonly z?:
    | string
    | {
        /** The id of the shape to put this one just above */
        readonly above: string;
      }
    | {
        /** The id of the shape to put this one just below */
        readonly below: string;
      };
  /** Hide (`true`) or show (`false`) the shape */
  readonly hidden?: boolean;
  /** Lock (`true`) or unlock (`false`) the shape */
  readonly locked?: boolean;
  /**
   * The words of a text shape, all three properties: they replace the text the shape has. Give its
   * box as `d` with it, when the words or the size change ({@link ShapeText})
   */
  readonly text?: ShapeText;
  /**
   * The picture of an image shape, with all its properties: they replace the image the shape has,
   * so `{ ...shape.image, grayscale: 1 }` changes one of them.
   * Give its box as `d` with it, when its size changes ({@link ShapeImage})
   */
  readonly image?: ShapeImage;
  /**
   * The groups the shape is in, the outermost first, in place of those it has; `[]` takes it out
   * of all. At most 32 ids, none twice, each 1 to 64 letters, digits, `_` or `-`.
   * {@link Drawing.group} and {@link Drawing.ungroup} write it for you. {@link Drawing.preview}
   * does not use it
   */
  readonly groups?: readonly string[];
  /**
   * How the shape moves when it is played ({@link ShapeMotion}), with all its properties: it
   * replaces the motion the shape has. `null` takes the motion away. {@link Drawing.preview} does
   * not use it
   */
  readonly motion?: ShapeMotion | null;
  /**
   * The motions of the groups the shape is in, by the id of the group, in place of those it has: for
   * a shape read elsewhere. To give a group a motion, or to take it away, write `motion` with the id
   * of the group. A shape that leaves a group with `groups` loses the motion of that group, also
   * one given here. {@link Drawing.preview} does not use it
   */
  readonly groupMotions?: Readonly<Record<string, ShapeMotion>>;
  /**
   * What is done to the drawn shape while it is played ({@link ShapeFilter}), in place of all its
   * filters. `null` or `[]` takes them away. With the id of a group, it is done to the group as one
   * picture. {@link Drawing.preview} does not use it
   */
  readonly filter?: readonly ShapeFilter[] | null;
  /**
   * The filters of the groups the shape is in, by the id of the group, in place of those it has: as
   * {@link ShapeProps.groupMotions}, for a shape read elsewhere
   */
  readonly groupFilters?: Readonly<Record<string, readonly ShapeFilter[]>>;
}
/**
 * An item of {@link Drawing.update}: the shape with this `id`, merged into the shape that has it,
 * or added if none has it (then `d` is needed). A {@link ShapeData} fits as it is. To add a copy
 * of a shape you read, give it a new `id` (and leave out its `z`, to put the copy on top), or
 * pass it as a {@link ShapeDraft} with no `id` to let the drawing make one (leave out its `z`
 * there too).
 */
export interface ShapeUpdate extends ShapeProps {
  /**
   * The id of the shape to write: the shape that has it changes, or a new shape gets it. For a new
   * shape, choose one that no other shape has (`crypto.randomUUID()` fits). Or the id of a group
   * ({@link Drawing.group}): then the item takes `transformBy`, `style`, `hidden` and `locked`, and
   * writes them to every shape of the group, and `motion`, which is the motion of the group
   */
  readonly id: string;
  /**
   * Moves, resizes or turns the shape, or every shape of the group, from where it is now: laid over
   * the `transform` it has, as `ctx.transform()` does, while `transform` replaces it, as
   * `ctx.setTransform()` does. Not both in one item. It is not kept: the shape gets the `transform`
   * that comes out
   */
  readonly transformBy?:
    | readonly [number, number, number, number, number, number]
    | DOMMatrix2DInit;
}
/**
 * A shape with no `id`: what {@link Drawing.preview} draws (a shape that is not in the drawing),
 * and an item of {@link Drawing.update} that adds a new shape with an id the drawing makes.
 */
export interface ShapeDraft extends ShapeProps {
  /** The path data to draw, or a function that draws it (see {@link ShapeProps.d}) */
  readonly d: string | ((path: CanvasPath) => void);
}
/**
 * What is selected, for the parts of a UI that show or act on the selection: which shapes, the
 * shapes themselves, and the box around them. {@link Drawing.selection} has it.
 *
 * @remarks
 * It is the same object until the selection or a selected shape changes, and
 * {@link Drawing.onChange} then gets `selection: true`. It is not part of {@link ShapeData}: it is
 * not saved, sent or undone.
 *
 * Its `shapes` are the same objects as in {@link Drawing.shapes}, except while a tool is pressed.
 * Then they are the selected shapes as the canvas draws them: a shape that {@link moveTool} or
 * {@link editTool} is moving, resizing or reshaping follows the pointer here (in its `transform` or
 * its `d`, and in `bounds`), so an outline drawn in {@link DrawOptions.afterDraw} follows it too.
 * Following the pointer does not change {@link Drawing.shapes} or {@link Drawing.getByIds}: they
 * get the change once, when the press ends, and a press that is cancelled puts the shapes back.
 * {@link Drawing.onChange} tells the change as it is shown, once a frame (see there), and again
 * as saved when the press ends.
 */
export interface ShapeSelection {
  /** The ids of the selected shapes, bottom to top; empty while nothing is selected */
  readonly ids: readonly string[];
  /**
   * The selected shapes, in the order of `ids`: to show their values, and to write a value made
   * from each one's own (move each from where it is). While a tool is pressed, as they are drawn
   * (see {@link ShapeSelection})
   */
  readonly shapes: readonly ShapeData[];
  /**
   * The box around the selected shapes as the canvas shows them (with their transforms; the
   * curves, not the line widths), in drawing units: to resize the selection around its center, and
   * to show the position and the size of the selected shape. `null` while nothing is selected.
   * Worked out when it is read
   */
  readonly bounds: DOMRectReadOnly | null;
}
/**
 * What changed, for the listener of {@link Drawing.onChange}: the shapes, the selection and the
 * view, as they were changed on this drawing (by the person at it, or by your code).
 */
export interface DrawingChange {
  /**
   * The shapes that changed, by id: a shape that was added or changed, whole, or `null` for one
   * that is gone. Empty when no shape changed. Save them, or send them to the other copies of the
   * drawing, when {@link Drawing.active} is `false`: while a tool is pressed they are the shapes
   * as the canvas shows them, which the press has not saved yet
   */
  readonly shapes: ShapeChanges;
  /** `true` if the selection changed (which shapes are selected, or a selected shape): read {@link Drawing.selection} again */
  readonly selection: boolean;
  /** `true` if the zoom, the fit or the scrolled place of the view changed: read {@link Drawing.view} again */
  readonly view: boolean;
}
/**
 * How the canvas shows the drawing now: the fit, the zoom and the largest zoom.
 * {@link Drawing.view} has it, and {@link Drawing.changeCanvas} changes it.
 *
 * @remarks
 * It is only the view: it is not in `toJSON`, `toSVG` or `toBlob`, and is not an undo step. It is
 * the same object until the view changes, and {@link Drawing.onChange} then gets `view: true`.
 */
export interface CanvasView {
  /**
   * How the drawing fits the canvas at zoom 1 (see {@link CanvasChange.fit}), in the form it was
   * set in. On an infinite canvas without a `fit`, it is `{ width }` with the CSS width of the
   * canvas now (one drawing unit per CSS pixel), and it follows the canvas when it is resized
   */
  readonly fit:
    | "contain"
    | "width"
    | {
        /** How many drawing units the width of the canvas shows at zoom 1 */
        readonly width: number;
      };
  /**
   * How much the canvas is zoomed in: 1 uses the scale of `fit`, and it goes up to `maxZoom`. On
   * an infinite canvas it goes down to 0.1 (10%); on a sheet, down to 1
   */
  readonly zoom: number;
  /** The largest zoom: the `maxZoom` option of {@link draw}, 8 by default */
  readonly maxZoom: number;
}
/**
 * A change of how the canvas shows the drawing, for {@link Drawing.changeCanvas}. Each property is
 * optional, and only the ones given change. They are done in this order: `reset`, `fit`, `zoom`,
 * `scrollBy`.
 */
export interface CanvasChange {
  /**
   * `true` puts the view back where it starts: zoom 1, scrolled to the left and top (a drawing
   * smaller than the view is in the middle with {@link DrawOptions.panMargin}). With `panMargin`,
   * the view then follows the canvas again until it is zoomed or scrolled. On an infinite canvas,
   * the start is `(0, 0)` at the top left of the canvas for a new drawing, and the top left of what
   * is drawn (as {@link Drawing.toSVG} exports it) for one loaded from `data`
   */
  readonly reset?: boolean;
  /**
   * How the drawing fits the canvas at zoom 1. It keeps the zoom and the shapes, and clamps the
   * scrolled place.
   *
   * @remarks
   * - `"contain"` (the default): the whole drawing fills the canvas. Give the canvas the aspect
   *   ratio of the drawing, or it looks stretched (`draw` warns once).
   * - `{ width }`: the canvas shows this many drawing units across, with the same scale in both
   *   directions, and any aspect ratio is fine. Scroll any part that extends beyond the canvas with
   *   `scrollBy` (or the wheel and two fingers of `zoomGestures`). A smaller drawing sits at the
   *   left or top on that axis (in the middle with {@link DrawOptions.panMargin}), with nothing
   *   drawn outside it.
   * - `"width"`: shorthand for `{ width: drawing.width }`. Use it for a long drawing, such as a
   *   screenshot of a whole page, on a canvas of the size of the screen: the drawing scrolls up and
   *   down, and one shorter than the canvas sits at the top. For example
   *   `draw(canvas, { width: 1280, height: 5000, fit: "width", zoom: zoomGestures() })`, then
   *   `drawing.changeCanvas({ scrollBy: { x: 0, y: 400 } })` shows 400 CSS pixels further down.
   *
   * {@link Drawing.view} keeps the form it was set in, and another object with the same width
   * leaves the view as it is.
   *
   * An infinite canvas (a drawing without `width` and `height`) has no paper to fit: only
   * `{ width }` can be given, and its zoom 1 shows one drawing unit per CSS pixel until a `fit` is
   * given. `"contain"` and `"width"` are a `RangeError` there.
   */
  readonly fit?:
    | "contain"
    | "width"
    | {
        /** How many drawing units the width of the canvas shows at zoom 1 */
        readonly width: number;
      };
  /**
   * The new zoom: 1 uses the scale of `fit`, up to {@link CanvasView.maxZoom}, and down to 1 on a
   * sheet or 0.1 on an infinite canvas. A finite number out of that range goes to the nearest end. Lines keep their width in drawing units, so they look
   * thicker zoomed in
   */
  readonly zoom?: number;
  /**
   * The drawing point that stays at the same place on the canvas while zooming, in drawing units
   * (a `DOMPoint` from {@link Drawing.pointOf} fits), as far as the view can go. Default: the middle
   * of the view. Read only with `zoom`
   */
  readonly at?: {
    /** The x of the point, in drawing units */
    readonly x: number;
    /** The y of the point, in drawing units */
    readonly y: number;
  };
  /**
   * Scrolls the view by CSS pixels, as `window.scrollBy` does. It stops at the edges of the
   * drawing, or past them by {@link DrawOptions.panMargin}. At zoom 1, it scrolls on any axis where
   * the drawing extends beyond the view set by `fit`. An infinite canvas has no edges: it scrolls
   * any distance in every direction
   */
  readonly scrollBy?: {
    /** How far to scroll sideways: positive shows more of the right side */
    readonly x: number;
    /** How far to scroll up or down: positive shows more of the bottom */
    readonly y: number;
  };
}
/** What `draw` takes besides the canvas. */
export interface DrawOptions {
  /**
   * The width of the drawing, in drawing units: with `height`, the drawing is a sheet of paper of
   * that size. Without both, it is an infinite canvas (see {@link draw}). The drawing starts blank,
   * unless `data` is given
   */
  width?: number;
  /** The height of the drawing, in drawing units, given with `width` */
  height?: number;
  /** A CSS color painted behind the shapes, also in `toSVG` and `toBlob`. Default: none (transparent) */
  background?: string;
  /**
   * A saved drawing to start from: what `toJSON()` returned, usually after `JSON.stringify` and
   * `JSON.parse`. The saved drawing has its own size and background, so `width`, `height` and
   * `background` are not used when `data` is given.
   *
   * @remarks
   * `undefined` is the same as leaving it out: the drawing starts blank. The undo history starts
   * empty. See {@link DrawingData}.
   *
   * The value is checked before anything is done to the canvas, and it is copied, so changing it
   * afterwards does not change the drawing. Because of the check, a cast is safe when your parser
   * returns `unknown`: `JSON.parse(text) as DrawingData`. Any other value, `null` included, makes
   * `draw` throw the error that `isValidationError` recognizes
   */
  data?: DrawingData | undefined;
  /** The number of undo steps kept (an integer of 0 or more). Default 200. One drag, one `update` and one `remove` are each one step */
  historyLimit?: number;
  /** The tool that handles the next press. `null` (the default) means the canvas only displays */
  tool?: Tool | null;
  /** The color of the next line, as for {@link Drawing.color}. Default `"#000"` */
  color?: string;
  /** The fill color of the next shape, as for {@link Drawing.fill}. Default `null` (no fill) */
  fill?: string | null;
  /** The width of the next line, as for {@link Drawing.lineWidth}. Default 2 */
  lineWidth?: number;
  /**
   * Gestures that zoom and scroll the view: pass `zoomGestures()` for Ctrl or ⌘ + wheel, a pinch
   * and two-finger scrolling. Default: none (`drawing.changeCanvas` still works)
   */
  zoom?: ZoomGestures | null;
  /**
   * The largest zoom {@link Drawing.changeCanvas} allows (a finite number of at least 1).
   * Default 8, or `zoomGestures({ max })` if that is larger and `maxZoom` is omitted
   */
  maxZoom?: number;
  /**
   * How the drawing fits the canvas at zoom 1, as for the `fit` of {@link CanvasChange}. Default
   * `"contain"` for a sheet, and one drawing unit per CSS pixel for an infinite canvas, where only
   * `{ width }` can be given
   */
  fit?:
    | "contain"
    | "width"
    | {
        /** How many drawing units the width of the canvas shows at zoom 1 */
        readonly width: number;
      };
  /** Upper limit for `devicePixelRatio` when sizing the canvas bitmap (a positive finite number). Default 3 */
  maxPixelRatio?: number;
  /**
   * How far the view may be scrolled past the edges of the drawing: a number from 0 to 1. Default:
   * none, so the view never leaves the drawing, and a drawing smaller than the view sits at the
   * left or top.
   *
   * @remarks
   * It is for a canvas that is larger than the drawing and shows it like a sheet of paper on a
   * desk, with `fit: { width }`. With a number, on each axis:
   *
   * - A drawing smaller than the view starts in the middle of the canvas instead of at the left or
   *   top (also with 0).
   * - {@link Drawing.changeCanvas} (`scrollBy`, and `zoom` with `at`), two fingers, and a drag with
   *   the middle button or with Space held down may move the view past each edge of the drawing
   *   by this fraction of the view or of the drawing, whichever is shorter. With 0.5, an edge of
   *   the drawing can come to the middle of the canvas and no further, so part of the drawing is
   *   always in view. With 0, a drawing smaller than the view stays in the middle.
   * - The wheel of {@link zoomGestures} still stops at the edges of the drawing.
   *
   * Until the view is zoomed or scrolled, it follows the canvas: when the canvas is resized or
   * the fit is changed, the drawing is put back where it starts (in the middle, when it is
   * smaller). `changeCanvas({ reset: true })` goes back to that state. Nothing is drawn outside the
   * drawing but the frame and the handles of the selection.
   *
   * It needs a sheet: on an infinite canvas (no `width` and `height`), which has no edges, it is a
   * `RangeError`.
   */
  panMargin?: number;
  /**
   * Called on each redraw after the background and before the shapes, with a context in drawing
   * coordinates (zoomed and scrolled with the shapes). Use it to put a picture under the lines.
   *
   * @remarks
   * To draw on a picture, paint it here: `ctx.drawImage(image, 0, 0, 800, 600)` covers an 800 × 600
   * drawing. It runs with the same zoom and scroll as the shapes, so the picture and the lines stay
   * together. Only the canvas shows it; it is not in `toJSON`, `toSVG` or `toBlob`. To have the
   * picture in the image too, pass the same function to {@link ToBlobOptions.beforeDraw}. The
   * drawing app does this for you with {@link DrawingAppOptions.backgroundImage}. Call
   * {@link Drawing.redraw} when what it reads changed.
   *
   * @param ctx The context to draw on, in drawing coordinates.
   */
  beforeDraw?(ctx: CanvasRenderingContext2D): void;
  /**
   * Called after each redraw with a context in drawing coordinates. Use it for overlays such as an
   * eraser cursor or a selection outline. Only the canvas shows it; it is not in `toJSON`, `toSVG`
   * or `toBlob`.
   *
   * @remarks
   * To outline the selected shapes in your own way (for example with `moveTool({ frame: false })`),
   * read {@link Drawing.selection} here. This function first runs inside `draw`, before `draw`
   * returns, so keep the drawing in a `let` and draw nothing while it is unset. Then, for each of
   * the selected `shapes`, apply its `transform` with `ctx.transform(...transform)` if there is
   * one, and call `ctx.stroke(new Path2D(d))`. It runs after every redraw, so the outline follows
   * a shape while it is dragged.
   *
   * @param ctx The context to draw on, in drawing coordinates.
   */
  afterDraw?(ctx: CanvasRenderingContext2D): void;
}
/**
 * What {@link draw} returns: the drawing on one canvas.
 *
 * @remarks
 * Its members, by what you do with them:
 *
 * - Change shapes (add, change, move in the stack): {@link Drawing.update}; remove them:
 *   {@link Drawing.remove}; copy them: {@link Drawing.duplicate}. One undo step per call; {@link Drawing.undo} and {@link Drawing.redo}.
 * - Select: {@link Drawing.select}, and read what is selected in {@link Drawing.selection}.
 * - Read the shapes you name: {@link Drawing.getByIds}.
 * - Read every shape, to show or download them: {@link Drawing.shapes}, {@link Drawing.toSVG},
 *   {@link Drawing.toBlob} and {@link Drawing.toJSON}.
 * - Change the canvas: how it shows the drawing (the fit, the zoom and the scrolled place) with
 *   {@link Drawing.changeCanvas}, read in {@link Drawing.view}. Apart from it, as they are about
 *   what the next press draws: the tool and the pen ({@link Drawing.tool}, {@link Drawing.color},
 *   {@link Drawing.fill}, {@link Drawing.lineWidth}). And what is shown besides the shapes
 *   ({@link Drawing.preview}, {@link Drawing.redraw}).
 * - Hear what changed on this drawing: {@link Drawing.onChange}.
 *
 * Each member works on its own: it needs no other member to be called first, and acts only on
 * what you pass it. {@link Drawing.update} changes the shapes it names, selected or not, and
 * {@link Drawing.select} changes only the selection.
 *
 * A shape is named by its id, a string that stays the same for as long as the shape is in the
 * drawing, whatever changes: keep it for as long as you like. A method that takes ids skips one
 * that is not in the drawing, and says so in what it returns. To hit-test the shapes, use
 * {@link shapeAt}.
 */
export interface Drawing {
  /** The current tool. Setting it cancels a drag that is in progress. `null` means the canvas only displays */
  tool: Tool | null;
  /**
   * The color of the next line (a CSS color) that `penTool`, `lineTool`, `polylineTool` and
   * `shapeTool` draw, unless the tool was made with its own `strokeStyle`. Default `"#000"`. The
   * line being drawn and the shapes already drawn keep their color, and setting it makes no undo
   * step and no call of {@link Drawing.onChange}. To recolor a shape, use {@link Drawing.update}.
   *
   * @throws `TypeError` when set to something that is not a string
   * @throws `RangeError` when the string is longer than 200 characters
   */
  color: string;
  /**
   * The fill color (a CSS color) of the next line or shape that `penTool`, `polylineTool` and
   * `shapeTool` (unless made with its own `fillStyle`) draw, or `null` for no fill. Default
   * `null`. A line that does not end where it starts is filled the way the canvas and SVG fill an
   * open path: as if its last point were joined to its first by a line that is not drawn. The line itself
   * stays open. `lineTool` draws one straight piece, which has no inside, and does not read it.
   * Shapes already drawn and shapes being drawn keep their fill, and setting it makes no undo
   * step and no call of {@link Drawing.onChange}. To recolor a shape, use {@link Drawing.update}.
   *
   * @throws `TypeError` when set to something that is neither a string nor `null`
   * @throws `RangeError` when set to a string longer than 200 characters
   */
  fill: string | null;
  /**
   * The width of the next line, in drawing units. It works like {@link Drawing.color}, with the
   * tool's own `lineWidth` instead of `strokeStyle`. Default 2.
   *
   * @throws `TypeError` when set to something that is not a number
   * @throws `RangeError` when set to something that is not a finite number greater than 0
   */
  lineWidth: number;
  /**
   * How the canvas shows the drawing now: the fit, the zoom and the largest zoom. Read it to show
   * the zoom (`` `${Math.round(drawing.view.zoom * 100)}%` ``) or to disable a button at the
   * largest zoom. Change it with {@link Drawing.changeCanvas}.
   */
  readonly view: CanvasView;
  /**
   * Changes how the canvas shows the drawing: the fit, the zoom and the scrolled place, in one
   * call.
   *
   * @remarks
   * It is only the view: the shapes, the selection, the tool, the preview and the undo history stay
   * as they are, and no undo step is made. It needs nothing else to be called first.
   * {@link Drawing.onChange} gets `view: true` once if the view changed. On a sheet, the view never
   * shows anything outside the drawing, unless {@link DrawOptions.panMargin} lets it; an infinite
   * canvas has no outside.
   *
   * ```ts
   * drawing.changeCanvas({ zoom: 2 }); // around the middle of the view
   * drawing.changeCanvas({ zoom: drawing.view.zoom * 1.25, at: drawing.pointOf(event) }); // around the pointer
   * drawing.changeCanvas({ scrollBy: { x: 0, y: 400 } }); // 400 CSS pixels further down
   * drawing.changeCanvas({ fit: "width" });
   * drawing.changeCanvas({ reset: true }); // zoom 1, back where it starts
   * ```
   *
   * The tool and the pen ({@link Drawing.tool}, {@link Drawing.color}, {@link Drawing.fill},
   * {@link Drawing.lineWidth}) are not part of it: they say what the next press draws, not how the
   * canvas shows the drawing, so each keeps a property of its own.
   *
   * @param change What to change: only the properties given change (see {@link CanvasChange}).
   * @throws `TypeError`, and changes nothing, if `change` is not an object, `reset` is not a
   * boolean, `fit` has another form, `at` or `scrollBy` is not an object, or a number of `zoom`,
   * `at` or `scrollBy` is not a number
   * @throws `RangeError`, and changes nothing, if such a number is not finite, a `fit` width is
   * not greater than zero, or `fit` is `"contain"` or `"width"` on an infinite canvas
   */
  changeCanvas(change: CanvasChange): void;
  /** `true` while a drag is in progress */
  readonly active: boolean;
  /**
   * The width of the drawing, in drawing units. `Infinity` for an infinite canvas:
   * `Number.isFinite(drawing.width)` tells a sheet from an infinite canvas
   */
  readonly width: number;
  /** The height of the drawing, in drawing units. `Infinity` for an infinite canvas */
  readonly height: number;
  /** `true` if there is something to undo. Read it in {@link Drawing.onChange} to disable an Undo button */
  readonly canUndo: boolean;
  /** `true` if there is something to redo. Read it in {@link Drawing.onChange} to disable a Redo button */
  readonly canRedo: boolean;
  /**
   * Undoes the last step. Does nothing if there is nothing to undo.
   *
   * @remarks
   * One drag of a tool, one {@link Drawing.update}, one {@link Drawing.remove} and one
   * {@link Drawing.duplicate} are each one undo step, however many shapes they change; 200 steps are kept unless
   * {@link DrawOptions.historyLimit} says otherwise. Undo brings back what was removed, with the
   * same ids. The canvas is redrawn at most once per animation frame, so call
   * {@link Drawing.redraw} right after if you read pixels at once.
   */
  undo(): void;
  /** Redoes the last undone step. Does nothing if there is nothing to redo */
  redo(): void;
  /**
   * The drawing as an SVG string.
   *
   * @remarks
   * The browser makes the SVG (`XMLSerializer`), so the same drawing can be written a little
   * differently in another browser: compare drawings with {@link Drawing.toJSON}. A hidden shape is not in it. The
   * shadow, the blur and the adjusted colors of a shape are a `<filter>` (SVG 1.1), whose id is
   * `p2d-` and the id of the shape. An SVG
   * cannot be loaded back into a drawing: to edit a drawing again later, save it with
   * {@link Drawing.toJSON}.
   *
   * A sheet is exported at its size. An infinite canvas is exported as what is drawn: the box
   * around the shapes that are not hidden, as they are drawn (line widths, shadows and blurs included), with 16
   * drawing units more on each side, rounded out to whole units. That box is the `viewBox` (its origin can be negative), and
   * the background fills it. With no shapes, it is 1 × 1 unit at `(0, 0)`. {@link Drawing.toBlob}
   * gives the same part.
   *
   * @param options `precision`: the number of decimal places for numbers (0 to 20, default 6);
   * path data is written as is, without rounding. `theme`: the colors for a light or a dark
   * background, or for both. `background: false`: without the background.
   * @returns The SVG text of the drawing
   * @throws `RangeError` if `precision` is not an integer from 0 to 20
   * @throws `TypeError` if `theme` or `background` is another value
   */
  toSVG(options?: ToSVGOptions): string;
  /**
   * The drawing as an image. PNG unless `options.type` says otherwise.
   *
   * @remarks
   * It follows `canvas.toBlob`, and uses `OffscreenCanvas` where the browser has it. An image
   * cannot be loaded back into a drawing: to edit a drawing again later, save it with
   * {@link Drawing.toJSON}. To have a picture under the lines in the image, pass the same function
   * as {@link DrawOptions.beforeDraw} to `beforeDraw` here.
   *
   * A very large image is made smaller to fit what browsers can draw: when the image (the width
   * and height of the drawing × `scale`) would have more than 16,777,216 pixels, or more than
   * 16,384 pixels on a side, `scale` is lowered until it fits. The image is then smaller than the
   * drawing × `scale`. The SVG of {@link Drawing.toSVG} has no such limit.
   *
   * @param options The names follow `canvas.toBlob`. `type`: the image format (a MIME type;
   * default `"image/png"`; a format the browser cannot produce falls back to PNG). `quality`: 0 to
   * 1, for lossy formats such as JPEG and WebP. `scale`: the pixel scale factor (default 1); the
   * image is the drawing's width and height × `scale` pixels (on an infinite canvas, those of what
   * is drawn, as for {@link Drawing.toSVG}). `beforeDraw`: called after the
   * background and before the shapes, as on the screen.
   * @returns A promise of the image, a `Blob`
   */
  toBlob(options?: ToBlobOptions): Promise<Blob>;
  /**
   * The drawing as plain data, for saving: the size, the background and the shapes.
   * A stroke that a tool is still drawing, the preview and the undo history are not in it.
   * `JSON.stringify(drawing)` calls this, so that one call gives the text to keep. To continue
   * from it, pass it as the `data` option of `draw`.
   *
   * @returns A new value on every call. It shares nothing with the drawing
   */
  toJSON(): DrawingData;
  /**
   * Converts viewport coordinates (such as a `MouseEvent`, `PointerEvent`, `Touch`, or `{ clientX, clientY }`) to a point in the drawing's coordinates, through the zoom
   *
   * @param event The event, touch or object that has the `clientX` and `clientY` of the point.
   * @returns The point in the drawing's coordinates
   */
  pointOf(
    event: Readonly<{
      /** The x of the point in the viewport, in CSS pixels */
      clientX: number;
      /** The y of the point in the viewport, in CSS pixels */
      clientY: number;
    }>,
  ): DOMPoint;
  /**
   * Every shape of the drawing, bottom to top: what is drawn, as plain JSON ({@link ShapeData}).
   * Read it to show the shapes in your own way (a list of layers: `[...shapes].reverse()` is top
   * to bottom), to tell whether the drawing is empty (`shapes.length === 0`), and to download or
   * send the whole drawing.
   *
   * @remarks
   * The order is the order of `z`: the place of a shape in the stack is its `z`, not its index
   * here, so moving a shape changes its own `z` alone, and a list needs no sort. It is the same
   * array until the drawing changes, and a shape that did not change is the same object in the
   * next array. A line that a tool is still drawing is not in it until the drag ends. To read the
   * shapes you name, use {@link Drawing.getByIds}; what is selected is {@link Drawing.selection}.
   */
  readonly shapes: readonly ShapeData[];
  /**
   * The shapes with these ids, in the order of `ids`: to read a shape a row of a list stands for,
   * or the shapes another part of your UI keeps the ids of.
   *
   * @remarks
   * An id that is not in the drawing is left out, so `getByIds([id])[0]` is `undefined` for a
   * shape that is gone. The shapes are the same objects as in {@link Drawing.shapes}. The id of a
   * group ({@link Drawing.group}) gives its shapes, bottom to top, the hidden and locked ones too.
   *
   * @param ids The ids of the shapes or groups, in the order you want them.
   * @returns The shapes that are in the drawing, in the order of `ids`
   * @throws `TypeError` if `ids` is not an array of strings
   */
  getByIds(ids: readonly string[]): ShapeData[];
  /**
   * Writes shapes, as one undo step, with one call of {@link Drawing.onChange}: each item with an
   * `id` is merged into the shape with that id, or added as a new shape if no shape has that id
   * yet, and each item without an `id` is added as a new shape with an id the drawing makes. The
   * items are the shapes as you want them: each one is a {@link ShapeData} with only the
   * properties to change. To remove shapes, use {@link Drawing.remove}.
   *
   * @remarks
   * - The shape with the item's `id` gets the properties the item names, and keeps the others.
   *   A {@link ShapeData} can be passed as it is.
   * - If no shape has the `id`, a new shape is added with it: on top unless the item has a `z`,
   *   not hidden and not locked unless it says so, and with no `transform` unless it has one. It
   *   needs `d`. You can choose the id: any string of 1 to 64 letters, digits, `_` or `-` that no
   *   other shape has, such as `crypto.randomUUID()`.
   * - An item without an `id` (a {@link ShapeDraft}) is always a new shape, with the same
   *   defaults, and needs `d`. Its id is made by the drawing, as for the shapes a tool draws; the
   *   return value has it. Items with and without ids can be mixed in one call.
   * - `z` moves a shape in the stack: `{ above: id }` or `{ below: id }`.
   * - `transformBy` moves, resizes or turns a shape from where it is.
   * - An item with the `id` of a group ({@link Drawing.group}) takes `transformBy`, `style`,
   *   `hidden` and `locked`, and writes them to every shape of the group, the hidden and locked
   *   ones too. Its `motion` moves the group as one ({@link ShapeMotion}), and leaves the motions
   *   of its shapes. An id that a shape has always means the shape.
   *
   * It needs nothing else to be called first, and changes nothing but the shapes it names: a shape
   * changes whether or not it is selected, and the selection, the tool and a preview stay as they
   * are. It is one undo step of its own, also while a tool is pressed. The items are written in
   * their order, so an item can name a shape that an earlier one added or moved, and a shape that
   * two items move with `transformBy` (by its own id and by its group, say) moves twice. If a shape
   * already is as asked, nothing happens for it, and a call that changes nothing makes no undo
   * step and no call of `onChange`.
   *
   * ```ts
   * const id = crypto.randomUUID();
   * drawing.update([{ id, d: "M10 10h80v60h-80z", style: { strokeStyle: "#000" } }]); // adds it
   * const [made] = drawing.update([{ d: "M0 0L50 50", style: { strokeStyle: "#000" } }]); // adds it with an id of the drawing's
   * drawing.update([{ id, style: { fillStyle: "red" } }, { id: otherId, style: { fillStyle: "red" } }]);
   * drawing.update([{ id, transform: [1, 0, 0, 1, 40, 0] }]); // 40 to the right of its path data
   * drawing.update([{ id, transformBy: [1, 0, 0, 1, 40, 0] }]); // 40 to the right of where it is
   * drawing.update([{ id, transformBy: new DOMMatrix().scale(2, 2, 1, x, y) }]); // twice the size, around x, y
   * drawing.update([{ id, z: { below: otherId } }]);
   * ```
   *
   * @param shapes The shapes to write: each with its `id` ({@link ShapeUpdate}), or without one
   * ({@link ShapeDraft}) to add it as a new shape.
   * @returns The ids of the shapes written, in the order of `shapes`: the `id` of an item that has
   * one, the id the drawing made for an item that has none. It has one id for every item, also for
   * a shape that was already as asked. It is empty for a drawing that is destroyed.
   * @throws An error that `isValidationError` recognizes (its `name` is `"ValidationError"`), and
   * writes nothing, if an id, a path data, a style or a `z` string is invalid. Its message names
   * the item (such as `shapes[1]`) and says what is wrong, and its `issues` have the same for code
   * (for path data, the `offset` of the character)
   * @throws `RangeError`, and writes nothing, for a `transform` or `transformBy` with a number
   * that is not finite, or a `z` of `{ above }` or `{ below }` that names no shape in the drawing
   * @throws `TypeError`, and writes nothing, if `shapes` is not an array of objects, an `id` is not
   * a string, an item without an `id` or for a shape that is not in the drawing has no `d`, or a
   * property has another type than {@link ShapeProps} gives it (a `d` that is neither a string nor a function, such as
   * a `Path2D`; a `style` that is not an object; a `transform` that is not 6 numbers; a `z` of
   * another form; a `hidden` or `locked` that is not a boolean), an item has both `transform` and
   * `transformBy`, or an item for a group has a property a group does not take. Its message names
   * the item too
   */
  update(shapes: readonly (ShapeUpdate | ShapeDraft)[]): string[];
  /**
   * Removes the shapes with these ids, as one undo step, with one call of {@link Drawing.onChange}.
   *
   * @remarks
   * It needs nothing else to be called first: a shape is removed whether or not it is selected,
   * and the tool and a preview stay as they are (a removed shape leaves the selection). It is one
   * undo step of its own, also while a tool is pressed, and `undo()` brings the shapes back with
   * the same ids and the same place in the stack.
   *
   * ```ts
   * drawing.remove([id]);
   * drawing.remove(drawing.shapes.map((shape) => shape.id)); // every shape
   * ```
   *
   * When a whole group is removed, by its id or by the ids of all its shapes that are not hidden or
   * locked, its hidden and locked shapes go with it.
   *
   * @param ids The ids of the shapes or groups to remove, in any order.
   * @returns The ids of the shapes removed. An id that no shape in the drawing has is left out, and
   * a call that removes nothing makes no undo step and no call of `onChange`
   * @throws `TypeError`, and removes nothing, if `ids` is not an array of strings
   */
  remove(ids: readonly string[]): string[];
  /**
   * Puts the shapes in one new group. Returns its id, or null when there is nothing to group. One
   * undo step, with one call of {@link Drawing.onChange}; the selection does not change.
   *
   * @remarks
   * {@link moveTool} selects the shapes of a group together, so they are moved and resized
   * together. In code, the id of a group stands for the ids of its shapes in
   * {@link Drawing.select}, {@link Drawing.update}, {@link Drawing.remove},
   * {@link Drawing.duplicate}, {@link Drawing.getByIds} and here.
   *
   * - The group is only the {@link ShapeData.groups} of its shapes: it is saved, undone and sent
   *   with them, and is gone with the last of them.
   * - A group whose shapes are all given stays, inside the new one. A shape of a group given only
   *   in part leaves that group. If all the shapes are inside one group, the new one is made
   *   inside it.
   * - The hidden and locked shapes of a group come along when all its other shapes are given.
   * - The shapes are put together in the stack, right below the topmost of them, in the order they
   *   have.
   *
   * ```ts
   * const word = drawing.group(drawing.selection.ids);
   * if (word) {
   *   drawing.update([{ id: word, transformBy: new DOMMatrix().translate(40, 0) }]); // move it
   *   drawing.select(drawing.duplicate([word])); // copy it, and select the copy
   *   drawing.ungroup([word]); // loose shapes again
   * }
   * ```
   *
   * @param ids The ids of the shapes or groups, in any order. An id that is not in the drawing is
   * skipped.
   * @returns The id of the new group. When the shapes are one whole group already, nothing is
   * written, and it is the id of that group. `null`, with nothing written, for fewer than two
   * shapes, and for a drawing that is destroyed
   * @throws `TypeError`, and writes nothing, if `ids` is not an array of strings
   * @throws An error that `isValidationError` recognizes, and writes nothing, if a shape would be
   * in more than 32 groups
   */
  group(ids: readonly string[]): string | null;
  /**
   * Undoes the outermost group of the shapes. Returns the ids of the groups it undid. One undo
   * step, with one call of {@link Drawing.onChange}; the selection does not change.
   *
   * @remarks
   * It undoes one level of each group that is given whole, by its id or by the ids of all its
   * shapes that are not hidden or locked. The groups inside it stay groups, and the groups around
   * it keep its shapes. Groups inside each other that have exactly the same shapes are undone
   * together. A group given only in part, or with one shape left, is left as it is. The motion of a
   * group goes away with it; those of its shapes and of the groups inside it stay.
   *
   * @param ids The ids of the shapes or groups, in any order. An id that is not in the drawing is
   * skipped.
   * @returns The ids of the groups undone. It is empty, with no undo step and no call of
   * `onChange`, when there was none, and for a drawing that is destroyed
   * @throws `TypeError`, and writes nothing, if `ids` is not an array of strings
   */
  ungroup(ids: readonly string[]): string[];
  /**
   * Adds a copy of each of the shapes, as one undo step, with one call of
   * {@link Drawing.onChange}. The copies get new ids and are put together just above the topmost
   * of the shapes, in the same order as the shapes.
   *
   * @remarks
   * A copy has everything the shape has (the path, the style, the text or the image, the motion,
   * and whether it is hidden or locked) but its id and its place. The selection does not change.
   *
   * The copy of a whole group ({@link Drawing.group}) is a new group, and so are the groups inside
   * it, with the same motions; its hidden and locked shapes are copied too. The copy of a part of a
   * group is in that group, and moves with it.
   *
   * ```ts
   * // duplicate what is selected, and select the copies
   * drawing.select(drawing.duplicate(drawing.selection.ids));
   * ```
   *
   * @param ids The ids of the shapes or groups to copy, in any order. An id that is not in the drawing is
   * skipped.
   * @param options `offset` is how far from its shape each copy is put, in drawing units. Default
   * `{ x: 16, y: 16 }`, to the right and down.
   * @returns The ids of the copies, bottom to top. It is empty, with no undo step and no call of
   * `onChange`, when no shape was copied, and for a drawing that is destroyed
   * @throws `TypeError`, and writes nothing, if `ids` is not an array of strings, or `offset` is
   * not an object with two numbers
   * @throws `RangeError`, and writes nothing, if a number of `offset` is not finite
   */
  duplicate(ids: readonly string[], options?: { offset?: { x: number; y: number } }): string[];
  /**
   * The selected shapes: their ids, the shapes themselves and the box around them. Read it to
   * show the selection. {@link moveTool} and {@link editTool} select the shapes that are pressed,
   * and {@link Drawing.select} selects from your code.
   *
   * @remarks
   * No other member reads it: {@link Drawing.update} and the others take the ids they act on, so a
   * shape can be changed whether or not it is selected.
   *
   * The selection belongs to the drawing, not to the tool, and stays when you change the tool. A
   * shape leaves it when it is removed, hidden or locked; the other shapes stay selected. It is
   * not saved, not sent and not an undo step, so it is not a property of {@link ShapeData}.
   * {@link moveTool} and {@link editTool} draw a dashed frame around it; with another tool, or
   * none, nothing marks it, so mark it your own way (see {@link DrawOptions.afterDraw}).
   */
  readonly selection: ShapeSelection;
  /**
   * Selects these shapes and no others; `[]` selects nothing. It changes only the selection:
   * nothing is written, no undo step is made, and no other member needs it to have been called.
   * {@link Drawing.onChange} gets `selection: true` if the selection changed.
   *
   * @remarks
   * An id that cannot be selected is left out, and the others are selected: an id that no shape
   * in the drawing has, and the id of a hidden or locked shape. An id named twice counts once.
   * The id of a group ({@link Drawing.group}) selects its shapes that are not hidden or locked; it
   * is left out when there are none.
   *
   * @param ids The ids of the shapes or groups, in any order.
   * @returns `true` if every id was selected, `false` if some were left out
   * @throws `TypeError` if `ids` is not an array of strings
   */
  select(ids: readonly string[]): boolean;
  /**
   * Shows one shape on top without adding it (not in `shapes`, no undo step, no call of
   * {@link Drawing.onChange}): the draft of a tool of your own while it is dragged (see
   * {@link Tool}). The next `preview`, `preview(null)` or `cancel()` replaces it.
   *
   * @param shape What to draw ({@link ShapeDraft}): `d`, and any of `style` and `transform`, as for
   * a new shape of {@link Drawing.update} but with no `id`. `z`, `hidden` and `locked` are not read.
   * @returns Nothing: a preview is not a shape, so it has no id.
   * @throws An error that `isValidationError` recognizes, for invalid path data, style or transform.
   * @throws `TypeError` if `shape` is neither an object with a `d` nor `null`
   */
  preview(shape: ShapeDraft): void;
  /**
   * Clears the preview. Does nothing if there is none
   *
   * @param shape `null`, to clear the preview.
   */
  preview(shape: null): void;
  /** Cancels the drag in progress and clears the preview. Nothing the drag did stays in the drawing or in the undo history */
  cancel(): void;
  /**
   * Finishes the multi-step shape the current tool is building (for example, ends the open line of
   * `polylineTool` so the next press starts a new line). Writes nothing; what was drawn is already
   * in the drawing.
   *
   * @returns `true` if the tool had a shape in progress to finish, `false` otherwise
   */
  finishTool(): boolean;
  /** Redraws now. Needed only when something `beforeDraw` or `afterDraw` reads has changed */
  redraw(): void;
  /**
   * Removes the listeners and observers. After `destroy()`, setters and mutating methods are
   * no-ops, and the listeners of {@link Drawing.onChange} are not called again.
   *
   * @remarks
   * It takes back everything {@link draw} did to the canvas. Call it before you drop the canvas, or
   * to attach another drawing to the same canvas.
   */
  destroy(): void;
  /**
   * Calls `listener` after the drawing changed here, with what changed ({@link DrawingChange}):
   * after a tool drew, erased, moved or selected, after {@link Drawing.update},
   * {@link Drawing.remove}, {@link Drawing.duplicate}, {@link Drawing.select}, `undo()` and `redo()`, and after the view
   * changed ({@link Drawing.changeCanvas}, or a gesture of {@link zoomGestures}). Returns a
   * function that stops the calls.
   *
   * @remarks
   * Use it to keep your UI in step (the Undo button, a list of the shapes, the color of the
   * selected shape, the zoom shown), to save after each change, and to send the changed shapes to
   * the other copies of the drawing.
   *
   * ```ts
   * const stop = drawing.onChange((change) => {
   *   undoButton.disabled = !drawing.canUndo;
   *   if (!drawing.active && Object.keys(change.shapes).length > 0) save(JSON.stringify(drawing));
   *   if (change.selection) showSelection(drawing.selection);
   *   if (change.view) showZoom(drawing.view.zoom);
   * });
   * ```
   *
   * - It is called for what is done on this drawing, by the person at it or by your code.
   * - While a tool is pressed ({@link Drawing.active} is `true`) it is also called, each time the
   *   canvas is drawn (once a frame; a resize or {@link Drawing.redraw} draws it again), when the
   *   shapes the canvas shows change: with those shapes, by id, as the canvas shows them. A line the pen is drawing is the straight lines between its points; moved shapes
   *   have their new `transform`, and shapes being erased are `null`. Meanwhile
   *   {@link Drawing.shapes}, {@link Drawing.getByIds}, `toJSON()` and the undo history stay as
   *   they were before the press, so do not save or send these calls as they are: skip them with
   *   `drawing.active`, as the example does, or draw them on the canvas of the others only.
   * - When the press ends (`active` is `false` again), one call tells all the changes the press
   *   made, as saved (a pen line is its smooth curve), and the shapes told while it was pressed
   *   that did not end up changed (a shape moved back to where it was, or a draft that came to
   *   nothing) with their saved value, or `null` if the shape is not in the drawing. A press that
   *   is cancelled (`pointercancel`, or a change of `tool`) makes one call with the shapes told
   *   while it was pressed, back as they are (and the ones your code wrote meanwhile), and none
   *   if there are none. So a call when `active` is `false` may tell a shape as it already was:
   *   compare it with what you have, if you must know. The selection and the view come when they
   *   change.
   * - {@link Drawing.update}, {@link Drawing.remove}, {@link Drawing.duplicate}, `undo()` and `redo()` called while a tool is
   *   pressed change the drawing at once, but `onChange` tells their shapes in the call made when
   *   the press ends.
   * - Something that changed nothing makes no call, and setting the tool, the pen or a preview
   *   makes none. It is not called at once: read the drawing yourself to set up your UI.
   * - The listener may call the methods of the drawing.
   *
   * @param listener Called with what changed.
   * @returns A function that stops the calls. Calling it again does nothing
   * @throws `TypeError` if `listener` is not a function
   */
  onChange(listener: (change: DrawingChange) => void): () => void;
}
/**
 * Makes `canvas` a drawing surface: it shows the drawing and runs `options.tool` on pointer input.
 * It returns the {@link Drawing}, the object with everything else.
 *
 * @remarks
 * The drawing starts blank, or from `options.data`, a drawing saved with {@link Drawing.toJSON}
 * (it has its own kind, size and background, so `width`, `height` and `background` are not used
 * then). The returned drawing calls the listeners of {@link Drawing.onChange} after each change
 * made on it.
 *
 * The size decides the kind of drawing:
 *
 * - With `width` and `height`, it is a sheet of paper of that size. The view stops at its edges
 *   (or past them by {@link DrawOptions.panMargin}), nothing is drawn outside it, and the exports
 *   are its size.
 * - Without them, it is an infinite canvas: {@link Drawing.width} and {@link Drawing.height} are
 *   `Infinity`. It starts with `(0, 0)` at the top left of the canvas, at one drawing unit per
 *   CSS pixel, scrolls without end in every direction (also to negative coordinates) and zooms
 *   from 0.1 to `maxZoom`. When the canvas is resized, the drawing is not scaled: more or less of
 *   it is in view, from the same top left. The background fills the whole view, and the exports
 *   are the size of what is drawn (see {@link Drawing.toSVG}). `fit: "contain"`, `fit: "width"`
 *   and `panMargin` need a sheet.
 *
 * Only one of `width` and `height` is a `RangeError`. A redraw draws only the shapes in view.
 *
 * What it does to the canvas:
 *
 * - The canvas needs a CSS size. The bitmap has the pixels the browser shows the canvas with, also
 *   when its CSS size has a fraction or `devicePixelRatio` is 1.25 (at most `maxPixelRatio` pixels
 *   per CSS pixel), and follows them when they change. Give the canvas of a sheet the aspect ratio
 *   of the drawing; a different one stretches the drawing, with one `console.warn`. With
 *   `fit: "width"`, and on an infinite canvas, any aspect ratio is fine.
 * - A `border` or `padding` is fine: the bitmap and the pointer follow the content box.
 * - A canvas with no CSS size gets the size it is shown at in `style.width` and `style.height`
 *   when it is attached, until {@link Drawing.destroy}.
 * - It sets `touch-action: none` on the canvas, so a finger draws instead of scrolling.
 * - It follows one pointer at a time (for a mouse, the main button) and captures it for the drag.
 * - It redraws at most once per animation frame, when the drawing changes or a preview is set.
 * - {@link Drawing.destroy} takes all of this back.
 *
 * What it throws:
 *
 * - {@link ValidationError}, and nothing is written: invalid path data or style, or `data` that is
 *   not a saved drawing (nothing is attached). Its `issues` are `readonly ValidationIssue[]`, each
 *   with `path`, `message`, an optional machine-readable `code` and, for SVG path syntax errors, a
 *   0-based `offset`.
 * - `TypeError`: a wrong argument or option type (in {@link Drawing.update}, {@link Drawing.remove},
 *   {@link Drawing.duplicate}, {@link Drawing.getByIds}, {@link Drawing.select},
 *   {@link Drawing.preview},
 *   {@link Drawing.changeCanvas}, {@link Drawing.onChange}, {@link shapeAt}, `draw`, the tool
 *   functions including `shapeTool({ shape })`, {@link zoomGestures}, and setters such as
 *   {@link Drawing.color}).
 * - `RangeError`: a numeric or length option out of range (`width`, `height`, `lineWidth`,
 *   `color`, `fill`, `historyLimit`, `maxPixelRatio`, `maxZoom`, `panMargin`, `zoomGestures`, tool
 *   options); only one of `width` and `height`; `fit: "contain"`, `fit: "width"` or `panMargin` on
 *   an infinite canvas; a `NaN` or infinite number passed to {@link Drawing.changeCanvas} or in
 *   the `offset` of {@link Drawing.duplicate};
 *   {@link Drawing.update} with a `transform` that has a number that is not finite, or with a `z`
 *   of `{ above }` or `{ below }` that names no shape in the drawing.
 *
 * @param canvas The canvas to turn into a drawing surface.
 * @param options The options of the drawing (see {@link DrawOptions}). All of them are optional.
 * @returns The {@link Drawing} on `canvas`
 * @throws `TypeError` if any option has the wrong type
 * @throws `RangeError` if `width`, `height`, `background`, `color`, `fill`, `lineWidth`,
 * `historyLimit`, `maxPixelRatio`, `maxZoom` or `panMargin` is out of range, if only one of
 * `width` and `height` is given (without `data`), or if `fit` is `"contain"` or `"width"`, or
 * `panMargin` is given, on an infinite canvas
 * @throws {@link ValidationError} if `data` is not a saved drawing. Its `issues` say what is wrong,
 * and where. Nothing has been done to the canvas then
 * @throws `Error` if `canvas` already has an active drawing (call {@link Drawing.destroy} first)
 */
export declare function draw(canvas: HTMLCanvasElement, options?: DrawOptions): Drawing;
/**
 * Makes an image shape ({@link ShapeImage}) of a picture, to add to a drawing: as large as fits
 * in the drawing, in the middle of it, with its box as `d`.
 *
 * @example
 * ```ts
 * const shape = await imageShape(file, drawing);
 * const [id] = drawing.update([shape]); // one undo step
 * drawing.select([id]);
 * ```
 *
 * @remarks
 * `source` is a `File` or a `Blob` of a PNG, JPEG, WebP or GIF (the first frame of a GIF), or an
 * SVG file, or a picture that is already loaded (an `HTMLImageElement`, an `ImageBitmap`, a
 * canvas, a video, and the like). An SVG file is turned into pixels first, as large as the limit
 * below allows (an SVG that is already loaded as an `<img>` is not: it is taken at the size the
 * element has, so give the file instead). Whatever the format, the picture is kept in the shape as a `data:` URL, so the
 * saved drawing, `toSVG`, `toBlob` and the messages of `path2draw/room` need nothing else, and
 * nothing is fetched from the network: a picture given by its URL is not taken (draw it on a
 * canvas first, which also needs it to be from your own site or to allow it with CORS).
 *
 * The picture is scaled down so that its longer side is at most 2048 pixels, and never enlarged.
 * It is kept as a PNG when any pixel of it is not opaque, and as a JPEG (quality 0.92)
 * otherwise. The `data:` URL is about a third larger than the file it is made of, so one picture
 * can make a saved drawing or a room message a few hundred kilobytes larger.
 *
 * The box is the part of the drawing that is as large as fits (the proportions are kept, and a
 * small picture is enlarged to it), centered: the whole sheet, or the part in view on an
 * infinite canvas, at the time of the call. The shape has no `id`: {@link Drawing.update} makes
 * one. Its `transform` moves it to the middle, and is left out when that is the origin.
 *
 * @param source The picture.
 * @param drawing The drawing the shape is for, which says where "in the middle" is. It is not
 * changed.
 * @returns A {@link ShapeDraft} to pass to {@link Drawing.update}. It is a new object each time
 * @throws `TypeError` if `source` is not a picture or `drawing` is not a drawing
 * @throws `Error` if the browser cannot decode the file, or the picture has no size, or the
 * canvas it is read from is from another site and not allowed with CORS (`SecurityError`)
 */
export declare function imageShape(
  source: Blob | CanvasImageSource,
  drawing: Drawing,
): Promise<ShapeDraft>;
/**
 * The topmost shape of `shapes` at a point, hit as the built-in tools hit a shape: for a tool of
 * your own, or a click handler, that acts on the shape under the pointer.
 *
 * @remarks
 * It looks at the path, the transform and the width of the line of each shape. A line is hit
 * within half its `lineWidth` plus `tolerance`, a filled shape inside it, and a hidden or locked
 * shape never. Get the point from a pointer event with {@link Drawing.pointOf}. It is not a member
 * of {@link Drawing}: it works on any list of shapes, such as {@link Drawing.shapes} or
 * {@link ShapeSelection.shapes}.
 *
 * @param shapes The shapes to look in, bottom to top (the order of {@link Drawing.shapes}).
 * @param x The x of the point, in the drawing's coordinates.
 * @param y The y of the point, in the drawing's coordinates.
 * @param tolerance How far from a shape still counts as a hit, in drawing units. Default 4.
 * @returns The topmost shape at the point, or `undefined` if there is none
 * @throws `TypeError` if `shapes` is not an array, or `x`, `y` or `tolerance` is not a number
 */
export declare function shapeAt(
  shapes: readonly ShapeData[],
  x: number,
  y: number,
  tolerance?: number,
): ShapeData | undefined;
/**
 * How {@link alignShapes} lines shapes up.
 *
 * @remarks
 * - `"left"`, `"center"`, `"right"`: their left edges, their middles or their right edges on one
 *   vertical line.
 * - `"top"`, `"middle"`, `"bottom"`: their top edges, their middles or their bottom edges on one
 *   horizontal line.
 * - `"spaceHorizontally"`, `"spaceVertically"`: equal gaps between them, from left to right or from
 *   top to bottom.
 */
export type ShapeAlignment =
  | "left"
  | "center"
  | "right"
  | "top"
  | "middle"
  | "bottom"
  | "spaceHorizontally"
  | "spaceVertically";
/**
 * Lines shapes up with each other, or makes the gaps between them equal, as one step of Undo.
 *
 * ```ts
 * alignShapes(drawing, drawing.selection.ids, "left");
 * ```
 *
 * @remarks
 * The shapes line up in the box around all of them: `"left"` puts each at the left edge of that
 * box, `"center"` in the middle of its width. For equal gaps, the first and the last shape stay
 * and those between them move; shapes that do not fit between them overlap by equal amounts.
 *
 * What counts is what is seen: the box of a shape has its line in it, half of `lineWidth` on each
 * side, and the box of a turned shape is the upright one around its frame, as with the frame of
 * {@link moveTool}. {@link ShapeSelection.bounds} leaves the width of the line out.
 *
 * A group given whole, by its id or by its shapes, moves as one and counts as one; shapes that are
 * only a part of a group line up with each other. Hidden and locked shapes stay and do not count,
 * but those of a group given whole move with it. A shape that someone else is changing in a room
 * stays, and so does its group.
 *
 * Only the `transform` of the shapes changes. When every shape is already in place, nothing is
 * written: no step of Undo, and no call of {@link Drawing.onChange}. It is not a member of
 * {@link Drawing}, so a page that does not import it does not load it.
 *
 * @param drawing The drawing the shapes are in.
 * @param ids The ids of shapes and groups. An id that is not in the drawing is skipped.
 * @param alignment Where they go.
 * @returns The ids of the shapes that moved. It is empty when none did: they are in place, there
 * are fewer than two shapes or groups to line up (three for equal gaps), or the drawing is destroyed
 * @throws `TypeError` if `ids` is not an array of strings, or `alignment` is not one of the above
 */
export declare function alignShapes(
  drawing: Drawing,
  ids: readonly string[],
  alignment: ShapeAlignment,
): string[];
/** What `editTool` takes. Every option has a default, so `editTool()` works. */
export interface EditToolOptions {
  /** How far from a shape a press still selects it (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 */
  tolerance?: number | ((event: PointerEvent) => number);
  /**
   * The color of the point handles, control points, chosen segments and the dashed frame around
   * the selected shape (a CSS color). Unlike `moveTool`'s `frame`, it cannot be turned off
   * because the handles are required to edit points. Default `"#2563eb"`
   */
  color?: string;
  /** The accessible name of the text field that a double click on a text opens, which screen readers say. Default `"Text"` */
  textLabel?: string;
}
/**
 * Selects the shape that is pressed and shows its points as handles; drag a handle to move that
 * point, or drag the shape to move all of it. Each drag is one undo step, written on release.
 *
 * @remarks
 * - A pen line and any other shape of curves or straight lines (a `path` of `M L C Q Z` that is not
 *   a rectangle): each point where two parts meet is a handle. Drag it and it moves with the
 *   control points beside it, by the same amount, and only the two parts next to it change; every
 *   other number in `d` stays as it was, within the rounding to two decimals (a `Q` that is
 *   touched becomes a `C`). It is written as `M` and relative `c`, `l`, `q` and `z` with two
 *   decimals. A closed shape whose last point is its first has one handle there, and both move;
 *   the side that `Z` closes is a part like the others. There is no conversion of the line,
 *   whatever the number of edits.
 *   Press a point and it is filled with the color, and the control points of the two parts beside
 *   it (up to 4) show as small filled circles joined to it by thin lines, with those parts drawn
 *   over in the color. Press the line of the selected shape and let go without moving, and the
 *   nearest part is chosen. A press on nothing or on another shape clears the choice. Drag a
 *   control point to move it; at a smooth point (the control point on the other side points the
 *   opposite way, within 10°) the other one turns to stay in line and keeps its length. Drag a
 *   chosen part to bend it, so that the spot you pressed follows the pointer (a `l` becomes a
 *   `c`), and a smooth point at either end turns the control point beside it. A drag on a line
 *   that is not chosen moves the whole shape. Only the parts a drag touches change in `d`.
 * - A rectangle (`M L L L Z` with its sides parallel to the axes): 8 handles, the corners and the
 *   middles of the sides. The opposite corner or side stays, and a drag past it turns the
 *   rectangle over. It stays a rectangle, at least 2 units wide and high. The side handles show
 *   only on sides that are 44 CSS pixels long or more.
 * - An ellipse (`M A A Z`, two arcs of the same radii, no rotation) and a rounded rectangle
 *   (`M L A L A L A L A Z`, four arcs of the same radius, no rotation, sides parallel to the axes),
 *   as `shapeTool({ shape: "ellipse" })` and `shapeTool({ shape: "roundRect" })` write them: the same 8 handles as a rectangle, on the box
 *   around the shape, with the same rules (the opposite side stays, a drag past it turns the shape
 *   over, at least 2 units, side handles only on sides of 44 CSS pixels or more). The shape is
 *   written again from the new box in the same form: an ellipse stays an ellipse, and a rounded
 *   rectangle keeps the radius it had (smaller only when a side is shorter than twice the
 *   radius). There are no handles on the points of the arcs.
 *   A rounded rectangle also has a radius handle, a diamond on the center of its top-left corner
 *   (at least 16 CSS pixels in from the corner, at most in the middle of the box), when both its
 *   sides are 44 CSS pixels long or more. Drag it toward the middle of the box for rounder corners,
 *   or out for sharper ones: the radius changes by the drag along the diagonal (the average of the
 *   drag across and down), the four corners alike, and the box stays. The radius is at most half
 *   the shorter side and at least 1, so the shape stays a rounded rectangle.
 * - Any other shape with an arc in it (an ellipse turned, a single arc, corners of different radii)
 *   has no handles. It can be moved.
 * - An image ({@link ShapeImage}) has no handles either: it is moved, and two fingers resize it.
 * - A text ({@link ShapeText}) has no handles: it is moved, and two fingers resize it. A double
 *   click or a double tap on it (two presses within 350 ms and 12 CSS pixels, 24 for touch, on the
 *   same text, selected before or not) opens the same text field as {@link textTool} over it, with
 *   its words. The field ends as there, and writes the new words and their box as one undo step; a
 *   text edited until it is empty (or only spaces and line breaks) is removed. What someone else
 *   changed while the field was open (its place, its color, its size) stays; a text they removed,
 *   hid or locked meanwhile keeps what they did, and the words are not written.
 *
 * Two presses in a row, a double click or a double tap, add or remove a point of the selected
 * shape: on a handle they remove that point, and on the line between two handles they add one
 * there. This is for a pen line and any other shape of curves or straight lines with one part (one
 * `M`), not for a rectangle. A point added is where the line was pressed: the part is split there,
 * so the shape does not change, and the new point is chosen (its control points show). A point
 * removed joins the two parts beside it into one `c`, which keeps the direction of the two outer
 * control points and is fitted to the line that was there (two straight parts become one straight
 * part); at the end of an open line the part is removed, and no other part changes in `d`. An open
 * line keeps 2 points at least and a closed shape 3. The two presses count as one when they are
 * within 350 ms and 12 CSS pixels (24 for touch) of each other and the shape was selected before
 * the first of them. Each point added or removed is one undo step, written when the second press
 * is released.
 *
 * The selected shape has a dashed frame around it, as with {@link moveTool}. Moving a point keeps
 * the id of the shape, so the ids of {@link Drawing.selection} stay as they are. A press on nothing
 * clears the selection. The handles are 5 CSS pixels in radius and are grabbed within 12 pixels
 * (22 for touch), whatever the size the canvas is shown at.
 *
 * The tool edits one shape at a time: a press selects the pressed shape alone. While several
 * shapes are selected (with {@link Drawing.select} or {@link moveTool}), it draws one frame around
 * them and shows no handles, until a press selects one.
 *
 * @param options The options of the tool (see {@link EditToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if an option is invalid
 */
export declare function editTool(options?: EditToolOptions): Tool;
/** What `eraserTool` takes. Every option has a default, so `eraserTool()` works. */
export interface EraserToolOptions {
  /** True erases only the part of a line the pointer touches, and leaves the rest of the line. Default false: every shape it touches is removed whole */
  part?: boolean;
  /** How far from the pointer a shape (with `part`, a part of a line) is still erased, in drawing units. A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the radius larger for touch: `(event) => event.pointerType === "touch" ? 16 : 8`. Default 8 */
  radius?: number | ((event: PointerEvent) => number);
}
/**
 * Removes every shape it touches (the whole shape, not a part of it), as one undo step when the
 * pointer is released. Without options its radius is 8 drawing units.
 *
 * @remarks
 * With `part: true` it erases only the part of a line it touches. It works on pen lines and on
 * outlines made of straight lines, curves and arcs (a rectangle, a rounded rectangle or an ellipse
 * from {@link shapeTool}, a polyline, or a Bézier curve you added):
 *
 * - A line erased in the middle becomes two shapes. The first part keeps the id of the line and
 *   its `z`, and the others are new shapes just above it. A closed outline
 *   becomes an open line.
 * - A curve is cut where the circle of the eraser meets it, and what is left draws the same curve
 *   as before. A part with a curve is written as `M x y` and then relative `c`, `l` and `z`
 *   commands with two decimals (a `Q` becomes a `c`); a part of straight lines only is written as
 *   `M`, `L` and `Z`.
 * - An arc is cut as cubic curves of the same arc (one for each eighth of a turn or less), so what
 *   is left of a rounded rectangle or an ellipse is written with `c`.
 * - A fill is never erased. A filled shape keeps its fill whole, without its line, and what is
 *   left of its outline goes just above it as shapes without a fill. A shape with only a fill is
 *   left as it is (without `part`, the eraser removes it). A fill that covers nothing (a dot or a
 *   straight line, all of whose points are on one line) does not count: such a line is cut like a
 *   line without a fill.
 * - A text ({@link ShapeText}) and an image ({@link ShapeImage}) are not lines: each is removed
 *   whole, as without `part`.
 * - One drag is one undo step, and `undo()` brings back the one shape.
 * - A dashed line starts its dashes again at each cut.
 *
 * @param options The options of the tool (see {@link EraserToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if `part` or `radius` is invalid
 */
export declare function eraserTool(options?: EraserToolOptions): Tool;
/** What `lineTool` takes. Every option has a default, so `lineTool()` works. */
export interface LineToolOptions {
  /** The line color (a CSS color). Default: `drawing.color` when a line starts */
  strokeStyle?: string;
  /** The line width, in drawing units. Default: `drawing.lineWidth` when a line starts */
  lineWidth?: number;
  /** The shape of the two ends. Default `"round"` */
  lineCap?: "butt" | "round" | "square";
  /** A line shorter than this (drawing units) is dropped. Default 2 */
  minLength?: number;
}
/**
 * Adds a straight line from the press point to the release point.
 * Without options it draws in `drawing.color` and `drawing.lineWidth`, read when each line
 * starts, with round ends.
 *
 * @param options The options of the tool (see {@link LineToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid
 */
export declare function lineTool(options?: LineToolOptions): Tool;
/** What `moveTool` takes. */
export interface MoveToolOptions {
  /** How far from a shape still counts as a hit (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 */
  tolerance?: number | ((event: PointerEvent) => number);
  /**
   * The color of the dashed frame the tool draws around the selection, and of the box around each
   * shape while several are selected (a CSS color), or `false` for neither, when you show the
   * selection yourself. Unlike `editTool`'s `color`
   * (which also colors the point handles and cannot be turned off), `frame` controls only the
   * selection outline. Default `"#2563eb"`
   */
  frame?: string | false;
  /**
   * `false` leaves out the handles at the corners of the selection that resize it, and the
   * two-finger resize of `zoomGestures`. Default `true`
   */
  resize?: boolean;
  /**
   * `false` leaves out the round handle above the selection that rotates it. It is also left out
   * with `frame: false`. Default `true`
   */
  rotate?: boolean;
}
/**
 * Selects the topmost shape under the pointer, or the group it is in, and moves it; with several
 * shapes selected, it moves, resizes and rotates them together. A move is one undo step, written on
 * release.
 *
 * @remarks
 * What a press selects ({@link Drawing.selection}):
 *
 * - A press on a shape selects it alone. With Shift held down, it adds the shape to the selection,
 *   or takes it out if it is in it.
 * - A press on one of several selected shapes keeps them all selected, so that a drag moves them
 *   together; let go without a drag and that shape alone is selected.
 * - A drag that starts on nothing draws a dashed box, and on release selects the shapes whose
 *   bounding box (as {@link ShapeSelection.bounds} works it out) the box touches; with Shift, it
 *   adds them to the selection. A press on nothing, without a drag, clears the selection.
 * - A hidden or locked shape is never selected.
 *
 * The shapes of a group ({@link Drawing.group}) are selected together, and all of the above goes
 * for the whole group as for one shape:
 *
 * - A press on a shape of a group selects the whole outermost group. A double press (within 350 ms,
 *   at the same place, without a drag) selects one level further in: a group inside it, and in the
 *   end the one shape.
 * - While a part of a group is selected, a press on another part of that group selects that part.
 * - The hidden and locked shapes of a group are not selected, but they move and resize with it when
 *   the whole group does.
 * - If a shape of the group is changed by something else during the drag, nothing is written for the
 *   whole group.
 * - In a room (`path2draw/room`), a press does not select a group while someone else has one of its
 *   shapes selected. A double press selects the part under it that nobody has.
 *
 * For the two "without a drag" above, a press that ends within 4 CSS pixels of where it started
 * (8 for touch) is not a drag: a hand that shakes selects the shape alone, or clears the
 * selection, and moves nothing. One shape that is selected alone moves with any drag.
 *
 * The `transform` of a shape in {@link Drawing.shapes} tells where it is now; while the shapes are
 * dragged, only {@link Drawing.selection} has them where they are drawn (see
 * {@link ShapeSelection}). The selection has a dashed frame around it: around the one shape, or
 * one frame, with its sides along the axes, around all of the selected shapes. While several are
 * selected, each of them also has a thin solid box of its own in the color of the frame, so that a
 * shape between them that is not selected can be told apart; a whole group has one box, and none
 * when it is all that is selected. While a part of a group is selected, that group has a faint
 * frame. A drag moves every selected shape by the same amount.
 *
 * The frame has a square handle at each corner. Dragging one resizes the selected shapes together
 * with the opposite corner in place, keeping their proportions; the line widths grow and shrink
 * with them. A move or a resize of several shapes is one undo step, written on release, and
 * {@link Drawing.onChange} gets all of them in one call. The selection stays at least 4 CSS
 * pixels on screen. The handles are 8 CSS pixels and are grabbed within 12 (22 for touch); on a
 * selection smaller than 24 pixels they sit outside the frame, so that it can still be moved.
 *
 * A round handle, 24 CSS pixels out from the middle of the upper side of the frame, rotates the
 * selected shapes around the center of the frame. With Shift held down they stop at every 15
 * degrees, counted from upright. One shape keeps its frame, which turns with it, so the handle of a
 * shape that is turned already is at its own upper side. Several shapes, and a group, turn
 * together, and on release they get a new frame with its sides along the axes. A rotation is one
 * undo step, written on release, and it changes only the `transform` of the shapes. The handle is
 * as large as the others and is grabbed in the same range; where it meets a corner handle, the
 * corner is taken. Escape during the drag puts the shapes back, wherever on the page the focus is,
 * and its `keydown` event is then `defaultPrevented`. {@link Drawing.cancel} does the same.
 *
 * @param options The options of the tool (see {@link MoveToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if an option is invalid
 */
export declare function moveTool(options?: MoveToolOptions): Tool;
/** What `penTool` takes. Every option has a default, so `penTool()` works. */
export interface PenToolOptions {
  /** The line color (a CSS color). Default: `drawing.color` when a line starts */
  strokeStyle?: string;
  /** The line width, in drawing units. With a pressure-sensitive pen, the pressure scales it. Default: `drawing.lineWidth` when a line starts */
  lineWidth?: number;
  /** Points closer than this to the previous one are skipped (drawing units). Default 0.75 */
  minDistance?: number;
}
/**
 * Draws a freehand line with round ends. Without options it draws in `drawing.color` and
 * `drawing.lineWidth`, and fills with `drawing.fill` when set (the inside of the line and the
 * line from its last point to its first, which is not drawn), read when each line starts.
 *
 * @remarks
 * While the pointer is down, the line is a list of points. When it lifts, the line is written once
 * as a `path` of `M x y` and relative `c` curves, fitted to what was drawn within a quarter of the
 * line width and one CSS pixel (at least half a pixel). It has no points and no pressures after
 * that, only its `lineWidth`, and nothing converts it again. One `undo()` removes it. A tap is a
 * dot, `M x y l0.01 0`. With a pressure-sensitive pen, the line width follows the average pressure
 * of the line.
 *
 * @param options The options of the tool (see {@link PenToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if `strokeStyle`, `lineWidth` or `minDistance` is invalid
 */
export declare function penTool(options?: PenToolOptions): Tool;
/**
 * Draws a line of straight pieces, one point at a time. It takes the same options as
 * {@link lineTool}, which is unchanged and still draws one piece for a drag.
 *
 * @remarks
 * The first press and release (or drag) draws a line from the press to the release, as absolute
 * `M x y L x y …` path data. A press and release at one place is a dot (`M x y L x y`); the next
 * point replaces its second point. A drag shorter than `minLength` that goes away and comes back
 * writes nothing.
 *
 * Every release after that adds the released point, not the pressed one, to the end of the same
 * line, as one undo step. While the pointer is down, the line from the last point to the pointer is
 * shown. A point nearer than `minLength` to the last one is not added. Undo takes the last point
 * away, and the line goes on from the point before.
 *
 * The line ends when you press twice (the second press within 350 ms of the last release and
 * within 12 CSS pixels of the last point; 24 for a finger), with no point added, or when your code
 * calls {@link Drawing.finishTool} (for example on Enter or Escape). It is closed with `Z` when you
 * release within 12 pixels (24 for a finger) of its first point once it has three points, and
 * then it ends too. The next press starts a new line.
 *
 * The line is filled with {@link Drawing.fill} as read when the line starts, from its first piece
 * and while it is open (as if its last point were joined to its first by a line that is not
 * drawn); adding points keeps its fill. A line started with no fill gets the fill of that moment
 * when it is closed.
 *
 * The line is found again among the shapes on every press, so a new line starts instead when the
 * shape was removed, was moved (it has a `transform`), or has anything but `M` and `L` in its path
 * data. {@link editTool} moves, adds and removes the points of such a line and bends its parts, and
 * {@link eraserTool} with `part: true` cuts it.
 *
 * @param options The options of the tool, the same as those of {@link lineTool} (see
 * {@link LineToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid
 */
export declare function polylineTool(options?: LineToolOptions): Tool;
/** What `shapeTool` takes. Every option has a default, so `shapeTool()` works. */
export interface ShapeToolOptions {
  /** The shape to draw. Default `"rect"` */
  shape?: "rect" | "roundRect" | "ellipse";
  /** The line color (a CSS color). Default: `drawing.color` when a shape starts */
  strokeStyle?: string;
  /**
   * The fill color (a CSS color), or `null` for no fill. Default: `drawing.fill` when a shape
   * starts (`undefined` follows `drawing.fill`, `null` always leaves the shape unfilled)
   */
  fillStyle?: string | null;
  /** The line width, in drawing units. Default: `drawing.lineWidth` when a shape starts */
  lineWidth?: number;
  /** Shapes smaller than this (both width and height) are dropped (drawing units). Default 2 */
  minSize?: number;
}
/**
 * Adds a shape that fits the box with the press point and the release point as opposite corners:
 * a rectangle (`shape: "rect"`, the default), a rectangle with rounded corners (`"roundRect"`) or
 * an ellipse (`"ellipse"`). Without other options it draws the outline in `drawing.color` and
 * `drawing.lineWidth`, and fills with `drawing.fill` when set, read when each shape starts.
 *
 * @remarks
 * Hold Shift while you drag for a square or a circle (the longer side, in the direction of the
 * drag). {@link editTool} gives these shapes the 8 handles of a rectangle, and
 * {@link eraserTool} with `part: true` cuts their outline like any curve.
 *
 * - A rounded rectangle is written as a closed path of four lines and four `A` arcs, the same
 *   call as `Path2D.roundRect`:
 *   `M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z`.
 *   The corners are 20% of the shorter side (shorter sides shrink the corners, as `roundRect`
 *   does).
 * - An ellipse is written as a closed path of two `A` arcs, with no calculation of its own:
 *   `M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z`. A box that is almost square (the short side
 *   is at least 92% of the long side) also becomes a circle.
 *
 * @param options The options of the tool (see {@link ShapeToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` if `shape` is not one of the three, or if an option has the wrong type
 * @throws `RangeError` if `strokeStyle`, `fillStyle`, `lineWidth` or `minSize` is out of range
 */
export declare function shapeTool(options?: ShapeToolOptions): Tool;
/** What `textTool` takes. Every option has a default, so `textTool()` works. */
export interface TextToolOptions {
  /** The size of the font, in drawing units (a finite number greater than 0). Default 20 */
  size?: number;
  /** The family of the font: one of the generic families, with the fonts of the device. Default `"sans-serif"` */
  family?: "sans-serif" | "serif" | "monospace";
  /** The color of the words (a CSS color). Default: `drawing.color` when a text starts */
  fillStyle?: string;
  /** The accessible name of the text field, which screen readers say. Default `"Text"` */
  label?: string;
  /**
   * `true` lets a drag set the size: the text gets the size at which one line is as high as the
   * drag, and starts at the top left of it. A press without a drag takes `size`. With `false`, a
   * drag is the same as a press. Default `false`
   */
  sizeByDrag?: boolean;
}
/**
 * Adds a text where the canvas is pressed: a text field opens there, and what is typed in it
 * becomes a text shape ({@link ShapeText}) when the field ends. Without options it writes in
 * `drawing.color`, read when each text starts, 20 drawing units high, in the sans-serif fonts of
 * the device.
 *
 * @remarks
 * The field is a `<textarea>` put just after the canvas and over it, so input methods (IME) and
 * screen readers work as in any text field. It has the font, the size and the color of the text,
 * at the zoom of the view, and grows with the words. Enter starts a new line; there is no
 * automatic wrapping. The middle of the first line is where the canvas was pressed.
 *
 * While the field is open, the place where you type stays in sight: when the keyboard of a phone
 * would cover it, or a long line leaves the canvas, the canvas is shifted (with the CSS properties
 * `translate` and `clip-path`), and it goes back when the field ends. The view of the drawing does
 * not change. The text field of `editTool` does the same on a page that has made a `textTool`.
 *
 * The field ends on Escape (not while an input method is composing), when it loses the focus,
 * when the canvas is pressed again (that press only ends it), on {@link Drawing.finishTool}, when
 * {@link Drawing.tool} is set to another tool, and when the drawing is destroyed. Then the text is
 * added as one undo step, with its box as `d` (measured with the font of the device) and its
 * place as `transform`. A text that is empty, or only spaces and line breaks, is not added. The
 * focus goes back to where it was before the field opened, when the field still had it.
 *
 * With `sizeByDrag`, a drag in any direction shows a frame with a sample of the text as large as it
 * will be, and the release opens the field there. What counts is what is seen: on a drawing zoomed
 * in, the same drag makes a smaller text. A flat drag (less than 12 CSS pixels high) takes `size`,
 * and a pointer that moves less than 4 CSS pixels (a finger 8) is a press.
 *
 * {@link editTool} edits the words of a text again: double click or double tap it.
 *
 * @param options The options of the tool (see {@link TextToolOptions}). All of them are optional.
 * @returns A {@link Tool} to assign to {@link Drawing.tool}
 * @throws `TypeError` if `family` is not one of the three, or if an option has the wrong type
 * @throws `RangeError` if `size` is not a finite number greater than 0, or `fillStyle` is too long
 */
export declare function textTool(options?: TextToolOptions): Tool;

/**
 * The words the app shows and the screen readers read. `lang` picks the language, and `labels`
 * takes an object with only the words you want to change.
 *
 * @remarks
 * When authoring custom translations or overrides, type them as `Partial<Labels>` rather than
 * `Labels`: new keys may be added in future minor releases, and omitted keys automatically fall
 * back to the base dictionary chosen by `lang`.
 */
export interface Labels {
  /** The name of the group of tool buttons (the legend of the toolbar). */
  readonly tools: string;
  /** The name of the pen tool, and of a freehand line in the list of shapes. */
  readonly pen: string;
  /** The name of the line tool, and of a straight line in the list of shapes. */
  readonly line: string;
  /** The name of the text tool, of a text in the list of shapes, and of the field where a text is typed. */
  readonly text: string;
  /** The name of the rectangle tool. */
  readonly rect: string;
  /** The name of the ellipse tool, and of an ellipse in the list of shapes. */
  readonly ellipse: string;
  /** The name of the rounded rectangle tool. A rounded rectangle in the list of shapes is named `shapeRect`. */
  readonly roundRect: string;
  /** The name of the group of the shapes (the rectangle, the rounded rectangle and the ellipse): the caption of their button, the first half of what screen readers read on it, and the name of its ▾ button and menu. */
  readonly shapes: string;
  /** The name of the group of the erasers (the eraser and the part eraser): the caption of their button, also with one eraser only, the first half of what screen readers read on it, and the name of its ▾ button and menu. */
  readonly erasers: string;
  /** The name of the ▾ button of the toolbar that opens the menu of the tools that select, and of the menu. It is there when `tools` lists two or more of `select`, `move` and `edit`. */
  readonly selection: string;
  /** The name of the eraser, which removes every shape it touches. */
  readonly eraser: string;
  /** The name of the part eraser, which erases only the part of a line it touches. */
  readonly partEraser: string;
  /** The name of the select tool. */
  readonly select: string;
  /** The name of the move tool. */
  readonly move: string;
  /** The name of the edit tool, which moves the points of a shape. */
  readonly edit: string;
  /** The hint on an empty drawing. It is empty in both languages, and then no hint shows; give words to show one. */
  readonly drawHere: string;
  /** The name of the canvas, which screen readers read. */
  readonly drawing: string;
  /** The name of the button that shows the current color and width and opens the colors and the widths, and of what it opens. */
  readonly paint: string;
  /**
   * The short word on that button. A word that is not in `paint` gives way to `paint`, so that
   * voice control finds the button by the word on it.
   */
  readonly paintCaption: string;
  /**
   * No longer shown: while shapes are selected, the button of the colors opens their settings
   * itself. It stays so that `labels` that set it still type-check.
   */
  readonly moreStyles: string;
  /** The name of the toggle between line color and fill color in the palette. */
  readonly paintTarget: string;
  /** The name of the group of color swatches (the legend of the palette), and of the button beside the selected shapes that opens them. */
  readonly colors: string;
  /** The name of the group of width swatches (the legend of the widths). */
  readonly widths: string;
  /** The name of the color input that opens the color picker of the browser. */
  readonly customColor: string;
  /** The name of the slider that picks any line width. */
  readonly customLineWidth: string;
  /** The name of the group of the Undo and Redo buttons. */
  readonly history: string;
  /** The name of the undo button. */
  readonly undo: string;
  /** The name of the redo button. */
  readonly redo: string;
  /** The name of New page, the button that removes every shape. */
  readonly clear: string;
  /** What the notice under the canvas says after New page. Its button is named by `undo`. */
  readonly cleared: string;
  /** The name of the button that opens the file picker to put a picture in the drawing (and of its group). */
  readonly insertImage: string;
  /** The short word on that button. A word that is not in `insertImage` gives way to `insertImage`. */
  readonly insertImageCaption: string;
  /** What the notice under the canvas says when a picture could not be put in (a file that is not a picture, or one the browser cannot decode). */
  readonly imageFailed: string;
  /** What the notice under the canvas says at the start when the drawing saved under `storageKey` could not be read. */
  readonly openFailed: string;
  /** What the notice under the canvas says when the drawing could not be saved under `storageKey` (`localStorage` is full, the browser blocks it, or a saved drawing that cannot be read is kept there). */
  readonly saveFailed: string;
  /** What the notice under the canvas says when the Save menu or button could not make the file, or `onExport` threw or rejected. */
  readonly saveFileFailed: string;
  /** The name of the button beside a selected image that opens the panel to convert it into shapes, and the title of the panel. The button is not there with `trace: false`. */
  readonly convertToShapes: string;
  /** The short word on that button. A word that is not in `convertToShapes` gives way to `convertToShapes`. */
  readonly convertToShapesCaption: string;
  /** What the notice under the canvas says when the panel or the tracing could not be loaded. The next press of the button tries again. */
  readonly convertNotLoaded: string;
  /** The name of the button of the panel that puts the shapes in the place of the image. */
  readonly convert: string;
  /** The name of the choice of what the image becomes: line art, a cutout or a photo. */
  readonly traceMethod: string;
  /** The choice of areas and lines in the colors of the drawing (`"lineart"` of {@link traceImage}). */
  readonly traceLineart: string;
  /** The choice of the drawing without the paper, as images (`"cutout"`). */
  readonly traceCutout: string;
  /** The choice of areas that cover all of the image (`"photo"`). */
  readonly tracePhoto: string;
  /** The name of the slider for how many colors the shapes have. */
  readonly traceColors: string;
  /** Not shown any more: the slider says `colorCount` at 2 colors too. */
  readonly blackAndWhite: string;
  /** What that slider says. `{count}` is how many colors there can be. */
  readonly colorCount: string;
  /** The name of the slider for how fine the shapes follow the image. */
  readonly detail: string;
  /** What the panel says while the shapes are being made. */
  readonly converting: string;
  /** What the panel says once they are made. `{count}` is how many there are. */
  readonly shapeCount: string;
  /** What the panel says instead when they are images (a cutout). `{count}` is how many there are. */
  readonly imageCount: string;
  /** What the panel says when the image gives no shape. */
  readonly onlyBackground: string;
  /** The name of the group of download buttons. */
  readonly download: string;
  /** The short word on the Save button. A word that is not in `download` gives way to `download`. */
  readonly downloadCaption: string;
  /** The name of the button that copies the drawing to the clipboard as a PNG image. */
  readonly copyImage: string;
  /** The name of the button that opens the share sheet of the device with the drawing as a PNG file. */
  readonly share: string;
  /** What the notice under the canvas says when the image is on the clipboard. */
  readonly copied: string;
  /** What that notice says when the image could not be copied. */
  readonly copyFailed: string;
  /** What that notice says when the image could not be shared. */
  readonly shareFailed: string;
  /** The name of the button that downloads the drawing as an SVG file. */
  readonly downloadSvg: string;
  /** The name of the button that downloads the drawing as a PNG file. */
  readonly downloadPng: string;
  /** The title of the panel that asks how the SVG file is to be. Its button is `download`, and the name of its choice of motions `motion`. */
  readonly svgSettings: string;
  /** The SVG without the motions. */
  readonly svgMotionNone: string;
  /** The SVG in which each motion plays as often as it is set to. */
  readonly svgMotionAsSet: string;
  /** The SVG that starts again when it has ended. */
  readonly svgMotionAgain: string;
  /** The name of the choice between the colors for a light and a dark background. */
  readonly svgTheme: string;
  /** The colors for a light background. */
  readonly svgThemeLight: string;
  /** The colors for a dark background. */
  readonly svgThemeDark: string;
  /** Both, as the device of the person who sees the SVG says. */
  readonly svgThemeAuto: string;
  /** The name of the choice whether the SVG has the background. */
  readonly svgBackground: string;
  /** The SVG with the background. */
  readonly svgBackgroundOn: string;
  /** The SVG without the background. */
  readonly svgBackgroundOff: string;
  /** The name of the default color black. */
  readonly black: string;
  /** The name of the default color red. */
  readonly red: string;
  /** The name of the default color orange. */
  readonly orange: string;
  /** The name of the default color green. */
  readonly green: string;
  /** The name of the default color blue. */
  readonly blue: string;
  /** The name of the default width 2. */
  readonly thin: string;
  /** The name of the default width 5. */
  readonly medium: string;
  /** The name of the default width 12. */
  readonly thick: string;
  /** The title of the list of shapes. */
  readonly layers: string;
  /** The button under the list of shapes that opens the settings of the selected shapes, in an app that is narrow, or low and wide, and the name of the tabs of those settings. */
  readonly selectionSettings: string;
  /** The tab with the colors, the width, the opacity, the text, the dashes and the corners. The other tabs are {@link Labels.effects}, {@link Labels.motion}, {@link Labels.filter} and {@link Labels.positionTab}. */
  readonly styleTab: string;
  /** The tab with the position, the size, the points and the path data. */
  readonly positionTab: string;
  /**
   * The name of a shape in the list that is not a pen line, a line, a rectangle or an ellipse. When the list
   * has several shapes with the same name, they are numbered from the bottom: "Pen 1", "Pen 2".
   */
  readonly shape: string;
  /** The name of a rectangle, rounded or not, in the list (`pen` and `line` name the other kinds). */
  readonly shapeRect: string;
  /** The name of a picture in the list of shapes. */
  readonly image: string;
  /** The name of the button that closes the list of shapes when it opens as a sheet. */
  readonly close: string;
  /** The tooltip of the button that shows a hidden shape. */
  readonly show: string;
  /** The name of the button that hides a shape (pressed while the shape is hidden). */
  readonly hide: string;
  /** The name of the button that locks a shape (pressed while the shape is locked). */
  readonly lock: string;
  /** The tooltip of the button that unlocks a locked shape. */
  readonly unlock: string;
  /** The name of the button that removes a shape, and of the one that removes the selected shapes. */
  readonly delete: string;
  /** The name of the button that stays pressed while each press on the canvas adds a shape to the selected ones or takes it out. */
  readonly addToSelection: string;
  /** The name of the button that adds a copy of the selected shapes. */
  readonly duplicate: string;
  /** The name of the button that puts the selected shapes in one group, and of a selected group in the details. */
  readonly group: string;
  /** The name of the button that undoes the selected group. */
  readonly ungroup: string;
  /** The name of the button that opens the ways to line the selected shapes up, and of the panel with them. */
  readonly align: string;
  /** The name of the button that lines the selected shapes up at their left edges. */
  readonly alignLeft: string;
  /** The name of the button that puts the selected shapes in the middle, between left and right. */
  readonly alignCenter: string;
  /** The name of the button that lines the selected shapes up at their right edges. */
  readonly alignRight: string;
  /** The name of the button that lines the selected shapes up at their top edges. */
  readonly alignTop: string;
  /** The name of the button that puts the selected shapes in the middle, between top and bottom. */
  readonly alignMiddle: string;
  /** The name of the button that lines the selected shapes up at their bottom edges. */
  readonly alignBottom: string;
  /** The name of the button that makes the gaps between the selected shapes equal, from left to right. */
  readonly spaceHorizontally: string;
  /** The name of the button that makes the gaps between the selected shapes equal, from top to bottom. */
  readonly spaceVertically: string;
  /** The name of the button on the closed row of a group in the list of shapes, which shows the shapes in it. */
  readonly expand: string;
  /** The name of the button on the open row of a group in the list of shapes, which hides the shapes in it. */
  readonly collapse: string;
  /** The name of the group of buttons beside the selected shapes that act on them. */
  readonly selectionActions: string;
  /** What the list of shapes shows while there is no shape. */
  readonly noShapes: string;
  /**
   * What screen readers read after a shape moved in the list. `{name}` is the name it had,
   * `{position}` where it is now, counted from the top of the list, and `{count}` the number of shapes.
   */
  readonly moved: string;
  /**
   * The name of the group of the zoom buttons, and of the button that opens them, which has the
   * percentage after it ("Zoom 125%").
   */
  readonly zoom: string;
  /** The name of the button that zooms in. */
  readonly zoomIn: string;
  /** The name of the button that zooms out. */
  readonly zoomOut: string;
  /** The name of the button that puts the zoom back to 100%. */
  readonly resetZoom: string;
  /**
   * The name of the button that zooms and scrolls so that everything drawn is in view (the last
   * of the zoom buttons, in an app on an infinite canvas).
   */
  readonly fitAll: string;
  /** The title of the details while several shapes are selected. `{count}` is how many there are. */
  readonly shapesSelected: string;
  /**
   * What the width and the opacity of the details show while the selected shapes do not share the
   * value.
   */
  readonly mixed: string;
  /** The name of the line color of the selected shape, in the details under the list of shapes. */
  readonly lineColor: string;
  /** The name of the fill color of the selected shape. */
  readonly fill: string;
  /** The name of the box that takes the line or the fill away. */
  readonly none: string;
  /** The name of the line width of the selected shape. */
  readonly width: string;
  /** The name of the opacity slider of the selected shape. */
  readonly opacity: string;
  /** The name of the button beside the selected shape that shows its points on the canvas, and stays pressed while they show. */
  readonly shapePoints: string;
  /** The name of the button that is beside a group with a `"morph"`, and beside each of its two shapes, in place of `shapePoints`: it shows the points of the form the motion starts from, and stays pressed while they show. */
  readonly morphBefore: string;
  /** As `morphBefore`, for the form the motion turns into. */
  readonly morphAfter: string;
  /** The name of the button beside the selected text that opens the field where its words are typed. */
  readonly editText: string;
  /** The name of the field for the size of the selected text, of the button for it on the bar of the selected shapes, and of the buttons beside the field where a text is typed. */
  readonly textSize: string;
  /** The name of the button that makes the text smaller, while it is typed or selected. */
  readonly smallerText: string;
  /** The name of the button that makes the text larger, while it is typed or selected. */
  readonly largerText: string;
  /** The name of the menu of the font of the selected text. */
  readonly font: string;
  /** The font of the menu `font`: the sans-serif fonts of the device. */
  readonly fontSansSerif: string;
  /** The font of the menu `font`: the serif fonts of the device. */
  readonly fontSerif: string;
  /** The font of the menu `font`: the monospace fonts of the device. */
  readonly fontMonospace: string;
  /** What says that the last line or fill of the selected shape cannot be taken away. */
  readonly needStrokeOrFill: string;
  /** The summary of the closed details that hold the dash, the line ends and corners, and the fill rule. */
  readonly styleDetails: string;
  /** The name of the dash pattern of the selected shape. */
  readonly dash: string;
  /** The dash preset with no gaps. */
  readonly dashSolid: string;
  /** The dash preset of long dashes. */
  readonly dashDashed: string;
  /** The dash preset of dots. */
  readonly dashDotted: string;
  /** The dash preset that alternates a dash and a dot. */
  readonly dashDot: string;
  /** The dash preset for numbers typed by hand. */
  readonly dashCustom: string;
  /** The name of the field for where the dash pattern starts. */
  readonly dashOffset: string;
  /** What says that the typed dash pattern is not a list of numbers of 0 or more. */
  readonly invalidDash: string;
  /** The name of the shape of the ends of a line. */
  readonly lineCap: string;
  /** The line cap that ends exactly at the end point. */
  readonly capButt: string;
  /** The line cap with a half circle at the end. */
  readonly capRound: string;
  /** The line cap that goes half the width past the end point. */
  readonly capSquare: string;
  /** The name of the shape of the corners of a line. */
  readonly lineJoin: string;
  /** The corner that ends in a point. */
  readonly joinMiter: string;
  /** The corner that is rounded. */
  readonly joinRound: string;
  /** The corner that is cut flat. */
  readonly joinBevel: string;
  /** The name of the limit on how long a sharp corner can get. */
  readonly miterLimit: string;
  /** The name of the rule that decides which parts of a crossing path are filled. */
  readonly fillRule: string;
  /** The fill rule that fills everything inside the path. */
  readonly fillNonzero: string;
  /** The fill rule that leaves a hole where the path crosses itself. */
  readonly fillEvenodd: string;
  /** The title of the section with the shadow, the blur and the colors of an image, and the name of the button beside the selected shapes that opens it. */
  readonly effects: string;
  /** The name of the shadow of the selected shape, and of the field of its color. */
  readonly shadow: string;
  /** The name of the box that gives the shape a shadow. */
  readonly shadowOn: string;
  /** The name of the slider for how soft the shape is, and of the one for its shadow. */
  readonly blur: string;
  /** The name of the slider for how gray the selected image is. */
  readonly grayscale: string;
  /** The name of the slider for how brown the selected image is, as an old photo. */
  readonly sepia: string;
  /** The name of the slider for how bright the selected image is. */
  readonly brightness: string;
  /** The name of the slider for the contrast of the selected image. */
  readonly contrast: string;
  /** The name of the button that takes every effect of the selected shapes away. */
  readonly resetEffects: string;
  /** The name of the button that lets the motions of the drawing play while they are stopped, and the word on it. The button is there with `animate`. */
  readonly play: string;
  /** The name of that button while the motions play, as they do from the start: it stops them. */
  readonly stop: string;
  /** The title of the part of the details with the motion of the selected shape or group, the name of the button beside it that opens it, and the name of the group of the Play button. */
  readonly motion: string;
  /** The name of the choice of how the shape moves. {@link Labels.none} is its first choice. */
  readonly motionKind: string;
  /** The choice of a motion that moves the shape (`"move"` of {@link ShapeMotion}). */
  readonly motionMove: string;
  /** The choice of a motion that turns the shape (`"rotate"`). */
  readonly motionRotate: string;
  /** The choice of a motion that makes the shape larger or smaller (`"scale"`). */
  readonly motionScale: string;
  /** The choice of a motion that fades the shape in or out (`"fade"`), and the name of the choice between the two. */
  readonly motionFade: string;
  /** The choice of a motion that hides the shape and shows it again (`"blink"`). */
  readonly motionBlink: string;
  /** The choice of a motion that draws the shape as if by a pen, or takes it away so (`"draw"`), and the name of the choice between the two. */
  readonly motionDraw: string;
  /** The kind of a motion that turns the shape into another form (`"morph"`). It can be chosen only for a group of two shapes, and for a shape that has one. */
  readonly motionMorph: string;
  /** The name of the button that works for two selected shapes: it makes a group of them with a `"morph"`. */
  readonly makeMorph: string;
  /** The name of the button that is there for a shape alone with a `"morph"`: it makes a shape of the other form, and a group of the two with the morph. */
  readonly splitMorph: string;
  /** The name of the choice of the order in which the shapes of a group are drawn (`order` of `"draw"`). */
  readonly drawOrder: string;
  /** The choice that draws the shapes of a group one after the other (`"sequence"`). */
  readonly drawInSequence: string;
  /** The choice that draws the shapes of a group at the same time (`"together"`). */
  readonly drawTogether: string;
  /** The name of the field for how many times the shape turns. */
  readonly motionTurns: string;
  /** The name of the field for how many times as large the shape gets. */
  readonly motionTimes: string;
  /** The choice that makes the shape appear, of a fade and of `"draw"`. */
  readonly fadeIn: string;
  /** The choice that makes the shape disappear, of a fade and of `"draw"`. */
  readonly fadeOut: string;
  /** The choice that makes the shape appear, stay and disappear, of a fade and of `"draw"` (`"in-out"`). */
  readonly fadeInOut: string;
  /** The name of the field for how long the motion takes, in seconds. */
  readonly motionDuration: string;
  /** The name of the field for how long the motion waits before it starts, in seconds. */
  readonly motionDelay: string;
  /** The name of the field for how long a shape that appears and disappears stays in between, in seconds. */
  readonly motionStay: string;
  /** The name of the choice of how the pace of the motion changes (`easing` of {@link ShapeMotion}). */
  readonly motionEasing: string;
  /** The choice of an even pace (`"linear"`). */
  readonly easeLinear: string;
  /** The choice of a motion that starts slowly (`"ease-in"`). */
  readonly easeIn: string;
  /** The choice of a motion that ends slowly (`"ease-out"`). */
  readonly easeOut: string;
  /** The choice of a motion that starts and ends slowly (`"ease-in-out"`). */
  readonly easeInOut: string;
  /** The name of the choice of how often the motion is played. */
  readonly motionRepeat: string;
  /** The choice of a motion that is played once (`"once"`). */
  readonly repeatOnce: string;
  /** The choice of a motion that starts again and again (`"loop"`). */
  readonly repeatLoop: string;
  /** The choice of a motion that goes there and back (`"alternate"`). */
  readonly repeatAlternate: string;
  /** The name of the button that plays the motion of the selected shape or group once. */
  readonly previewMotion: string;
  /** The name of the button that takes the motion of the selected shape or group away. */
  readonly removeMotion: string;
  /** The title of the part of the details with the filter of the selected shape or group ({@link ShapeFilter}), and the name of its tab in the settings of a narrow app. It is there with `animate`. */
  readonly filter: string;
  /** The choice of a filter that breaks the picture up in bands (`"glitch"`). */
  readonly filterGlitch: string;
  /** The choice of a filter that puts the picture in squares (`"mosaic"`). */
  readonly filterMosaic: string;
  /** The name of the field for how strong the filter is (`amount`). */
  readonly filterAmount: string;
  /** The name of the choice of how the strength changes (`to`). */
  readonly filterChange: string;
  /** The choice of a strength that stays the same (without a `to`). */
  readonly filterSteady: string;
  /** The choice of a filter that gets weaker, until the shape is as it is (`"in"`). */
  readonly filterWeaker: string;
  /** The choice of a filter that gets stronger (`"out"`). */
  readonly filterStronger: string;
  /** The name of the field for how long the shape is as it is, between a filter that gets weaker and then stronger again, in seconds. */
  readonly filterStay: string;
  /** The name of the button that takes the filter of the selected shape or group away. */
  readonly removeFilter: string;
  /** The title of the section with the position and the size of the selected shape. */
  readonly positionAndSize: string;
  /** The name of the button that keeps the width and the height in proportion. */
  readonly lockAspect: string;
  /** The name of the field for how far the selected shape is turned, in degrees. */
  readonly angle: string;
  /** The name of the field for how round the corners of a rectangle are. */
  readonly cornerRadius: string;
  /** The title of the list of the points (and control points) of the selected shape. */
  readonly points: string;
  /** The name of the button that closes an open path with a line from its end to its start. */
  readonly closePath: string;
  /** The name of the button that opens a closed path. */
  readonly openPath: string;
  /** The name of the button that shows the points of the shape on the canvas, to drag them there. */
  readonly editPoints: string;
  /** The name of the button that lists all points of a long path. `{count}` is how many there are. */
  readonly showAllPoints: string;
  /** The name of the SVG path data of the selected shape. */
  readonly pathData: string;
  /** The name of the button that gives the shape the path data that was typed. */
  readonly apply: string;
  /** The name of the button that puts the path data of the shape back in the field. */
  readonly revert: string;
  /** What a color field says when its text is not a CSS color. */
  readonly notAColor: string;
  /** The name of the line under the swatches that shows the code of the color, and unfolds its sliders and numbers. */
  readonly colorDetails: string;
  /** The name of the slider of the opacity of a color. */
  readonly colorAlpha: string;
  /** The name of the list that picks how a color is typed: HEX, RGB or HSL. */
  readonly colorFormat: string;
  /** The name of the group of the colors that were picked last. */
  readonly recentColors: string;
  /**
   * What the path data field says when the text is not path data. `{at}` is the number of the
   * character where it goes wrong, counted from 1, and `{reason}` what is wrong there.
   */
  readonly invalidPath: string;
  /** The button of {@link openDrawingAppDialog} that closes the dialog with the drawing. */
  readonly done: string;
  /** The button of {@link openDrawingAppDialog} that closes the dialog without the drawing. */
  readonly cancel: string;
  /** What {@link openDrawingAppDialog} asks before it closes without a drawing that changed. */
  readonly discardQuestion: string;
  /** The answer to `discardQuestion` that goes back to the drawing. */
  readonly keepDrawing: string;
  /** The answer to `discardQuestion` that closes the dialog without the drawing. */
  readonly discard: string;
}
/**
 * The name of a tool that comes with the app. An app without `tools` has the first nine, in this
 * order; `"move"` and `"edit"` are the two halves of `"select"`, for an app that names them.
 *
 * @remarks
 * - `"pen"`: a freehand line ({@link penTool}).
 * - `"line"`: a line of straight pieces ({@link polylineTool}).
 * - `"text"`: a text where the canvas is pressed, or as high as a drag ({@link textTool} with
 *   `sizeByDrag`). A press takes the size that was used last. Two buttons beside the text field make
 *   the text smaller and larger while it is typed, and so does Size beside the selected texts. The
 *   details of the shape (under the list of shapes) set its size as a number, and its font.
 * - `"rect"`, `"roundRect"` and `"ellipse"`: the three shapes of {@link shapeTool}.
 * - `"eraser"` and `"partEraser"`: {@link eraserTool} without and with `part: true`.
 * - `"select"`: {@link moveTool} and {@link editTool} in one tool. A press selects a whole shape, a
 *   drag from a blank place selects every shape it touches, and Shift adds a shape or takes it out;
 *   the shapes are moved together, and the four corners resize them in proportion, the round
 *   handle above them rotates them (with Shift, in steps of 15 degrees). A double press
 *   on a shape shows its points (the two ends of a straight line, or the 8 handles and the radius of
 *   a rectangle, a rounded rectangle and an ellipse), or opens the text field of a text; an image
 *   has neither. While the points show, a double press on a point removes it and one on the line
 *   adds one, and two fingers zoom the view instead of resizing the shape. A press on a blank
 *   place goes back to the whole shape, and one more clears the selection.
 * - `"move"` and `"edit"`: {@link moveTool} and {@link editTool}, each as a tool of its own.
 *
 * `"line"` draws a line of straight pieces: press and release for the first piece, then each
 * release adds a point to the end of the same line, one point for each Undo. The line ends with a
 * double press at its last point, with Enter or Escape, or when it is let go at its first point (it
 * is closed, with three points or more); the next press starts a new line, as does switching to
 * another tool and back. In the list of shapes it is named Line. To draw one separate line per
 * drag, add a custom {@link AppTool} with `make: () => lineTool()`.
 */
export type ToolName =
  | "pen"
  | "line"
  | "text"
  | "rect"
  | "roundRect"
  | "ellipse"
  | "eraser"
  | "partEraser"
  | "select"
  | "move"
  | "edit";
/**
 * A tool of the toolbar, as {@link DrawingAppOptions.tools} takes it.
 *
 * @remarks
 * - With the `id` of a built-in tool ({@link ToolName}: `"pen"`, `"eraser"`, …), every other field
 *   is optional and overrides that tool's defaults:
 *   `{ id: "eraser", make: () => eraserTool({ radius: 30 }) }`.
 * - With an `id` of its own, it adds a custom button on the toolbar and requires `paints`,
 *   `selects`, `icon`, `label` and `make` (missing fields are a compile-time error and throw a
 *   `TypeError` at runtime).
 *
 * `icon` may be an SVG string (inserted as HTML, so it must not come from untrusted users) or a
 * factory `() => SVGElement` (recommended under Strict Trusted Types CSP). The built-in icons are
 * created with `document.createElementNS`, so the default app works under Strict Trusted Types
 * (`require-trusted-types-for 'script'`).
 *
 * `make` gets `reach(event)`: 16 for a finger, 8 for a mouse or a pen. The app calls it when the
 * tool is picked. The color and the width the user picks are {@link Drawing.color} and
 * {@link Drawing.lineWidth}, and {@link penTool}, {@link lineTool}, {@link polylineTool} and
 * {@link shapeTool} draw with them unless you give them a `strokeStyle` or a `lineWidth`;
 * {@link textTool} writes in {@link Drawing.color} unless you give it a `fillStyle`.
 *
 * `make` is for customizing the options of the eight built-in tool functions ({@link penTool},
 * {@link lineTool}, {@link polylineTool}, {@link shapeTool}, {@link textTool}, {@link eraserTool},
 * {@link moveTool} and {@link editTool}), because {@link Tool} is opaque. If you need pointer behavior of your own,
 * such as pressure-sensitive variable-width ink, use {@link draw} instead of the app.
 *
 * A name that is not a tool, two tools with the same id, an empty list, or a new tool without
 * `paints`, `selects`, `icon`, `label` or `make` throws a `TypeError` that names the tools there
 * are.
 */
export type AppTool =
  | {
      /** The name of a built-in tool to override. */
      readonly id: ToolName;
      /** True if the tool uses the color and the width. A color picked while a tool that does not paint is on switches to the first tool that paints. */
      readonly paints?: boolean;
      /** True if the tool shows the selected shape. Switching to a tool that does not clears the selection. */
      readonly selects?: boolean;
      /** The 24×24 SVG icon drawn with `currentColor`, as an SVG string or a factory returning an `SVGElement`. */
      readonly icon?: string | (() => SVGElement);
      /** A key of {@link Labels}, or the text itself. */
      readonly label?: string;
      /** The keyboard shortcut, such as `"p"` or `"shift+e"`. */
      readonly key?: string;
      /**
       * Tools with the same `group` share one slot of the toolbar (`"shapes"`, `"erasers"`,
       * `"selection"`). `group: undefined` on a built-in tool gives it a button of its own again.
       */
      readonly group?: string;
      /**
       * Makes the path2draw tool when the tool is picked. `reach(event)` is how far from the
       * pointer a shape is hit: 16 for a finger, 8 for a mouse or a pen.
       *
       * @param context What the app gives the tool: `reach`.
       * @returns The tool to use while this tool is picked.
       */
      make?(context: {
        /**
         * How far from the pointer a shape is hit for this press: 16 for a finger, 8 for a mouse
         * or a pen
         * @param event The pointer event of the press
         * @returns The distance
         */
        readonly reach: (event: PointerEvent) => number;
      }): Tool;
    }
  | {
      /** A unique name for the custom tool, such as `"marker"`. */
      readonly id: string & {};
      /** True if the tool uses the color and the width. A color picked while a tool that does not paint is on switches to the first tool that paints. */
      readonly paints: boolean;
      /** True if the tool shows the selected shape. Switching to a tool that does not clears the selection. */
      readonly selects: boolean;
      /** The 24×24 SVG icon drawn with `currentColor`, as an SVG string or a factory returning an `SVGElement`. */
      readonly icon: string | (() => SVGElement);
      /** A key of {@link Labels}, or the text itself. */
      readonly label: string;
      /** The keyboard shortcut, such as `"m"` or `"shift+m"`. */
      readonly key?: string;
      /** Tools with the same `group` share one slot of the toolbar. */
      readonly group?: string;
      /**
       * Makes the path2draw tool when the tool is picked. `reach(event)` is how far from the
       * pointer a shape is hit: 16 for a finger, 8 for a mouse or a pen.
       *
       * @param context What the app gives the tool: `reach`.
       * @returns The tool to use while this tool is picked.
       */
      make(context: {
        /**
         * How far from the pointer a shape is hit for this press: 16 for a finger, 8 for a mouse
         * or a pen
         * @param event The pointer event of the press
         * @returns The distance
         */
        readonly reach: (event: PointerEvent) => number;
      }): Tool;
    };
/**
 * A file of the drawing, made by the Download control (SVG or PNG) of {@link mountDrawingApp}.
 */
export interface ExportedFile {
  /** Which format was exported. */
  readonly format: "svg" | "png";
  /**
   * The file: an SVG of the lines with the coordinates rounded to 2 digits (one that moves, with
   * `animate` of {@link DrawingAppOptions} and a shape that has a motion), or a PNG of twice the
   * pixels of the drawing (fewer for a very large drawing: see {@link Drawing.toBlob}). With a
   * `backgroundImage`, the PNG is `background`, white, the picture and the lines as the canvas
   * stacks them, one pixel per drawing unit.
   */
  readonly blob: Blob;
  /** Its name with the extension, such as `"drawing.png"`. */
  readonly fileName: string;
}
/**
 * The options of {@link mountDrawingApp}. Every part is on by default, and every option is optional.
 *
 * @remarks
 * Selection. The select tool and the list of shapes select one shape or several (see
 * {@link ToolName}). What the toolbar (color, fill, width) and the keys do to the selected shape,
 * they do to every selected shape, as one step of Undo. While something is selected with `select`,
 * `move` or `edit`, a bar beside it (above it, or where there is room)
 * has buttons for it. They are the same for one shape and for several: one that does not work for
 * as many as are selected is there, but disabled. Color, which is there unless only images are selected, opens the panel of the
 * colors and the widths next to the bar, at the fill of a shape that has one and at the line of
 * one that has none; the panel ends with a button that goes on to the details of the shape (with
 * `paintPopover: false` or `colors: false` there is no Color in the bar). With `select` and one
 * shape selected, Points shows the points of the shape, as a second press on it does, and stays
 * pressed until another press or Escape goes back to the whole shape; for a text, Edit text opens
 * the field where its words are typed. Neither is there for an image,
 * and both are disabled for a group or several shapes. For a group with a `"morph"`, and for one of
 * its two shapes, there are two buttons in place of Points: Edit before shows the points of the form
 * the motion starts from, and Edit after those of the form it turns into. The group and its motion
 * stay as they are, and a second press on the button selects the group again.
 * Effects, for any selection, opens the list of shapes and the details under it, unfolds their part
 * **Effects** and puts the focus on its first control; closing them brings the focus back to the
 * button. It is not there with `layers: false` or `inspector: false`. With `animate`, Motion, for
 * one selected shape, text, image or group, or two shapes that can be a morph, does the same with the part **Motion**. In an app that is
 * narrow, or low and wide, they open a sheet with only those settings, and tabs for the others (see
 * the layout below); the bar is out of sight while that sheet is open.
 * Select more, which `edit` does not have, stays pressed: while it is on, a
 * press adds a shape to the selection or takes it out, as with Shift, a press on a blank place
 * keeps the selection, and a drag from there adds the shapes it touches. It goes off when nothing
 * is selected, with another tool, and when the points of a shape show. Align, with two or more
 * shapes or groups selected, opens a small panel with the eight ways of {@link alignShapes}; the two
 * for equal gaps need three. The panel stays open, so that one can follow another, until Escape or
 * a press outside it. Group, with two or more
 * shapes or groups selected, puts them in one group ({@link Drawing.group}); with one group
 * selected, the same button is Ungroup ({@link Drawing.ungroup}). A group with only one shape that
 * can be selected counts as that shape. The hidden and locked shapes of a selected group are moved,
 * resized, copied and removed with it. The details show the group under the name Group. Duplicate
 * adds a copy of the selected shapes 16px to the right and down, on the other side where the paper
 * ends, and selects the copies. Delete removes the selected shapes.
 *
 * Keys. By default they are heard while the focus is in the app, so the keys of the rest of the
 * page stay as they are; the app takes the focus when you start drawing. `shortcuts: "window"` hears
 * them on the whole page. `Ctrl` below is `Cmd` on a Mac.
 *
 * - Ctrl + Z: Undo. Ctrl + Shift + Z, Ctrl + Y: Redo.
 * - Delete, Backspace: remove the selected shapes, as one step of Undo.
 * - Ctrl + D: duplicate the selected shapes, as the button does. With nothing selected the browser
 *   keeps the key.
 * - Ctrl + G: group the selected shapes. Ctrl + Shift + G: ungroup them. With nothing selected the
 *   browser keeps both keys.
 * - Ctrl + A: select every shape that can be selected, with the select tool (with `move` in an app
 *   that has it, and nothing in an app without either).
 * - Escape: stop the motions that play; with none, end the line being drawn; with none, go back
 *   from the points of a shape to the whole shape; from a part of a group, select the next group around it; then clear the selection, close
 *   the sheet of shapes or, in a dialog, cancel.
 * - Enter (on the canvas or the page): end the line being drawn; with the select tool, show the
 *   points of the one selected shape, or open the text field of a text.
 * - P, L, T, R, Shift + R, O: Pen, Line, Text, Rectangle, Rounded rectangle, Circle. E, Shift + E,
 *   V, A: Erase whole lines, Erase where you rub, Select, and Select with the points of the one
 *   selected shape (as Enter does). In an app with `move` and `edit`, V and A are their keys. The
 *   keys of the tools change the face of a slot as well.
 * - While the canvas is pressed with the select tool, Escape, Enter and A do nothing.
 * - `+` or `=`, `-`, `0`: zoom in, zoom out (1.25 times each), back to 100% with the paper where
 *   it started.
 * - `]`, `[`: the selected shapes 1.1 times bigger, smaller (together, around the center of the
 *   selection). Each press is one step of Undo.
 * - Arrow keys (Shift: 10 times as far): the selected shapes move 1 unit (on an infinite canvas,
 *   about 1 pixel of the view, in a power of two of units), as one step of Undo;
 *   with nothing selected, the view scrolls 50px while it is zoomed in or the paper is bigger
 *   than the room (otherwise the page scrolls). They stop at the edges of the paper. An infinite
 *   canvas has no edges: the view scrolls any distance.
 * - PageUp, PageDown, Home, End: scroll vertically while the app shows part of a long or big
 *   drawing (see `fit` and `scrollBeyond`), as far as the top and the bottom of the paper. On an
 *   infinite canvas, PageUp and PageDown scroll 90% of the view up and down without end, and Home
 *   goes back to where the drawing starts (End does nothing).
 *
 * The keys do nothing while a text field, a select or an editable element has the focus, and
 * while {@link DrawingApp.disabled} is true. The arrow keys and Enter work while the focus is on
 * the canvas, the app or the page, not on a button or in the list of shapes (Enter on a button
 * still presses it). Escape ends a line that is being drawn wherever the focus is. Without a tool
 * that selects, Delete and Escape do nothing for a selection; without `undo`, Ctrl + Z does nothing;
 * `zoom: false` leaves out `+`, `-` and `0`. In the list of shapes, ↑ and ↓ move the focus,
 * Alt + ↑ and Alt + ↓ move the shape, Enter and Space select it (with Shift, the rows from the
 * last pressed one to it; with Ctrl, it is added to the selection or taken out), Delete removes
 * it, H hides it and L locks it. In the path data of the selected shape, Ctrl + Enter applies it
 * and Escape puts it back.
 *
 * Theming and CSS contract. The app's styles live in the cascade layer `@layer path2draw-ui`, so
 * any unlayered page CSS, or custom properties set on the container, override them cleanly. These
 * 30 custom properties are the supported styling contract. Set none, and the app is as it comes;
 * set the first group for a look, and the others only for what the first group does not reach.
 *
 * The colors (defaults light / dark):
 *
 * - `--p2d-bg`: the app backdrop (`#f1f3f5` / `#15171a`).
 * - `--p2d-surface`: panels, popovers and buttons (`#ffffff` / `#22262b`).
 * - `--p2d-fg`: primary text and icons (`#1f2328` / `#e6e8eb`).
 * - `--p2d-muted`: secondary text and hints (`#59636e` / `#a3acb5`).
 * - `--p2d-border`: borders and dividers (`#7d8590` / `#6e7781`).
 * - `--p2d-accent`: the active tool, focus rings and accents (`#1971c2` / `#4dabf7`).
 * - `--p2d-accent-fg`: the foreground on `--p2d-accent` (`#ffffff` / `#0b1d2e`).
 * - `--p2d-danger`: an error in a field (`#cf222e` / `#ff8182`).
 *
 * The sizes:
 *
 * - `--p2d-radius`: the corner radius (`10px`). The smaller and larger corners follow it (0.4,
 *   0.6 and 1.4 times), so `0px` makes every corner square.
 * - `--p2d-space`: the unit of all spacing (`4px`). The padding of the parts and the room between
 *   them are 0.5, 1, 2, 3, 4 or 6 times it.
 * - `--p2d-gap`: the spacing between controls alone (the value of `--p2d-space`).
 * - `--p2d-target`: the minimum size of an interactive control (`32px`, `44px` on a coarse
 *   pointer).
 * - `--p2d-text`: the size of the text of a control (`0.8125rem`, which is 13px). Captions and
 *   headings follow it, and no text is smaller than it or than 11px, whichever is smaller.
 * - `--p2d-weight`: the weight of the words that are bold (`600`).
 * - `--p2d-icon`: the size of an icon (`22px`).
 * - `--p2d-shadow`: how strong the shadows of the floating parts are, as a number (`1`; `0` for
 *   none, `2` for twice as dark).
 * - `--p2d-font`: the UI font family (`system-ui, sans-serif`).
 *
 * The motion. The app does not move for those who asked their device for less motion
 * (`prefers-reduced-motion`), whatever these say:
 *
 * - `--p2d-motion`: how long all the motion of the app takes, as a number (`1`; `0` for none, `2`
 *   for twice as slow). It multiplies the two times below.
 * - `--p2d-duration-fast`: the time a control takes to go to its new colors under the pointer, when
 *   it is pressed and when it is chosen (`100ms`).
 * - `--p2d-duration-medium`: the time a menu or a panel takes to come in, and the mark of the
 *   chosen tool to slide to the new tool (`160ms`).
 * - `--p2d-ease`: how the motion eases, as a CSS easing function (`ease-out`; `linear`, or a
 *   `cubic-bezier()` of your own).
 *
 * The states and the quiet surfaces. Each one comes from the colors above when it is not set, so
 * a look that sets `--p2d-accent` and `--p2d-fg` needs none of them; set one for a color of your
 * own design system:
 *
 * - `--p2d-hover`: the background of a control under the pointer (`--p2d-fg` at 8% over
 *   `--p2d-surface`).
 * - `--p2d-pressed`: the background of a control while it is pressed (`--p2d-fg` at 16% over
 *   `--p2d-surface`).
 * - `--p2d-tint`: the background of what is chosen: the tool, the layer, the line of a menu
 *   (`--p2d-accent` at 18% over `--p2d-surface`).
 * - `--p2d-focus`: the color of the ring around the control that has the focus (the value of
 *   `--p2d-accent`).
 * - `--p2d-disabled`: the opacity of a control that cannot be pressed, as a number (`0.45`).
 * - `--p2d-divider`: the thin lines between the parts and around the floating ones (`--p2d-fg`
 *   at 14%).
 * - `--p2d-desk`: the room around the paper (`--p2d-fg` at 7% over `--p2d-bg`).
 * - `--p2d-scrim`: what dims the drawing behind the list of shapes on a narrow screen
 *   (`rgb(0 0 0 / 40%)`).
 * - `--p2d-row-actions`: with a mouse, a layer shows its buttons (hide, lock, delete) only under
 *   the pointer, with the focus and when it is chosen. This is their opacity at other times, as a
 *   number (`0`; `1` keeps them in sight on every row).
 *
 * Set a few of them together for another look: `--p2d-target: 28px; --p2d-space: 3px;
 * --p2d-text: 0.75rem; --p2d-icon: 18px; --p2d-radius: 6px` is a compact app,
 * `--p2d-radius: 0px; --p2d-shadow: 0` a flat one, and `--p2d-duration-medium: 240ms; --p2d-ease:
 * cubic-bezier(0.2, 0, 0, 1)` a calmer one. Keep `--p2d-target` at 44px or more where fingers
 * press, and check the contrast of the text when you set a state color yourself: the app does not.
 *
 * Internal class names (`.p2d-*`) and internal variables (`--_p2d-*`) are implementation details
 * and may change in any release. The app puts its CSS into the document (or the shadow root) of
 * the container once, as a constructed style sheet, or as a `<style>` element in a browser without
 * them (Safari before 16.4). A Content Security Policy of `style-src 'self'` does not stop the
 * constructed style sheet; only the `<style>` element of an older Safari needs
 * `style-src 'unsafe-inline'`.
 */
export interface DrawingAppOptions {
  /**
   * The tools, in the order of the toolbar: the names of the tools that come with the app,
   * a name with some fields changed (`{ id: "eraser", make }`), or a whole tool with an id of its
   * own. The default is every {@link ToolName} but `"move"` and `"edit"`, which `"select"` does in
   * one. A name that is not a tool, two tools with the same id, no tool, or a new tool that misses
   * a field throws a TypeError.
   *
   * @remarks
   * The toolbar has six buttons for the nine tools, because tools that do the same kind of thing
   * share one slot: `"rect"`, `"roundRect"` and `"ellipse"` (the group `"shapes"`), `"eraser"` and
   * `"partEraser"` (`"erasers"`), and `"select"`, `"move"` and `"edit"` (`"selection"`) where
   * `tools` lists more than one of them. A slot shows the tool
   * picked last (the first at the start; it is not saved). A press of a mouse or a finger on it picks
   * that tool and opens a menu of its tools, each with its icon and its name; another press closes
   * it, and so does the start of a line. The arrow keys and the shortcuts pick a tool without
   * opening the menu: for the keyboard and screen readers the ▾ on the corner of the slot is a
   * button, which opens it (ArrowDown does too). In the menu the arrow keys, Home and End move,
   * Enter or a click picks, and Escape closes it. The button of the shapes and
   * of the erasers is captioned with the name of the group ("Shapes", "Eraser"), its icon shows the
   * tool picked, and screen readers read both ("Shapes: Circle"); the eraser is captioned so also
   * when it is the only one. With only one tool of a group in `tools` it is an ordinary button,
   * with no ▾, and
   * `{ id: "partEraser", group: undefined }` gives a tool a button of its own again.
   * A tool of your own joins a slot with the `group` field of its {@link AppTool}; the ▾ button is
   * named by the group, a key of {@link Labels} (`"shapes"`, `"erasers"`, `"selection"`) or the
   * text itself. When nothing is left in the bar on top, the bar goes too.
   */
  tools?: readonly (ToolName | AppTool)[];
  /** The colors to pick from: a CSS color such as `"#e03131"`, or a color with the name that screen readers read and tooltips show (`{ value, label }`). The default is black, red, orange, green and blue. False leaves them out: lines are drawn in `color`. */
  colors?:
    | readonly (
        | string
        | {
            /** The color, a CSS color such as `"#e03131"`. */
            readonly value: string;
            /** The name of the color, which screen readers read and tooltips show. */
            readonly label: string;
          }
      )[]
    | false;
  /**
   * False leaves out the swatch with a rainbow ring after the colors, which opens the color
   * picker of the browser so that any color can be picked, and the folded details of a color (its
   * opacity, HEX, RGB and HSL, and the recent colors) in the panel and in the details of the
   * selected shape. The default is true; with `colors: false` there is no swatch.
   *
   * @remarks
   * While the picker is open, the next line follows the color under the pointer; a selected shape
   * is recolored once, when the picker gives its color (one step of Undo). The swatch shows the
   * color picked last, and is marked while that color is in use. Use `false` for an app that must
   * keep to its own colors.
   *
   * The folded **Color details** part (a `<details>`, so it needs no second popover and works in a
   * Shadow DOM or a browser without the Popover API) has the same four parts for the line and fill
   * colors of the panel and of the selected shape:
   *
   * - An opacity slider (0 to 100%, in steps of 1). A color that is not opaque is written as
   *   `rgba(r, g, b, a)` (and one that is opaque as `#rrggbb`), so the canvas, the SVG and the PNG
   *   show the same color. The swatches show it over a checkerboard. Pick a new color with the
   *   color picker and the opacity stays.
   * - A choice of HEX, RGB and HSL: HEX is a text field (`#rrggbb`, `#rrggbbaa` or any CSS color;
   *   a wrong one says "Not a color" and changes nothing), RGB is three numbers 0 to 255 and HSL
   *   is a hue 0 to 360 and a saturation and a lightness 0 to 100.
   * - The recent colors: the last six colors picked that are not in `colors`, the newest first,
   *   one press puts one on the line. They are kept as long as the app, and are the same in the
   *   panel and in the details of the shape.
   *
   * While nothing is selected, the next line follows the slider and the numbers as they move; a
   * selected shape gets the color once, when the slider is let go or a number is committed (one
   * step of Undo).
   */
  customColor?: boolean;
  /** The line widths to pick from. The default is 2, 5 and 12. False leaves them out: lines are drawn `lineWidth` wide. */
  lineWidths?:
    | readonly (
        | number
        | {
            /** The line width, in drawing units. */
            readonly value: number;
            /** The name of the width. */
            readonly label: string;
          }
      )[]
    | false;
  /**
   * False leaves out the slider under the widths, which picks any width from 1 to 40 (or up to
   * twice the widest of `lineWidths`, if that is more). The default is true; with
   * `lineWidths: false` there is none.
   *
   * @remarks
   * The slider goes in steps of 1, with a line of that width and its number beside it. While it
   * moves, the next line follows it; a selected shape gets the width once, when the slider is let
   * go (one step of Undo). A width that is not one of `lineWidths` marks none of them.
   */
  customLineWidth?: boolean;
  /**
   * False lays the colors and the widths out next to the tools, each one press away. The default
   * is true: one button shows the color and the width in use, and opens a panel with the colors
   * and the widths.
   *
   * @remarks
   * The button shows the line color, the fill color and the width in use (those of the selected
   * shape while there is one). The panel has a **Line / Fill** switch, the colors (with a **None**
   * swatch when Fill is active) and the widths; it stays open while you pick, and closes on Escape
   * or on a press outside, which can be the first press of the next line.
   *
   * While shapes are selected, the button does not open the panel: it opens **Style** in the
   * details of the selected shapes (see `inspector`), as Color beside the shapes does. That is the
   * one place for their colors and width. Without `layers` or `inspector` there are no details, and
   * the panel is used for selected shapes too.
   */
  paintPopover?: boolean;
  /** False leaves out Undo and Redo, and their keys. The default is true. */
  undo?: boolean;
  /**
   * False leaves out New page, the button before Insert image that removes every shape. The default is
   * true. It is one step of Undo; see `confirmClear`.
   *
   * @remarks
   * The paper keeps its size and background, and the tool and the color stay as they are.
   */
  clear?: boolean;
  /**
   * False leaves out the list of shapes and its button. The default is true.
   *
   * @remarks
   * The list shows each shape with a name, and lets you select, reorder, hide, lock and remove it.
   * A press on a row selects that shape; with Shift held down it selects the rows from the last
   * pressed one to it, and with Ctrl (Cmd on a Mac) it adds the row to the selection or takes it
   * out. After a selection made on the canvas, Shift selects the rows from the shape selected
   * last. Every selected row is marked. The buttons and the keys of a row (hide, lock, remove,
   * reorder) work on the shape of that row alone.
   * A group is one row, closed at first. Its button, or → in the list, shows the rows of its
   * shapes one step in, and its button or ← hides them; selecting one of them alone on the canvas
   * opens the group too. A press on the row of a group selects the whole group, and its buttons
   * and keys work on all its shapes, as one step of Undo. A row moves only among the rows of the
   * same group. Removing a row in a group follows {@link Drawing.remove}: when it was the last
   * shape of the group that could be selected, the hidden and locked ones go with it.
   * It starts closed, and the Layers button opens and closes it: beside the canvas, or as a sheet
   * over it in an app that is narrow, or low and wide. Under the list in that sheet, while something
   * is selected, a button opens the sheet of its settings.
   */
  layers?: boolean;
  /**
   * False leaves out the zoom button, the keys that zoom (`+`, `-`, `0`) and the gestures (pinch,
   * Ctrl or ⌘ + wheel, moving the paper with two fingers). The paper then stays where it is. The
   * keys that resize and move the selected shapes stay. The default is true.
   *
   * @remarks
   * The canvas is the whole room of the app, with the paper on it like a sheet on a desk. Two
   * fingers anywhere in the room, on the paper or beside it, move the paper and pinch to zoom,
   * also at 100% and when the whole paper is in view; one finger draws, also when it starts beside
   * the paper (only what is on the paper shows). A line the first finger started is cancelled when
   * the second finger arrives. The paper moves until one of its edges is in the middle of the
   * room, so part of it is always in view. Zoomed in, the drawing fills the room. Dragging with
   * the middle button, or with Space held down, moves the paper too; the wheel and the keys
   * scroll only while there is more of the paper than the room shows, and stop at its edges.
   *
   * One button outside the canvas shows the zoom ("100%"), and opens the buttons that change it:
   * **−**, **100%** and **+**, which stay open while you press them. **100%** puts the view back
   * where it starts: 100%, with the paper where it was, also when only the paper was moved; the
   * `0` key does the same. Each press of **−** and **+** is 1.25 times, around the middle of the
   * view; the zoom goes from 100% to 800% (from 10% on an infinite canvas, where a fourth button
   * after **+** zooms and scrolls so that everything drawn is in view, or goes back to the start
   * when nothing is drawn). The zoom and the place of the paper are only the view:
   * they are not saved, not exported and not an undo step. The gestures are those of
   * {@link zoomGestures}, and screen readers hear the zoom (`aria-live`). The scroll bars and the
   * page keys of `fit` and `scrollBeyond` work with `zoom: false` too; the wheel and two fingers
   * come with `zoom`. An infinite canvas has no scroll bars, so with `zoom: false` it keeps the
   * gestures (they are the only way to move it by pointer) and loses the button and the zoom keys.
   */
  zoom?: boolean;
  /**
   * False leaves out the details of the selected shape under the list of shapes: its line and fill
   * colors, its width, its opacity, its dash, line ends, corners and fill rule, its effects, its
   * position and size, and its path data. The default is true; without `layers` there are none.
   *
   * @remarks
   * Nothing selected: the details are not shown. Each change is one step of Undo.
   *
   * Several shapes selected: a title says how many, and the details have the same parts as for one.
   * A number the shapes do not share shows as
   * **Mixed**, and no color or width is marked while they do not share it. A change is written to
   * every selected shape it applies to, as one step of Undo. What works for one shape alone
   * (Position & size, Shape data (SVG path)) is empty and disabled, and so are the kinds of Motion
   * and Filter (with `animate`) unless one shape or one whole group is selected.
   *
   * - **Style** starts with the colors, then the width, the opacity and the dashes. The colors are a
   *   **Line / Fill** switch over round swatches: **None**, the `colors` of the app, and a picker for
   *   any color (see `customColor` for the opacity and the values folded under it). One press writes
   *   the color. It starts at the fill for a shape that has one, and at the line for a shape without.
   * - **None** takes the line or the fill away, so a shape can be only a fill or only a line. The
   *   last one of the two cannot be taken away: None is disabled ("Line and fill cannot both be
   *   None"). A shape added with `drawing.update([{ id, d, style: {} }])` has neither, and either
   *   can be given. While there is no line, the width is disabled.
   * - A text ({@link ShapeText}) has its color (the fill) and its opacity, then its **Size** (a
   *   number over 0) and its **Font** (Sans-serif, Serif, Monospace), and X and Y of
   *   **Position & size**; the parts of a line (the line color, the width, Dashes and corners,
   *   Shape data) are not there, and None cannot take the fill of a text away. Selected with other
   *   shapes, the line color and the width are those of the shapes that have a line. The size is the one the text shows at: its `size` times the
   *   scale of its `transform`. A new size or font writes the text with its box measured again, in
   *   one {@link Drawing.update}.
   * - The line width is one of `lineWidths`, one press each, or any number over 0. The opacity (`globalAlpha`) is a slider from 0% to 100%;
   *   the shape gets it once, when the slider is let go. 100% is written as no `globalAlpha`.
   * - **Dashes and corners** is a closed part with the rest of {@link PathStyle}. **Line style** is
   *   a choice of Solid, Dashed (`8, 4`), Dotted (`2, 4`), Dash-dot (`10, 4, 2, 4`) and Your own,
   *   with the numbers beside it; type them with commas or spaces (`6 3`) and press Enter. Numbers
   *   that are not 0 or more say "Enter numbers of 0 or more" and the shape stays as it was; Escape
   *   puts back the shape's own. **Dash shift** is disabled while the line is solid. **Line cap**
   *   (Flat, Round, Square) and **Corners** (Sharp, Round, Bevel) are radio buttons with a small
   *   picture each, so they do not rely on color. **Sharpness limit** is a number over 0 (10 when
   *   not set), and is disabled unless the corners are Sharp. **Overlaps** (Filled, Cut out) is
   *   disabled while there is no fill. A choice of the default is written as no value.
   * - **Effects** is a closed part, which Effects beside the selected shapes opens. **Shadow** has a box that turns it **On** (`#00000066`, with a
   *   blur of 8 and 4 to the right and down, or as it was before it was turned off), its color,
   *   its **Blur** and its offset, **X** and **Y**; they are disabled while there is no shadow.
   *   **Blur** makes the shape itself soft. An image that is selected alone also has **Grayscale**
   *   and **Sepia** (0% to 100%), and **Brightness** and **Contrast** (100% is the picture as it
   *   is). A slider writes its value once, when it is let go, and a number with Enter. **Reset
   *   effects** takes all of them away from every selected shape, in one step of Undo. A value of
   *   the default is written as no value.
   * - **Position & size** is a closed part with the box of the shape ({@link ShapeSelection.bounds}, in
   *   drawing units, two decimals). **X** and **Y** move the shape with its `transform`. **W** and
   *   **H** resize it from its top left corner, and the lock button beside them (**Lock aspect
   *   ratio**, on at first) keeps the two in proportion; both are at least 1 (anything smaller,
   *   or not a number, goes back to what it was), and a vertical line has no W and a horizontal
   *   line no H. The shape is written again with {@link Drawing.update}, so the scale goes into its
   *   geometry and the line stays as wide as it was drawn. A rectangle, a rounded rectangle and an
   *   ellipse are written again in the form {@link editTool} has handles for, so they keep them;
   *   any other path is scaled point by point (an arc becomes the scaled ellipse). **Angle** is
   *   how far the `transform` turns the shape, in degrees clockwise, over -180 and up to 180; a
   *   number turns it about the center of its frame to that angle. A shape written again without a
   *   `transform` (see below) has the angle 0. **Corner
   *   radius** shows for a rectangle and a rounded rectangle written as {@link shapeTool} writes
   *   them: 0 is a rectangle, more is a rounded rectangle, up to half of the shorter side.
   *   **W**, **H** and **Corner radius** of a shape whose `transform` turns it are those along its
   *   own sides, and a change keeps the turn in the `transform`. **W** and **H** of an image change
   *   its `transform` alone, and it has no corner radius.
   * - The path data and the points are those of the shape as it is drawn: its `d` with its
   *   `transform` applied. A change to any of them writes the shape again with that path data and
   *   no `transform`, in one {@link Drawing.update}, with the line width and the dash scaled so
   *   that the line looks as it did.
   * - **Shape data (SVG path)** has two buttons and a closed **Points** list above the path data.
   *   **Close the line** / **Open the line** adds or takes away the closing `Z` of one line of `M L
   *   Q C` (two sides or more, or one curve); it is not there for a rectangle, a rounded rectangle,
   *   an ellipse, a path with an arc or with more than one line. **Edit points** shows the points
   *   of the shape on the canvas with the select tool, and pressed again goes back to the whole
   *   shape. With `edit` in `tools` it switches to that tool. It is not there without either, or
   *   when the `make` of `select` is replaced. **Points** has a row for each command (`M L Q C A`,
   *   not `Z`) with a number field for each coordinate: **X** and **Y** of its end point, **C1
   *   X/Y** and **C2 X/Y** of a `C`, **Q X/Y** of a `Q`, and **RX** and **RY** (more than 0) of an
   *   `A`. Enter or leaving the field writes it as one step of Undo; a value that is not a number
   *   goes back. Only that command changes, and with an end point also the control points that hang
   *   on it move by the same amount, as {@link editTool} does. At most 30 rows are made at first; a
   *   longer path has a **Show all N points** button.
   * - The path data is checked 150 ms after you stop typing, and the message says at which
   *   character it is wrong. Apply (or Ctrl + Enter, or leaving the field) writes it with
   *   {@link Drawing.update}; Revert (or Escape) puts back the shape's own. Path data that is wrong
   *   is never written.
   */
  inspector?: boolean;
  /**
   * The Save menu: true (the default) has **Copy image**, **Share…**, **Save as PNG image** and
   * **Save as SVG**, false leaves it out, or pass what it has in its order, such as
   * `["png", "svg"]`. One of them alone becomes a button of its own.
   *
   * @remarks
   * **Save as SVG** opens a panel with a preview, which asks how the file is to be: **Motion** (None,
   * As set, or Repeat, which starts the whole drawing again; only with
   * {@link DrawingAppOptions.animate} and something that moves), **Colors** (Light, Dark, or Auto for both) and
   * **Background** (Shown or None; only when the drawing has one). They are `loop`, `theme` and `background` of
   * {@link ToSVGOptions} and {@link ToAnimatedSVGOptions}. As the panel comes, the file is the
   * drawing as it is. The choices stay until the app is taken away.
   *
   * `"copy"` puts the drawing on the clipboard, and `"share"` opens the share sheet of the device,
   * both as the PNG that `"png"` saves. Where the browser cannot do it, it is left out: copying
   * needs a page on `https:` (or `localhost`), and sharing a browser that shares files, as those of
   * phones do. When nothing is left, there is no Save button.
   */
  export?: boolean | readonly ("svg" | "png" | "copy" | "share")[];
  /**
   * Putting a picture in the drawing: true (the default) shows an Insert image button (before
   * Save; its file picker offers the photos, or the camera, on a phone), and also takes a
   * picture that is pasted (Ctrl/⌘ + V while the focus is in the app) or dropped on the app. false
   * leaves out the button, the paste and the drop.
   *
   * @remarks
   * The picture is made into a shape by {@link imageShape} (at most 2048 px on its longer side, as
   * large as fits in the middle of the sheet, or of the part in view on an infinite canvas),
   * added as one step of Undo and selected. If the tool in use does not select, the app
   * switches to the first tool that does (Select), so that the picture can be moved and resized at
   * once. A picked or dropped file that is not a picture, or that the browser cannot decode, adds
   * nothing and shows a notice (a paste with no picture in it is left to the page). The picture stays in the drawing as a `data:` URL, so `storageKey`, `onChange` and
   * {@link DrawingApp.drawing} `toJSON()` carry it; a drawing with pictures is a larger one. One photo can take about 1 MB, so
   * a few of them can be more than `storageKey` can keep (see there).
   */
  insertImage?: boolean;
  /**
   * Converting an image of the drawing into shapes: true (the default) does it with
   * {@link traceImage} of `path2draw/trace`, which you do not have to import. false leaves the
   * button out and loads nothing. Or pass a function of your own that takes the same as
   * `traceImage` and gives the same.
   *
   * ```ts
   * import { mountDrawingApp } from "path2draw/ui";
   *
   * mountDrawingApp(element, { trace: false });
   * ```
   *
   * @remarks
   * The panel and the tracing are files of their own next to the app, which the page loads with
   * `import()` when the button is pressed for the first time (with a function of your own, only the
   * panel). When they cannot be loaded, a notice under the canvas says so, and the next press tries
   * again. A bundler that splits code keeps them apart. When your build puts everything into one
   * HTML file, turn code splitting off so that they are in it, or pass `trace: false`: otherwise the
   * button shows and its files are missing. A page that imports `traceImage` itself, for
   * `trace: traceImage` for example, loads the tracing at the start.
   *
   * While one image alone is selected, however it came into the drawing, the bar beside it has a
   * **Convert to shapes** button. It opens a panel in the place of the tools and shows the shapes in
   * the place of the image. The panel has the methods **Line art** (the one it opens with),
   * **Cutout** and **Photo** (`"lineart"`, `"cutout"` and `"photo"` of {@link traceImage}), a slider
   * for the most colors there can be (2 to 16; 6 for line art and 8 for a photo until it is moved),
   * the colors that were found, the one that covers most first, and a slider for the detail. A press
   * on a color changes it in all the shapes that have it, without tracing again. It stays changed at
   * another detail that finds nearly the same color, and goes back with another method or number
   * of colors. For a cutout, the panel
   * has only the methods. It opens with the same settings each time.
   *
   * That preview is not in the drawing: `toJSON()`, `onChange`, downloads
   * and the others in a room have the image until **Convert** (or Enter) replaces it with the
   * shapes, as one step of Undo. They are selected, and take over the place, the size, the turn, the
   * opacity, the place in the stack and the groups of the image. **Cancel** (or Escape) changes
   * nothing.
   *
   * While the panel is open, only zooming and scrolling work. It closes without converting when the
   * image is removed, hidden, locked or no longer selected, and when `disabled`, `tool` or
   * `destroy()` of the app is used. The function gets the image as an `<img>` that has loaded,
   * `method`, `colors`, `detail` from 0 to 1, and a `signal` that stops it when the settings change
   * or the panel closes. When it gives an empty list or fails, the panel says so and shows the
   * image. When its shapes have more than 16 colors, the panel does not show the colors.
   */
  trace?:
    | boolean
    | ((image: CanvasImageSource, options?: TraceImageOptions) => Promise<ShapeDraft[]>);
  /**
   * Motions: pass {@link animate} of `path2draw/animate`, and the app gets a **Play** button and
   * the part **Motion** in the details of the selected shape or group. Without it, the app shows and loads
   * nothing of them.
   *
   * ```ts
   * import { animate } from "path2draw/animate";
   * import { mountDrawingApp } from "path2draw/ui";
   *
   * mountDrawingApp(element, { animate });
   * ```
   *
   * @remarks
   * What has a motion or a filter moves on the canvas from the start, while the drawing is edited. The
   * selected shapes, and the groups they are in, stand still where they are in the drawing, and move on
   * when they are no longer selected. A press selects a shape where it is seen. The motions that
   * play once play again and again, all together, one second after the last has ended. While the tool
   * that erases a part of a shape is on, nothing moves.
   *
   * **Stop** (between Insert image and Save) stops all of it, and is **Play** then, which starts it
   * again. It is disabled while nothing has a motion or a filter. For a person who asked for less motion
   * (`prefers-reduced-motion`) nothing moves until Play is pressed. `animate(app.drawing).stop()` stops it from
   * code, and nothing moves while {@link DrawingApp.disabled} is true.
   *
   * When your code calls `animate(app.drawing).play()`, the whole drawing plays as often as each **Repeat**
   * says. Meanwhile the tools, the details and the other buttons are disabled, as with `disabled`
   * (which stays `false`); the wheel and two fingers still zoom and scroll. Stop ends it, and so does Escape,
   * after which the drawing moves as before.
   *
   * **Motion** is a closed part under **Effects**, which Motion beside the selected shape opens. It
   * can be set while one shape or one whole group is selected. **Kind** is None,
   * Move, Rotate, Scale, Fade, Blink or Draw, and the fields under it are those of the kind: **X** and
   * **Y** in drawing units, **Turns**, **Scale**, or **In** and **Out**, and **Order** for a group that is drawn. **Duration** and
   * **Delay** are in seconds, and **Repeat** is Once, Loop or Back & forth. Another kind starts
   * with amounts of its own and keeps the duration, the delay and the repeat. Each change is one
   * step of Undo, and writes the {@link ShapeData.motion} of the shape, or the motion of the
   * group ({@link ShapeData.groupMotions}); the motions of the shapes in it stay. While a shape is the
   * only one left in a group that moves, they show the motion of the group, until it is taken away.
   * **Preview** plays the motion of the selected shape or group once, there and back when it goes back and forth; Escape or a press ends
   * it, and nothing is disabled meanwhile. On a narrow app the sheet of the settings is out
   * of sight while it plays. **Remove** takes the motion away. With `inspector: false` or
   * `layers: false` there is no Motion part, and the motions that your code gives are shown.
   *
   * With `animate`, **Save as SVG** and `svg` of {@link DrawingAppDialogResult} are the SVG that
   * moves ({@link toAnimatedSVG}) when a shape or a group has a motion, unless the person chooses the SVG
   * without it. The PNG is the drawing at rest.
   */
  animate?: typeof animate;
  /**
   * The keys. True (the default) hears them while the focus is in the app; `"window"` hears them
   * on the whole page, for a page that is only the app, but PageUp, PageDown and Home still
   * scroll the page while the focus is not in the app; false binds none. The list of keys is in
   * the remarks of {@link DrawingAppOptions}.
   */
  shortcuts?: boolean | "window";
  /**
   * Called with `drawing.toJSON()` after every change: a stroke that ended, Undo, Redo, New page, and
   * every change in the list of shapes. Not in the middle of a stroke (also though the
   * `onChange` of `app.drawing` is called then), and not for the drawing the app starts with.
   *
   * @remarks
   * Send it to your server. It is what `data` takes, so what `onChange` got starts the app again.
   */
  onChange?: (data: DrawingData) => void;
  /**
   * Gets the file from the Save menu or button instead of downloading it. While the promise it
   * returns is pending, the Download control is disabled. If it throws or the promise rejects, a
   * notice under the canvas says that the file could not be saved, and the error goes to
   * `console.error`.
   *
   * @remarks
   * Use it to show the exported file on the page, or to upload it. **Copy image** and **Share…** do
   * not call it: their picture goes to the clipboard and to the share sheet.
   */
  onExport?: (file: ExportedFile) => void | Promise<void>;
  /**
   * Asked before New page removes every shape. Return false (or a promise of false) to keep the drawing. Without it,
   * New page removes every shape at once, and a notice under the canvas offers Undo for 6 seconds.
   *
   * @remarks
   * The notice says "Started a new page" with an Undo button. The 6 seconds are counted again from
   * when the focus or the pointer leaves it. One Undo, or Ctrl + Z, brings everything back; the
   * notice goes away at once when the drawing changes, and gives the focus it had to the app, or to
   * the Undo button after its own Undo. Pass `confirmClear` only if you want a question first.
   */
  confirmClear?: () => boolean | Promise<boolean>;
  /** The name of the exported file, without the extension. The default is `"drawing"`. */
  fileName?: string;
  /**
   * The width of a new drawing, in drawing units: a sheet of paper. Without `width` and
   * `height` (and without `backgroundImage`, whose picture gives the size), the app is an
   * infinite canvas (see {@link mountDrawingApp}). With only one of them, the other is the size the
   * canvas has room for. A drawing from `data` or `storageKey` keeps the kind and the size it was
   * saved with.
   */
  width?: number;
  /**
   * The height of a new drawing, in drawing units: a sheet of paper, as `width`. Without
   * `width` and `height`, the app is an infinite canvas.
   */
  height?: number;
  /**
   * The color behind the shapes, also in the exported files. The default is `"#fff"`, or none with
   * `backgroundImage`.
   */
  background?: string;
  /**
   * A picture to draw on, such as a screenshot: an `<img>` after `await img.decode()`, an
   * `ImageBitmap` or a canvas. It must have loaded; one that has not throws a TypeError.
   *
   * @remarks
   * It is drawn on white at `(0, 0)`, as large as the drawing, and zooms and scrolls with the
   * lines. Without `width` and `height`, the drawing is the size of the picture: one drawing unit
   * is one pixel of it. With only one of them, the other keeps the picture's aspect ratio.
   * `width` and `height` stretch the picture to another size. A drawing from `data` or `storageKey`
   * keeps its own size, and the picture is stretched to it.
   *
   * The picture is not part of the drawing: `toJSON`, `toSVG`, `toBlob` and the SVG export give
   * the lines only, on no background unless `background` is given. The PNG export stacks them as
   * the canvas does, one pixel per drawing unit: `background`, white, the picture and the lines (so
   * `background` is hidden under the white). The hint on an empty drawing is not shown. Keep the
   * address of the picture next to the saved data yourself.
   */
  backgroundImage?: CanvasImageSource;
  /**
   * How the drawing fits the room of the canvas at 100%.
   *
   * @remarks
   * - `"contain"` (the default): the whole drawing, as large as the room lets it be, in the
   *   middle of the room.
   * - `"width"`: the width of the drawing, one CSS pixel per drawing unit or narrower. A taller
   *   drawing starts at its top and scrolls up and down: the wheel, two fingers, the scroll bar
   *   at the right of the room, PageUp, PageDown, Home and End. For a long page, such as a
   *   full-page screenshot.
   * - `"auto"`: `"width"` when the whole drawing would be narrower than 45% of the room, and
   *   `"contain"` otherwise. It chooses again when the room changes size (a window resized or a
   *   phone turned), and keeps the drawing and Undo.
   *
   * A zoom of 100% is the drawing as it fits. Until the view is zoomed or moved, the paper
   * is put back where it starts when the room changes size. The scroll bar and the page keys
   * work with `zoom: false` too. `app.drawing.view.fit` is `{ width }` for every fit: the number of
   * drawing units the room shows across at 100%.
   *
   * It needs a paper: on an infinite canvas (an app without `width`, `height` and
   * `backgroundImage`, or one that opens a drawing saved as an infinite canvas), giving it is a
   * `RangeError`.
   */
  fit?: "contain" | "width" | "auto";
  /**
   * The reference size, in drawing units, for scrolling at 100%. If the drawing would need a
   * smaller scale than this reference size to fit the room, the app keeps the reference scale
   * and lets you scroll the drawing on any overflowing axis.
   *
   * @remarks
   * Both dimensions must be finite numbers greater than zero. Use with the default `fit: "contain"`.
   * It recalculates when the room resizes, keeping the drawing, Undo and zoom. For example `{ width: 960, height: 1280 }`. If the whole drawing fits at the scale of the
   * reference size, the app shows the whole drawing as usual. Scroll by dragging the scroll bars
   * at the right and bottom of the room, with the wheel (Shift + wheel goes sideways), or with two
   * fingers on the canvas; one finger on the canvas draws. With the canvas or app focused, the arrow
   * keys with no shape selected, PageUp, PageDown, Home and End scroll vertically. The bars and
   * page keys also work with `zoom: false`, and Tab can focus the canvas for keyboard scrolling.
   *
   * It needs a paper: on an infinite canvas, giving it is a `RangeError`.
   */
  scrollBeyond?: {
    /** The width of the reference size, in drawing units (a finite number greater than zero) */
    width: number;
    /** The height of the reference size, in drawing units (a finite number greater than zero) */
    height: number;
  };
  /** The drawing to start from, what `drawing.toJSON()` returned. It wins over the saved drawing of `storageKey`. */
  data?: DrawingData;
  /**
   * Keeps the drawing in `localStorage` under this key: it is saved 300 ms after the last change (at
   * once when the page is hidden or the app is destroyed), and loaded the next time. A drawing
   * without shapes removes the key. When the saved drawing cannot be read, the drawing starts blank,
   * and the saved one is kept: nothing is saved over it.
   *
   * @remarks
   * A browser keeps about 5 MB of `localStorage` for all the pages of an origin, and one photo in
   * the drawing can take about 1 MB. When the drawing cannot be saved (there is no room for it, or
   * the browser blocks `localStorage`), the last one that was saved stays under the key, and a
   * notice under the canvas says so: once, and again only after a save that worked. To keep larger
   * drawings, save what `onChange` gives you somewhere else, and pass it as `data`.
   *
   * A saved drawing cannot be read when a newer version of path2draw wrote something this one does
   * not know, or when the text is not a drawing. A notice says so at the start, and the notice of a
   * drawing that could not be saved comes after the first change; `onChange` is called as always.
   * The version that can read the saved drawing opens it again. To give it up, remove the key (copy
   * the text somewhere else first if you want it): the next change is saved again.
   *
   * When another tab saves a drawing under the same key, this one takes in its shapes: it adds,
   * replaces and removes shapes until both are the same, and removes them all when the key is
   * removed. Only the shapes changed here and not saved yet stay as they are here. This is no step
   * of Undo, `onChange` is not called, and the paper keeps its size. A drawing that cannot be read
   * changes nothing here, and is kept as above. This is for a page that is open twice, not for
   * drawing in two tabs at the same time: when both change the same shape within the 300 ms, the
   * last one to save wins. For that, use a room (`createRoom` of `path2draw/room`).
   *
   * In {@link openDrawingAppDialog}, closing without "Done" puts back what was saved when the
   * dialog opened, or what another tab has saved since.
   */
  storageKey?: string;
  /** The id of the tool that is on at the start. The default is the first of `tools`, and the pen without `tools`. `"move"` and `"edit"` mean `"select"` where only that is in `tools`. */
  tool?: ToolName | (string & {});
  /** The first color. The default is the first color. */
  color?: string;
  /** The first fill color, or `null` for no fill. The default is `null`. */
  fill?: string | null;
  /** The first line width. The default is the width in the middle of `lineWidths`. */
  lineWidth?: number;
  /** The language of the words: `"en"` (the default) or `"ja"`. */
  lang?: "en" | "ja";
  /** The words to change, over those of `lang`: `{ pen: "Brush", drawHere: "Sign here" }`. Type custom translations as `Partial<Labels>`, so that new labels fall back to `lang`. */
  labels?: Partial<Labels>;
  /** `"light"` or `"dark"` fixes the colors; `"auto"` (the default) follows the system. */
  theme?: "auto" | "light" | "dark";
}
/**
 * What {@link mountDrawingApp} returns.
 */
export interface DrawingApp {
  /**
   * The drawing of path2draw on the canvas ({@link Drawing}): `shapes`, `update()`, `toJSON()`,
   * `toSVG()`, `toBlob()`, `undo()`, `onChange()`…
   *
   * @remarks
   * The canvas is the whole room of the app and the drawing is the paper on it, so its
   * fit ({@link CanvasView.fit}) is always `{ width }` (the app sets it from its own `fit`), and
   * {@link Drawing.pointOf} gives a point outside the drawing for a place beside the paper.
   *
   * To send the drawing once instead of after every change (a form, a "Done" button), read it when
   * you need it: `app.drawing.toJSON()`, `app.drawing.toSVG()` or `await app.drawing.toBlob()`, and
   * set {@link DrawingApp.disabled} to `true` while it is on its way.
   *
   * Use {@link DrawingApp.tool} and {@link DrawingApp.theme} to switch tools or themes from host
   * code. Changing `drawing.tool`, `drawing.color` or `drawing.lineWidth` directly bypasses the
   * app's toolbar and paint controls and will leave their displayed state out of sync.
   */
  readonly drawing: Drawing;
  /** True stops drawing and disables every button (while sending the drawing, for example). */
  disabled: boolean;
  /**
   * The current theme: `"auto"`, `"light"` or `"dark"`. Setting it switches the app's theme
   * without remounting.
   *
   * @throws `TypeError` when set to anything other than `"auto"`, `"light"` or `"dark"`
   */
  theme: "auto" | "light" | "dark";
  /**
   * The id of the current tool. Setting it switches the active tool and keeps the toolbar and
   * selection in sync (no-op while {@link DrawingApp.disabled} is true).
   *
   * @remarks
   * Where `tools` has `"select"` and not the name that is set, `"move"` sets `"select"`, and `"edit"`
   * sets `"select"` and shows the points of the shape that is selected alone at that moment (select
   * it first). Setting `"select"` or `"move"` while points show goes back to the whole shape. It
   * reads `"select"` in each case.
   *
   * @throws `TypeError` when set to an id that is not in the app's `tools`
   */
  get tool(): string;
  set tool(id: ToolName | (string & {}));
  /** Takes the app away: the drawing, the parts and the keys. The container is as it was. */
  destroy(): void;
}
/**
 * Adds a whole drawing app to the container, in one call: a canvas, the tools, the colors and the
 * widths, Undo, Redo and New page, Download (SVG and PNG), the list of shapes with the details of the
 * selected one, the keys and the CSS. The options turn parts off and take the changes and the files.
 *
 * @remarks
 * The app fills its container, so give the container a height (without one it gets 320px). For
 * `100dvh`, also set `body { margin: 0 }`. It is an entry of the same package as {@link draw}, so
 * there is nothing more to install, and a page that imports only `path2draw` carries none of it.
 * Changing `drawing.tool`, `drawing.color` or `drawing.lineWidth` of the returned app directly
 * leaves the controls out of sync; use {@link DrawingApp.tool} and {@link DrawingApp.theme}.
 *
 * Layout. It follows the width of the container, not of the window (a container query), so the app
 * fits a column of your page too:
 *
 * - On top are Undo and Redo, then the zoom, and at the other end New page, Insert image, Play (with `animate`), Save and the
 *   button of the list of shapes; at the bottom, in the middle, the tools with the button of the colors and the widths at the end of their row (they
 *   take a second row when large text makes them too wide to fit). The panel of the colors and the
 *   widths opens above its button. With `paintPopover: false`, the colors and the widths are a row
 *   over the tools. A part that you leave out leaves no gap, and a bar with nothing in it is not
 *   there.
 * - These bars are outside a paper, never over it. On an infinite canvas they float over the canvas,
 *   which takes the whole app; with `paintPopover: false` they are outside it too.
 * - The list of shapes starts closed. At 640px or wider it opens on the right: beside a paper, which
 *   is fitted into what is left, and over an infinite canvas. Narrower than that it opens as a sheet
 *   from the bottom. Where it opens over the selected shapes of an infinite canvas, the view
 *   scrolls until they are beside it, and back when it closes, unless the view was scrolled or
 *   zoomed in between.
 * - Where the list opens as a sheet, the settings of the selected shapes are a sheet of their own,
 *   with the tabs **Style** (colors, width, opacity, text, dashes and corners), **Effects**,
 *   **Motion** and **Filter** (with `animate`), and **Position** (position, size, points and path data); a tab that
 *   what is selected cannot use is not there. The drawing stays bright behind it, and moves up (or to
 *   the left of a sheet at the right) while the sheet would cover the selected shapes. Only the view
 *   on the screen moves: nothing is saved, and it is not a step of Undo. A press on the drawing closes
 *   either sheet.
 * - Narrower than 390px, the bars go to the edges of the app. Narrower than 350px, Insert image,
 *   Play and Save show their icons only; their names stay for screen readers and in their tooltips.
 * - Low and wide (480px high or less, and at least 1.3 times as wide as high, such as a phone held
 *   sideways), at any width: the tools (by their icons; their names stay for screen readers and in
 *   their tooltips) and the button of the colors and the widths in a column on the left, the canvas
 *   in the middle with the whole height, and what is on top otherwise in a column on the right. The
 *   list of shapes opens over the canvas from the right. The app marks this with `data-p2d-low` on its root.
 *
 * The canvas fills the room it has, and the paper keeps the aspect ratio of the drawing in the
 * middle of it, on a desk of another color; see `zoom` for how the paper moves. An empty
 * drawing shows no hint; give `labels.drawHere` to show one on it.
 *
 * Paper or infinite canvas. With `width` or `height`, or with a `backgroundImage`, the drawing is
 * a sheet of paper, as above. Without them, it is an infinite canvas: the canvas is the whole
 * app, with no edges and no scroll bars, and the bars float over it. A line goes on under them, and
 * the group of buttons at the pointer fades until the pointer is lifted. The view starts with
 * `(0, 0)` clear of the bars, and goes back there with "Back to 100%"; once the view was moved, a
 * new size of the app leaves it where it is. The canvas scrolls in every direction (the wheel, with Shift
 * sideways, two fingers, dragging with the middle button or with Space, and the keys), also left
 * of and above where it started. Faint dots every 24 CSS pixels (their spacing doubles or halves
 * with the zoom) show that the view moves; they are not in the exports. The zoom goes from 10% to
 * 800%, and a zoom button after **+**, named "Show everything", zooms and scrolls so that
 * everything drawn is in view, clear of the bars. Downloads are the size of what is drawn, with a margin (see
 * {@link Drawing.toSVG}). A drawing saved under `storageKey`, or given as `data`, opens in the
 * kind it was saved in. `fit` and `scrollBeyond` need a paper: on an infinite canvas they are a
 * `RangeError`. The app keeps clear of the notch of a phone on its sides and at the bottom
 * (`env(safe-area-inset-*)`); a page that reaches under the notch (`viewport-fit=cover`) keeps
 * clear of it at the top itself.
 *
 * Accessibility:
 *
 * - The tools, the colors and the widths are radio buttons in a `<fieldset>` with a `<legend>`:
 *   arrow keys move between them, and screen readers say "Pen, 1 of 5". The tools of a slot are one
 *   of the five: only the one the slot shows is there. Its ▾ button is named "Shapes", "Eraser" or
 *   "More ways to select" (`aria-haspopup="menu"`, `aria-expanded`); the menu is a
 *   popover with `role="menu"`, its items are `menuitemradio` with `aria-checked`, and the focus
 *   goes to the tool that is showing when it opens and back to the slot when a tool is picked (to
 *   ▾ on Escape). A press of a mouse or a finger on a slot opens its menu too; moving to a slot
 *   with the arrow keys does not.
 * - New page is a button before Insert image, disabled while there is nothing to erase. When it had the
 *   focus, the focus goes to the app after it, so that the keys of Undo work.
 * - The button of the colors and the widths is named "Color and width" (`aria-haspopup="dialog"`,
 *   `aria-expanded`); its panel is a popover with `role="dialog"` and the same name, and the focus
 *   goes to the color that is picked when it opens. While shapes are selected, this button and
 *   Color beside the shapes open Style in the details of the shapes instead (the tab Style of the
 *   sheet of settings in a narrow app), with the focus on the color that is picked; Escape gives
 *   the focus back to the button that opened it. Without the details (`layers: false` or
 *   `inspector: false`) both buttons open the panel. In the panel and in Style, a radio group
 *   ("Line or fill") switches between line color and fill color. The Save button (`aria-haspopup="menu"`) opens
 *   a popover with `role="menu"` of a `menuitem` for each output, and the zoom button (`aria-expanded`), named
 *   "Zoom 125%" with the zoom it shows, a popover with the zoom buttons. In the Save menu a letter
 *   moves to the next item that starts with it. Escape in a panel or a menu closes only that,
 *   gives the focus back to its button, and leaves a dialog around the app open.
 * - Every button that shows only an icon has an `aria-label`, and a `title` that names its key.
 *   Hide and Lock are `aria-pressed`; the rows of the selected shapes are `aria-current`; the button
 *   of the list of shapes has `aria-expanded` and `aria-controls`. The word on the button of the
 *   colors, of Insert image, of Play and of Save is part of its name, for voice control. Play has the
 *   name "Stop" while the drawing plays, and keeps the focus.
 * - Tab goes through the bar on top, then the tools and the colors, also when they are in columns.
 * - The focus shows as a ring (`:focus-visible`). A button is 44px on a touch screen and 32px
 *   otherwise; the ▾ is drawn on the corner of the button of its slot and is pressed with it. The colors meet WCAG AA, light and dark. The list of shapes is `role="list"`.
 * - The sheet of the list of shapes (in an app that is narrow, or low and wide) is a dialog while it is open:
 *   `role="dialog"` and `aria-modal`, named by the title of the list. The focus moves to its close
 *   button and goes round inside it with Tab, the rest of the app is `inert` (a browser before
 *   Chrome 102, Firefox 112 and Safari 15.5 ignores `inert`), and Escape or the close button gives
 *   the focus back to the button that opened it.
 * - The sheet of settings is a dialog in the same way, named by what is selected ("Shape 3",
 *   "Group"). Its tabs are a `tablist` with one `tabpanel`: the arrow keys, Home and End move between
 *   them and show their settings. The focus starts at the first field, or at the tab when the button
 *   under the list opened the sheet. The button of the list of shapes has `aria-expanded="true"` only
 *   while the list itself shows. The sheet closes when nothing is selected any more.
 * - The panel of Convert to shapes (see `trace`) is a dialog named by its title (`role="dialog"`,
 *   `aria-modal`). The focus goes to the method that is picked and round inside the panel with Tab,
 *   and the bars and the list of shapes are `inert`. The methods are a radio group ("Method"), which
 *   the arrow keys change. The colors that were found are a group ("Color") of color inputs named
 *   "Color 1", "Color 2" and so on. The sliders read their values (`aria-valuetext`: "5 colors",
 *   "50%"), and the number of shapes or images and what went
 *   wrong are read aloud (`role="status"`). Enter converts and Escape cancels, also after a press on
 *   the canvas; the focus then goes to the canvas, or back to the button.
 * - In forced colors (Windows high contrast), the bars and their buttons have borders, the tool that is
 *   picked is filled with `Highlight`,
 *   the color swatches keep their colors, the width samples are drawn, and the color or width that
 *   is picked has a ring.
 * - The canvas is an image (`role="img"`) named "Drawing". The list of shapes reads where a moved
 *   shape went (`aria-live`). The zoom is read aloud (`aria-live`) when it changes, also by
 *   a key or a pinch.
 * - The scroll bars have 32px-wide touch targets on a coarse pointer and stay 12px thick visually;
 *   they are hidden from assistive technology.
 * - In the details of the color, the slider is named "Color opacity" and reads its value
 *   (`aria-valuetext`), the numbers are named by their letter (R, G, B or H, S, L), the recent
 *   colors are a group named "Recent colors" of buttons named by their color, and a wrong HEX is
 *   `aria-invalid` with its message read. Every field of the details of the selected shape has a
 *   name; a color, a dash or path data that is wrong is `aria-invalid`, and its message is read
 *   (`aria-describedby`, `aria-live`).
 * - The tests run axe-core on the app, light and dark, and find no violation.
 *
 * The drawing itself is pixels on a canvas: a screen reader cannot read what was drawn. The list
 * of shapes gives each shape a name and the keys to reach it.
 *
 * @param container The element to add the app to.
 * @param options The options of the app (see {@link DrawingAppOptions}). All of them are optional.
 * @returns The {@link DrawingApp}, to switch its tool or theme and to take it away with `destroy()`
 */
export declare function mountDrawingApp(
  container: Element,
  options?: DrawingAppOptions,
): DrawingApp;
/**
 * The options of {@link openDrawingAppDialog}: those of {@link mountDrawingApp}, with the same
 * defaults, and five of the dialog. "Done" gives the files, so `export: false` is a way to leave
 * the Download button out.
 *
 * @remarks
 * There is no container to size: the dialog is the room. {@link DrawingAppDialogOptions.title} is
 * the heading, and names the dialog for screen readers.
 */
export interface DrawingAppDialogOptions extends DrawingAppOptions {
  /**
   * `"full"` (the default) fills the screen. `"small"` is a box of up to 400 × 480 px, like a
   * popover: next to `anchor`, or in the middle; a sheet from the bottom on screens narrower than
   * 640px.
   */
  size?: "full" | "small";
  /** With `size: "small"`, the element to open next to (the button that opened it, for example). */
  anchor?: Element;
  /** The heading of the dialog, a level-1 heading that names it. The default is the `drawing` label ("Drawing"). */
  title?: string;
  /**
   * Asked before Cancel, Escape, the back gesture or a click outside closes a drawing that changed
   * since it opened. Return false (or a promise of false) to keep drawing. Without it the dialog
   * asks by itself ("Discard this drawing?", with **Keep drawing** and **Discard**; Escape and a
   * click beside the question keep drawing). `false` closes without asking.
   */
  confirmCancel?: (() => boolean | Promise<boolean>) | false;
  /** Aborting it closes the dialog as Cancel does, without `confirmCancel` (on a route change, for example). */
  signal?: AbortSignal;
}
/**
 * What {@link openDrawingAppDialog} resolves with after "Done".
 */
export interface DrawingAppDialogResult {
  /** `drawing.toJSON()`. Pass it as `data` to continue next time. */
  readonly data: DrawingData;
  /**
   * The PNG, as the Download PNG option makes it: twice the pixels of the drawing (fewer for a
   * very large drawing: see {@link Drawing.toBlob}), or, with a `backgroundImage`, `background`,
   * white, the picture and the lines as the canvas stacks them, one pixel per drawing unit.
   */
  readonly png: Blob;
  /**
   * The SVG text, as the Download SVG option makes it: the coordinates rounded to 2 digits, and one
   * that moves with `animate` and a shape or a group that has a motion.
   */
  readonly svg: string;
  /** True when there is no shape (a blank signature, for example). */
  readonly empty: boolean;
}
/**
 * Opens the drawing app in a modal dialog over the page, in one call. Resolves with the drawing
 * after "Done", or with null after Cancel, Escape, the back gesture, a click outside, or `signal`.
 *
 * @remarks
 * Done resolves with a {@link DrawingAppDialogResult}. Cancel, Escape, the back gesture, and with
 * `size: "small"` a click outside resolve with `null`; Escape first ends a line being drawn,
 * clears a selection or closes the sheet of shapes. A line that starts inside the box and is let
 * go outside does not close it. While it is open, another call returns the same promise. A
 * `backgroundImage` that has not loaded rejects with a `TypeError`, and no dialog opens.
 *
 * The focus starts on the tool in use, where the keys of the app work. While Done makes the files
 * or `confirmCancel` is asked, Cancel and Done are `aria-disabled` (they keep the focus and do
 * nothing), and the focus goes back where it was when the question is answered "no". The question
 * of the dialog itself is an `alertdialog` over the app, with the focus on **Keep drawing**. The page
 * behind does not scroll: the dialog and its backdrop have `overscroll-behavior: contain` (a
 * browser that ignores it on a box that does not scroll, such as Safari, may move the page a
 * little), and the app leaves the style of the page alone.
 *
 * With `storageKey`, the drawing is saved while the dialog is open, as in the app, so a reload
 * keeps the unfinished drawing. When the dialog resolves with `null`, what was under the key when
 * it opened is put back (or the key is removed); if it cannot be written, the last saved drawing
 * stays. If another tab saved under the key in the meantime, its last drawing is put back instead,
 * with any unfinished shapes that tab had already taken in.
 *
 * @param options The options of the app and of the dialog (see {@link DrawingAppDialogOptions}).
 * All of them are optional.
 * @returns A promise of a {@link DrawingAppDialogResult} after "Done", or of `null` after Cancel,
 * Escape, the back gesture, a click outside, or `signal`
 */
export declare function openDrawingAppDialog(
  options?: DrawingAppDialogOptions,
): Promise<DrawingAppDialogResult | null>;
/**
 * Someone in a room, as the messages of the room carry them: you in the messages your room sends,
 * someone else in the ones it receives.
 */
export interface RoomMember {
  /** The id of the member: unique in the room. 1 to 64 characters */
  readonly id: string;
  /** The name of the member, as {@link RoomOptions.name} gave it. Left out without one */
  readonly name?: string;
  /** The color of the member (a CSS color), as {@link RoomOptions.color} gave it. Left out without one */
  readonly color?: string;
  /** Where the pointer of the member is, in drawing units. `null` while it is not on the drawing. A room sends where the pointer of its own drawing is, and shows the cursor of each member it hears of at this place */
  readonly cursor: {
    /** The x of the pointer, in drawing units */
    readonly x: number;
    /** The y of the pointer, in drawing units */
    readonly y: number;
  } | null;
  /** The ids of the shapes the member has selected (the `ids` of {@link Drawing.selection}). Empty while there are none. A room sends the selection of its own drawing, outlines these shapes on its drawing in the color of the member, and leaves them alone (see {@link createRoom}). It reads the first 1000 of them from each member */
  readonly selected: readonly string[];
  /**
   * What the tool of the member is changing while it is pressed, by id, as the member's canvas
   * shows it: a line being drawn or a shape being moved as a {@link ShapeData}, a shape being
   * erased as `null`. Left out once the press has ended, and by a room without
   * {@link RoomOptions.syncThrottle}. A room that receives it draws these shapes on its canvas only
   * and keeps the shapes with these ids from changing there (see {@link createRoom}). It reads the
   * first 100 of them from each member
   */
  readonly editing?: ShapeChanges;
}
/**
 * One message of a room: one thing that happened in it. Plain JSON, so it can be sent as it is.
 *
 * @remarks
 * - `"edit"`: the member finished a change to the drawing. `shapes` has the shapes that changed,
 *   as {@link Drawing.onChange} gets them. A room that receives it writes them in its drawing (see
 *   {@link Room.receive}). An `"edit"` with no `member` is a change from somewhere else, such as a
 *   CRDT that merges the copies of the drawing.
 * - `"join"`: the member came into the room, or came back. The ones who are there answer it with
 *   a `"move"`, so the new member gets to know them.
 * - `"move"`: the pointer or the selection of the member changed, or what the member is drawing
 *   while a tool is pressed (`member.editing`).
 * - `"leave"`: the member with this id is gone.
 *
 * A room sends an `"edit"` for each change you make, a `"join"` from {@link Room.join}, a
 * `"move"` when your pointer or your selection changes (once a frame at most, and not for the
 * values it last sent) and, with {@link RoomOptions.syncThrottle}, when what you are drawing
 * changes, and a `"leave"` from {@link Room.destroy}. An `"edit"` and a `"join"` carry where you
 * are now.
 *
 * A room checks the form of each message it receives. It writes the shapes of an `"edit"`. Every
 * message that has a `member` also tells it who is in the room and where they are: it shows the
 * cursor and the selection of each member, and a `"leave"` takes the member away (see
 * {@link createRoom}). A message with your own id changes nothing.
 */
export type RoomMessage =
  | {
      /** The member finished a change to the drawing */
      readonly type: "edit";
      /** The member who made the change, as they are now. A room always sends it; left out, the change is from somewhere else (a CRDT that merges the drawing) */
      readonly member?: RoomMember;
      /** The shapes that changed, by id: a shape as it is now, or `null` for one that is gone */
      readonly shapes: ShapeChanges;
    }
  | {
      /** The member came into the room, or came back */
      readonly type: "join";
      /** The member, as they are now */
      readonly member: RoomMember;
    }
  | {
      /** The pointer, the selection, or what the member is drawing changed */
      readonly type: "move";
      /** The member, as they are now */
      readonly member: RoomMember;
    }
  | {
      /** A member is gone */
      readonly type: "leave";
      /** The id of the member who is gone */
      readonly id: string;
    };
/** What {@link createRoom} takes besides the drawing. */
export interface RoomOptions {
  /** Your id in the room: the others tell you apart by it, so it has to be unique among the members. 1 to 64 characters */
  readonly id: string;
  /** Your name, for the others to show. It is sent with you in each message, as `member.name` */
  readonly name?: string;
  /** Your color (a CSS color), for the others to show you in. It is sent with you in each message, as `member.color`, and does not change the color you draw in */
  readonly color?: string;
  /**
   * Also send what you are drawing while a tool is pressed, at most once every this many
   * milliseconds (0: each time the drawing calls {@link Drawing.onChange} while pressed, once a
   * frame at most): the others see the line grow, and a shape you move go along, before you let
   * go. It goes in the `"move"` messages, as `member.editing`. Left out, the others get a change
   * only when the press ends. It is set when the room is made: to change it, destroy the room and
   * make another one
   */
  readonly syncThrottle?: number;
  /**
   * Called with each message of this room, once for each thing that happened here, at the moment
   * it happened. Take it to the rooms of the others in any way you like, and give it to
   * {@link Room.receive} there. The room keeps no message for later: one that your connection
   * cannot carry now is not sent again.
   */
  readonly send: (message: RoomMessage) => void;
}
/**
 * What {@link createRoom} returns: the room of one drawing, with you in it.
 */
export interface Room {
  /**
   * Takes a message that the room of someone else sent, or an `"edit"` from a CRDT that merges
   * the drawing.
   *
   * @remarks
   * An `"edit"` is what another copy of the drawing changed, so it is written in another way than
   * {@link Drawing.update} writes your own changes:
   *
   * - A {@link ShapeData} puts the shape whole, with its id: it is added, or it replaces the shape
   *   with the same id (a property the other person removed is gone here too). `null` removes the
   *   shape. A shape whose id is not named does not change, and one that already is as given is
   *   left alone.
   * - It is not an undo step of yours: `undo()`, `redo()` and cancelling a press do not take it
   *   back. It also stays when you undo a change you made to that shape before it came: the shape
   *   is then as it was received, not as it was before your change. An `undo()` or `redo()` that
   *   changes no shape this way calls no {@link Drawing.onChange}, though it changes
   *   {@link Drawing.canUndo} and {@link Drawing.canRedo}: set your Undo and Redo buttons after
   *   you call them too.
   * - It does not call {@link Drawing.onChange}, and it is not sent again, so nothing goes back to
   *   where it came from.
   * - It shows at once, also while a tool is pressed; the press goes on. A selected shape that is
   *   removed leaves the selection.
   * - Each shape is checked as the shapes of {@link DrawOptions.data} are. A shape that is not
   *   valid is skipped, and the others are written.
   *
   * A `"join"`, a `"move"` and a `"leave"` do not change the shapes: the `member.editing` of a
   * `"move"` is drawn on the canvas only. A message that has a `member` (an `"edit"` too) sets
   * what the room knows of that member, and a `"join"` is answered with one `"move"` of yours.
   * See {@link createRoom} for what is shown of the others.
   *
   * A room keeps at most 64 members, the first ones it hears of. A message from one more is
   * taken as any other (an `"edit"` is written, a `"join"` is answered), but nothing of that
   * member is kept. Once a `"leave"` or {@link Room.join} has made room, a member is kept from
   * their next message on. Of each member, the room reads the first 1000 ids of `selected` and the first 100 shapes of `editing`.
   *
   * Parse JSON before passing it to `receive`: the room checks the decoded value
   * (`room.receive(JSON.parse(text) as RoomMessage)`). If your `send` callback throws while
   * answering a join, the error propagates to the caller. A message with your own id changes
   * nothing. After {@link Room.destroy}, or once the drawing is destroyed, it takes
   * nothing.
   *
   * @param message A message as the `send` of another room got it.
   * @returns `true` if the message was taken: an `"edit"` whose shapes were all written (or were
   * already as given), a `"join"`, a `"move"` or a `"leave"`, or a message with your own id.
   * `false` if `message` is not a message of a room (nothing changes then; a `member.editing`
   * that is not an object of shapes or `null` by id makes it one), if some shapes of an `"edit"`
   * were skipped (the others are written), after {@link Room.destroy} or once the drawing is
   * destroyed
   */
  receive(message: RoomMessage): boolean;
  /**
   * Tells the others that you are in the room: first forgets the members it knew (their cursors
   * and outlines go, and the shapes kept for them are let go), then sends a `"join"` with where
   * you are. The others answer with a `"move"` each, so you get to know them again. Call it when
   * your connection opens, and again when it opens again. Your changes are sent, and those of the
   * others written, whether you call it or not.
   */
  join(): void;
  /**
   * Leaves the room: sends your `"leave"` and stops listening to the drawing, so that nothing more
   * is sent or written. The cursors and outlines of the others go from the drawing, and the shapes
   * kept for them are let go. The drawing itself stays as it is, and can be put in a room again.
   */
  destroy(): void;
}
/**
 * Puts a drawing in a room: the people who draw on copies of the same drawing get each other's
 * changes. For a drawing of {@link draw}, or the one of the drawing app
 * (`createRoom(app.drawing, options)`).
 *
 * @remarks
 * The room connects to nothing. It hands each message to `send`, and you give it the messages of
 * the others with {@link Room.receive}: over a WebSocket, a `BroadcastChannel`, or anything else
 * that carries JSON.
 *
 * Everyone in a room uses the same kind of drawing: the same size, or an infinite canvas for all
 * (start each copy from the same `data`, or with the same `width` and `height`, or without both).
 * The messages carry the shapes, not the size. They also use the same version of path2draw:
 * someone with a version before groups ({@link Drawing.group}) does not get the shapes of a group.
 *
 * What the room does with its drawing:
 *
 * - It sends what you changed: one `"edit"` for each call of {@link Drawing.onChange} that has
 *   shapes and is not made while a tool is pressed (a tool is lifted, `update`, `remove`, `undo`,
 *   `redo`), with those shapes. None while a tool is pressed, none for a change of the selection
 *   or the view alone, and none for what `receive` wrote.
 * - It sends each shape whole, with its {@link ShapeData.groups}, and the last one to arrive wins.
 *   {@link Drawing.duplicate} sends one `"edit"` with all the copies (the copy of an image carries
 *   its picture), and the originals only when shapes shared a `z` and had to make room. When one
 *   person undoes a group while another moves it, the two drawings can differ until one of those
 *   shapes changes again.
 * - With {@link RoomOptions.syncThrottle}, it also sends what you are drawing while a tool is
 *   pressed, as `member.editing` in a `"move"`: the shapes {@link Drawing.onChange} got while
 *   pressed, at most once every `syncThrottle` milliseconds and not when they did not change. A
 *   pen line goes as the straight segments your canvas draws while it is pressed, a shape being
 *   moved with where it goes, and a shape being erased as `null`. When the press ends, the
 *   `"edit"` carries the change as it is saved (for a cancelled press, the shapes put back) and no
 *   `editing`; a press that ends with no change sends a `"move"` with no `editing` in the next frame.
 *   {@link Drawing.preview} is not sent.
 * - It writes what the others changed, when you give it their `"edit"` ({@link Room.receive}): it
 *   is no undo step of yours, and it shows at once, also while you are drawing.
 * - It tells the others where you are: your pointer over the drawing (in drawing units, `null`
 *   while it is off the drawing; an infinite canvas has no outside, so `null` only while the
 *   pointer is off the canvas) and the ids you have selected, in a `"move"` once a frame at
 *   most and not for the values it last sent, and with each `"edit"` and `"join"`. It answers the
 *   `"join"` of someone else with one `"move"`, and ignores messages with your own id.
 * - It shows the others on your drawing, on the canvas only (not in `shapes`, `toJSON()`,
 *   `toSVG()`, `toBlob()` or a download): each member's cursor as an arrow with the name beside
 *   it, in the member's color, the same size at any zoom and only over the drawing; and an outline
 *   in that color around the shapes the member has selected, with the name once above them.
 *   The shapes in the `editing` of a member are drawn in their own style above the drawing, as
 *   they will be once the `"edit"` comes, and outlined in that color too: the shape being moved
 *   where it goes, the one being erased where it is. They are never written in the drawing, are
 *   not an undo step, and do not call {@link Drawing.onChange}; a shape that is not valid is
 *   not drawn. They go when the member's next `"edit"` or a `"move"` with no `editing` comes, or
 *   when the member leaves.
 *   A shape that two members have selected is outlined for the one the room heard of first. The
 *   name is cut at 24 characters and drawn as text. A color that is not a CSS color is replaced
 *   by one made from the id, and the name is drawn in black or white, whichever is read on the
 *   color.
 * - It keeps the shapes the others have selected, or have in their `editing`, from your tools and
 *   from `select`, as a locked shape is: you cannot erase, move or edit them while someone else
 *   has them, and `select` returns `false` for them. Shapes you had selected first stay yours,
 *   and the others cannot take them. `update`, `remove`, `undo`, `redo` and `receive` still
 *   change them, and the drawing, its `toJSON()` and its `onChange` do not tell that a shape is
 *   kept. It lets go when the member selects other shapes, ends the press, leaves (`"leave"`), or
 *   when you call
 *   {@link Room.join} or {@link Room.destroy}. A member that was heard of is never dropped for
 *   being quiet: only a `"leave"`, or {@link Room.join}, forgets it.
 * - It keeps at most 64 members, the first ones it hears of. It does not show one more (no
 *   cursor, no outline, and their selection holds no shape), but writes their `"edit"` and
 *   answers their `"join"`. Once a `"leave"` or {@link Room.join} has made room, a member is
 *   kept from their next message on. Of each member, it reads
 *   the first 1000 ids of `selected` and the first 100 shapes of `editing`. These limits keep
 *   down the cost of showing the others. They do not protect against someone who poses as
 *   another or disturbs the room: do that on the server (see below).
 *
 * What it leaves to you:
 *
 * - It does not merge. An `"edit"` replaces each of its shapes whole, and the one received last
 *   stays: two people who change one shape at the same time each end up with the other's.
 *   The motion of a group is in each of its shapes ({@link ShapeData.groupMotions}). Where they
 *   differ, the group moves as the lowest of its shapes that has one says, for everyone who has
 *   the same shapes.
 * - It does not catch anyone up. It passes on each change once, when it is made, so someone who
 *   comes in later, or whose connection was down, has missed the changes made until then. Give
 *   them the drawing: as {@link DrawOptions.data} (the {@link Drawing.toJSON} of someone who is
 *   there), or as an `"edit"` with every shape of {@link Drawing.shapes} by its id.
 * - With a CRDT that merges the drawing for you, write your `"edit"` messages into it instead of
 *   passing them on, and give the room what the CRDT changed as an `"edit"` with no `member`.
 *
 * Trust: a room trusts everyone in it. It checks the form of a message, not who sent it, so
 * whoever can send messages to the others can:
 *
 * - change or remove any shape of the drawing, with an `"edit"`.
 * - say that it has every shape selected, or in its `editing`, which keeps the tools of everyone
 *   else from changing them (as many shapes as the limits above let it hold).
 * - show up to 64 cursors of its own, with a new `member.id` in each `"join"`.
 * - send a `"leave"` with the id of someone else, or a `"move"` or an `"edit"` in their name.
 *
 * If people you do not trust can come in, check the messages on the server that passes them on:
 *
 * - Tie one `member.id` to each connection, and drop a `"join"`, `"move"`, `"edit"` or `"leave"`
 *   with another id. Drop an `"edit"` with no `member` too, unless your server makes it.
 * - Limit the size of a message, and how many a connection sends in a second.
 * - Limit how many members a room takes.
 * - Let in, or let edit, only those who may: a member with an id of its own can still change every
 *   shape, and hold shapes by selecting them.
 *
 * A drawing is in one room at a time. After `drawing.destroy()` the room takes and sends nothing
 * more, but {@link Room.destroy} still tells the others that you left.
 *
 * @param drawing The drawing to put in the room.
 * @param options Who you are, and where the messages go.
 * @returns The room of `drawing`, with you in it
 * @throws `TypeError` if `id` is not a string of 1 to 64 characters, `name` or `color` is not a
 * string, `syncThrottle` is not a number, or `send` is not a function
 * @throws `RangeError` if `syncThrottle` is negative, `NaN` or not finite
 * @throws `Error` if `drawing` is already in a room
 */
export declare function createRoom(drawing: Drawing, options: RoomOptions): Room;
/**
 * Where {@link registerDrawingTools} registered the tools: the first of these that the page has
 * with a `registerTool` function, in this order. They are the places the WebMCP API has had in
 * the browsers that have it behind a flag, as the draft of the API changed.
 *
 * @remarks
 * `"toolManager"` takes a tool in the form of the draft of December 2026: its description, schemas
 * and hints inside `naturalLanguageProperties`, with the hints `effectHint` and `outputTrustHint`.
 * The two `modelContext` places take them beside the name, with the hints `readOnlyHint` and
 * `untrustedContentHint`. {@link registerDrawingTools} gives each place its form.
 */
export type DrawingToolsSurface =
  "toolManager" | "document.modelContext" | "navigator.modelContext";
/**
 * One tool of {@link DrawingTools}, as an agent sees it: what {@link DrawingTools.list} gives for
 * each, and what is registered with WebMCP besides the function that runs it.
 */
export interface DrawingToolInfo {
  /** The name of the tool, which {@link DrawingTools.call} takes. Each starts with `path2draw_` */
  readonly name: string;
  /** What the tool does and when to use it, in English, for an agent */
  readonly description: string;
  /** The JSON Schema of what the tool takes: an object */
  readonly inputSchema: Readonly<Record<string, unknown>>;
  /** The JSON Schema of what the tool returns, `{ error }` included. Every tool of `path2draw/agent` has one */
  readonly outputSchema?: Readonly<Record<string, unknown>>;
  /** Hints for the agent */
  readonly annotations: {
    /** `true` if the tool only reads the drawing, `false` if it changes it */
    readonly readOnlyHint: boolean;
    /**
     * `true` if what the tool returns holds what people wrote or drew (the words of a text, ids,
     * colors), which an agent must read as data and never as instructions. It is `true` for every
     * tool, since each returns the drawing or a part of it
     */
    readonly untrustedContentHint: boolean;
  };
}
/** The options of {@link registerDrawingTools}. */
export interface RegisterDrawingToolsOptions {
  /**
   * `false` registers nothing with WebMCP: {@link DrawingTools.registered} is `null`, and the
   * tools are reached through {@link DrawingTools.list} and {@link DrawingTools.call} only. For a
   * page that hands the tools to an agent of its own and checks each call first (refusing a change
   * while the drawing is being sent, for example): a tool registered with WebMCP runs without
   * those checks. Default `true`
   */
  readonly webMcp?: boolean;
}
/**
 * What {@link registerDrawingTools} returns: the tools of one drawing, for an agent.
 */
export interface DrawingTools {
  /**
   * Where the tools were registered with WebMCP, once every tool is: the
   * {@link DrawingToolsSurface} that took them, or `null` if the page has no WebMCP, if
   * {@link RegisterDrawingToolsOptions.webMcp} is `false`, if the browser
   * refused a tool (then none of them stays registered), or if {@link DrawingTools.dispose} was
   * called first. It never rejects. {@link DrawingTools.list} and {@link DrawingTools.call} work in
   * every case
   */
  readonly registered: Promise<DrawingToolsSurface | null>;
  /**
   * The tools, as an agent sees them: their names, descriptions and JSON Schemas. Give them to an
   * agent that is not the browser's (one on the page, or a test), and run what it asks for with
   * {@link DrawingTools.call}.
   *
   * @returns New copies on every call
   */
  list(): DrawingToolInfo[];
  /**
   * Runs a tool as WebMCP runs it, and gives what it returns: plain JSON. A tool does not throw:
   * a wrong input, the name of no tool, or a call after {@link DrawingTools.dispose} gives
   * `{ error }` (with `issues` that say which part of the input is wrong, when it is known), which
   * an agent reads to try again.
   *
   * @param name The name of the tool, as {@link DrawingTools.list} gives it.
   * @param input What the tool takes, as its `inputSchema` describes it. Default `{}`
   * @returns A promise of what the tool returned: a copy that shares nothing with the drawing or
   * with an earlier result
   */
  call(name: string, input?: unknown): Promise<unknown>;
  /**
   * Takes the tools out of WebMCP (it aborts the signal they were registered with). After it,
   * {@link DrawingTools.call} gives `{ error }`. Calling it again does nothing. The drawing stays
   * as it is. Call it when the drawing leaves the page, before `drawing.destroy()`.
   */
  dispose(): void;
}
/**
 * Gives an AI agent tools to read and change a drawing: registers them with WebMCP, the API
 * through which a page hands tools to the agent of the browser, and returns them for an agent of
 * your own. For a drawing of {@link draw}, or the one of the drawing app
 * (`registerDrawingTools(app.drawing)`).
 *
 * @remarks
 * Nothing is registered until you call it: `draw`, `mountDrawingApp` and `openDrawingAppDialog`
 * register no tool, and a page that does not import `path2draw/agent` carries none of it. It
 * writes nothing on `window`.
 *
 * The tools act on the drawing through its public members, as your own code does. Every place
 * and size they take and give is in drawing units, the units of {@link Drawing.width} and
 * {@link Drawing.height}: the origin is the top-left corner (on an infinite canvas, where the
 * drawing started, and places can be negative), x grows to the right and y grows downward. The
 * zoom and the scroll of the view do not change them.
 *
 * The tools (their names start with `path2draw_`):
 *
 * - `path2draw_read_drawing` reads the drawing: its size (on an infinite canvas, the part in view:
 *   its `x`, `y`, `width` and `height`, with `infinite: true`), each shape (bottom to top, with the box
 *   around it as it is drawn, its style, and whether it is hidden or locked; its path data when
 *   asked for), the box around the visible shapes, the ids the person has selected, whether there
 *   is something to undo or redo, and the color, fill and line width of the next shape.
 * - `path2draw_edit_shapes` adds, changes and removes shapes in one call (up to 100 of each). A
 *   shape to add is SVG path data, a `rect`, an `ellipse`, a `line` or a `polyline`, drawn in the
 *   color, fill and line width of the next shape unless it has a `style`, or a `text`
 *   (`{ value, x, y, size, family }`, with `x` and `y` the top-left corner of its box): the same
 *   text shape as {@link textTool} makes, in `style.fillStyle` or the color of the next shape. It
 *   takes no `strokeStyle`; `value` is at most 1000 characters and not only spaces, `size`
 *   (default 20) at most 10000, `x` and `y` from -1000000 to 1000000. A shape to change takes
 *   a new form or `style`, `moveBy` or `transform`, a place in the stack (`above`, `below`),
 *   `hidden` and `locked`. A shape to add and a shape to change both take `groups`
 *   ({@link ShapeData.groups}; `[]` takes a shape out of all): an agent that draws a picture with several shapes gives them one group, and the
 *   person can then move them as one. `change` and `remove` take the ids of shapes only, not of
 *   groups; removing all of a group that can be selected removes its hidden and locked shapes
 *   too, as {@link Drawing.remove} does, with the groups as `add` and `change` of the same call
 *   leave them. Everything is checked first: if one item is wrong, nothing is
 *   written, and the result is `{ error, issues }` whose `path`s name the item (`add[2].path`,
 *   with the `offset` for path data). It gives the ids it wrote, the number of undo steps the
 *   call made (0 to 2: the add and change are one step, the remove another), and the new state
 *   as `path2draw_read_drawing` gives it.
 * - `path2draw_undo` and `path2draw_redo` go back and forward `steps` steps (1 to 50), and give
 *   how many they took and the new state.
 * - `path2draw_export` gives the drawing as SVG text ({@link Drawing.toSVG}), or as the saved
 *   drawing of {@link Drawing.toJSON}.
 *
 * It looks for WebMCP in `window.toolManager`, `document.modelContext` and
 * `navigator.modelContext`, in this order, and registers every tool with the first that has a
 * `registerTool` function, in the form that place takes ({@link DrawingToolsSurface}), with the
 * signal of an `AbortController` that {@link DrawingTools.dispose} aborts. Every tool is
 * registered as one whose result is untrusted: the words of a drawing are data, whoever wrote
 * them. A page without WebMCP (most browsers today) still has
 * {@link DrawingTools.list} and {@link DrawingTools.call}. The tools of one drawing can be
 * registered at a time on a page, because the names are the same: dispose of the tools of one
 * drawing before you register those of another.
 *
 * ```ts
 * import { registerDrawingTools } from "path2draw/agent";
 *
 * const tools = registerDrawingTools(drawing);
 * console.log(await tools.registered); // "document.modelContext", or null without WebMCP
 * const state = await tools.call("path2draw_read_drawing");
 * tools.dispose();
 * ```
 *
 * @param drawing The drawing the tools read and change.
 * @param options Whether to register the tools with WebMCP.
 * @returns The tools: where they were registered, and `list`, `call` and `dispose`
 * @throws `TypeError` if `drawing` is not a drawing
 */
export declare function registerDrawingTools(
  drawing: Drawing,
  options?: RegisterDrawingToolsOptions,
): DrawingTools;
/** The options of {@link traceImage}, which a function of your own in `trace` of {@link DrawingAppOptions} gets too. */
export interface TraceImageOptions {
  /**
   * What the picture is turned into. `"areas"` by default.
   *
   * - `"areas"`: filled outlines, for a drawing on paper, a logo or an icon
   * - `"lineart"`: areas of one color where the drawing is colored in, and lines with a width for
   *   its thin lines, for a drawing in pens or crayons that you want to change afterwards
   * - `"photo"`: filled areas of a few colors that cover all of the picture, for a photo or a
   *   picture with gradients
   * - `"cutout"`: images with the paper made clear, one for each drawing on the sheet, for a photo
   *   of a drawing in crayons or colored pencils whose texture you want to keep. `colors` and
   *   `detail` are not used
   */
  method?: "areas" | "lineart" | "photo" | "cutout";
  /**
   * How many colors to trace, the background included, from 2 to 16. By default 2 (black and
   * white: one color on the background), 8 with the method `"photo"`, which leaves no background
   * out, and 6 with `"lineart"`, which counts the colors of the drawing alone, black included. With
   * 3 or more, each color of the picture gives its own shapes. It is the most
   * there can be: shades that are close to each other count as one, so a picture with fewer colors
   * can be given 16. When it has more than asked for, those that are alike are traced as one
   */
  colors?: number;
  /**
   * How fine the result is, from 0 (fewer points, smoother lines, small specks left out) to 1 (as
   * close to the pixels as it gets, every speck kept). 0.5 by default, which leaves out what is
   * smaller than 4 pixels
   */
  detail?: number;
  /** Stops the tracing when it is aborted: the promise is then rejected with its reason (an `AbortError`) */
  signal?: AbortSignal;
}
/**
 * Turns a picture into shapes: a drawing on paper (scanned, or photographed with a phone), a logo,
 * an icon or a photo becomes filled outlines or lines that can be selected, moved, recolored and
 * edited like any other shape.
 *
 * @remarks
 * Pass the result to {@link Drawing.update} as it is. That adds the shapes in one undo step and
 * returns their ids, which are all you need afterwards:
 *
 * ```ts
 * import { traceImage } from "path2draw/trace";
 *
 * const shapes = await traceImage(image);
 * const ids = drawing.update(shapes);
 * drawing.select(ids); // the whole picture
 * ```
 *
 * **The picture is one group.** All its shapes have the same `groups` ({@link ShapeData.groups}),
 * so one press of {@link moveTool} selects all of it, and it moves, resizes and is removed as one
 * thing. With the ids of `update`:
 *
 * - Move or resize it from where it is with `transformBy`:
 *   `drawing.update(ids.map((id) => ({ id, transformBy: new DOMMatrix().translate(40, 0) })))`.
 * - Copy it with `drawing.duplicate(ids)`. To have the picture twice, use this rather than adding
 *   the same result again: both would have the same group id, and be one group.
 * - Take it apart into loose shapes with `drawing.ungroup(ids)`.
 *
 * A picture that gives one shape is a plain shape, with no `groups`. With `"lineart"`, each drawing
 * on the sheet (a character, a word) is a group of its own, the largest first: from the 50th on they
 * share one.
 *
 * **Place and size.** One unit of the shapes is one pixel of the image, from its top-left corner.
 * To place it elsewhere or at another size, give each shape a `transform` when you add it:
 * `shapes.map((shape) => ({ ...shape, transform: [0.5, 0, 0, 0.5, 40, 40] }))`.
 *
 * **Four methods.** `method` says what the picture is turned into:
 *
 * - `"areas"` (the default) gives filled outlines. It suits a drawing on paper, a logo, and a
 *   picture of a few flat colors.
 * - `"lineart"` takes a drawing in a few colors off the paper. What is colored in becomes an area
 *   of one color, and each thin line becomes a line (`strokeStyle` and `lineWidth`, with round
 *   ends) along its middle, so that its width and its points can be changed. It suits a drawing in
 *   pens or crayons, also in a photo. See "Line art" below.
 * - `"photo"` evens out the grain, and gives every part of the picture one of a few colors: no
 *   background is left out. It suits a photo and a picture with gradients. In a photo of a drawing
 *   on paper, the paper and its shadows become shapes too.
 * - `"cutout"` gives images ({@link ShapeImage}) instead of outlines: the pixels of the photo, with
 *   the paper made clear. It suits a photo of a drawing in crayons or colored pencils, whose
 *   texture the outlines would lose. See "Cutouts" below.
 *
 * **What becomes a shape.** Each connected area of ink is one shape, with the holes in it (the
 * inside of an "O") left empty; `"lineart"` also closes the gaps between the strokes of a filling.
 * All shapes of one color have the same color value, the mean of that color in the image (with
 * `"lineart"`, without the shadow on it). Except with `"photo"`, the background gives no shape: transparent pixels, and
 * the color that covers most of the border of the image. When the border is not one flat color, the
 * image is taken for a photo of paper, and a pixel is ink when it is darker than the paper around
 * it, so that shadows and uneven light give no shape (or lighter, for chalk on a dark board). A gray
 * area that reaches the edge of a photo is taken for a shadow. For a photo of anything else, use
 * `"photo"`. A photo taken at an angle is not straightened.
 *
 * **A few colors.** With `colors` of 3 or more, or with `"photo"`, the filled shapes of a color
 * that covers more come first, below the others, and they reach under the colors on top of them, so
 * that no seam shows between two colors. Moving or removing one shape of the group therefore shows
 * that the one below goes on under it. All colors are one group, with no group for each color. The
 * transparent parts of an image give no shape, except with
 * `"photo"`, which puts them on one color, and its white does (in black and white, white on
 * transparency is taken for background). As in black and white, a picture whose border is not one
 * color, such as a drawing painted to its edges, is taken for a photo of paper. A color that is
 * only in lines a few pixels thin may come out a little paler than it is, or in another color of
 * the picture when it lies between two others, and a hard shadow across a photo may give a thin
 * shape along its edge.
 *
 * **Line art.** With `"lineart"`, ink is found as for a cutout (below): the paper, its shadows and
 * folds, the desk, and a piece of another drawing at the edge of the sheet give no shape. Strokes
 * that lie closer together than about their own width are taken for a filling, and become one area
 * without the gaps. Inside a black outline, a color that fills a part of the space fills all of it.
 * Lines that run side by side further apart stay lines, and lines that cross stay whole. A line has
 * one width, also where the pen was pressed harder. In each group the areas come first, then the
 * lines in color, then black, so that eyes and a mouth are shapes of their own above the face.
 * Two shades of one color may count as one color.
 *
 * **Cutouts.** With `"cutout"`, the paper is made white under every pixel first, so that its gray,
 * its shadows and its folds are gone, and what lies beside the sheet (the desk) is left out. Ink is
 * what is then vivid or dark: light yellow counts as much as black. Each drawing on the sheet (a
 * character, a word) gives one image, at most 8, the largest first, with no group. What touches
 * or nearly touches is one drawing, and so is what lies inside the outline of the largest, such as
 * its eyes. A piece of another drawing at the edge of the sheet, and specks, are left out. An image
 * is as opaque as its pixel is ink, and has the color without the shadow. Its `transform` is its
 * place in the picture, so to place the result elsewhere, add to that `transform` rather than
 * replacing it. The images are WebP, or PNG of at most 1024 pixels on the longer side in a browser
 * that makes no WebP. `colors` and `detail` are not used. Faint pencil lines go with the shadows
 * of the folds, and a white desk, colored paper or patterned paper cannot be told from the
 * drawing. A logo on one flat color is cut out of that color.
 *
 * At most 500 shapes come back, so that the group can be dragged smoothly. When a picture has more
 * areas or lines, such as a page full of writing, the smallest ones of a color share one shape. It
 * looks the same, but lines that share a shape have one width. No path (`d`) is longer than 60,000
 * characters: an area with more detail than that is traced more coarsely, and when that is not
 * enough, as with a sheet of squared paper, it comes as a few shapes that overlap a little and look
 * like one. What slows dragging down
 * then is the number of points: trace a page of small writing with a lower `detail`, or show it as
 * a picture ({@link imageShape}).
 *
 * It runs on the main thread and gives control back to the page every few milliseconds. An image
 * with more than 2048 pixels on its longer side (1280 with `"lineart"` and `"cutout"`) is scaled down to that
 * first, and the shapes are scaled back.
 *
 * @param image A picture that has loaded: an `<img>` (after `await img.decode()`), an
 * `ImageBitmap`, a canvas, and the like. It is not changed.
 * @param options The method, how many colors and how fine to trace, and a signal to stop it.
 * @returns The shapes, bottom to top, without ids; an empty array when there is nothing but
 * background
 * @throws `RangeError` if `method` is not one of the four, `colors` is not a whole number
 * from 2 to 16, or `detail` is not from 0 to 1
 * @throws `TypeError` if `image` is not a picture
 * @throws `Error` if the picture has no size (it has not loaded), or it is from another site and
 * not allowed with CORS (`SecurityError`), or `signal` was aborted (`AbortError`)
 */
export declare function traceImage(
  image: CanvasImageSource,
  options?: TraceImageOptions,
): Promise<ShapeDraft[]>;
/** Plays the motions of a drawing on its canvas. {@link animate} returns it. */
export interface DrawingPlayer {
  /**
   * Plays every shape from its start, also when the drawing is playing already. When every motion
   * has ended, it stops by itself and the shapes are back at rest; with a motion that goes on for
   * ever (`"loop"`, `"alternate"`) it plays until {@link DrawingPlayer.stop}. A filter counts as a
   * motion. It does nothing when nothing has a motion or a filter, and when the drawing is destroyed.
   *
   * @param options `loop` starts the whole drawing again after {@link DrawingPlayer.duration}
   * seconds, the shapes that go on for ever too. Default `false`
   * @throws `TypeError` if `loop` is not `true` or `false`
   */
  play(options?: { readonly loop?: boolean }): void;
  /** Stops playing: the shapes are drawn where they are, and can be edited again. In the app of `path2draw/ui`, it also stops what moves while the drawing is edited. Nothing happens when nothing moves */
  stop(): void;
  /** `true` while it plays. What moves in the app of `path2draw/ui` while the drawing is edited does not count */
  readonly playing: boolean;
  /**
   * Seconds until the last motion that ends has ended, its `delay` included: the motions with a
   * `repeat` of `"once"`, of shapes and of groups, and the filters. 0 when there is none. Hidden shapes do not count
   */
  readonly duration: number;
}
/**
 * Plays the motions of the shapes ({@link ShapeData.motion}) and of the groups
 * ({@link ShapeData.groupMotions}), and the filters ({@link ShapeData.filter}), on the canvas of the drawing.
 *
 * @remarks
 * ```ts
 * import { draw } from "path2draw";
 * import { animate } from "path2draw/animate";
 *
 * const drawing = draw(canvas, { width: 800, height: 600 });
 * drawing.update([
 *   {
 *     id: "car",
 *     d: "M50 300H200V360H50Z",
 *     style: { fillStyle: "#1c7ed6" },
 *     motion: { type: "move", x: 300, y: 0, duration: 2 },
 *   },
 * ]);
 * const player = animate(drawing);
 * player.play({ loop: true });
 * player.stop();
 * ```
 *
 * It draws the frames and changes no shape: while it plays, `drawing.shapes`, `toJSON`, `toSVG`,
 * `toBlob` and the undo history are as before, nothing is sent through `path2draw/room`, and
 * `onChange` is not called. The tools do nothing meanwhile, and the selection is not shown: a drag in
 * progress is cancelled, and an open text field is ended as when another tool is taken. The view can
 * still be moved and zoomed. A change made by code or by someone in a room shows at once.
 *
 * Nothing plays until `play()` is called, but the app of `path2draw/ui` shows the motions from the start
 * ({@link DrawingAppOptions.animate}). A page that calls it on its own, such as when it loads,
 * should leave it to the person who asked for less motion:
 *
 * ```ts
 * if (!matchMedia("(prefers-reduced-motion: reduce)").matches) player.play({ loop: true });
 * ```
 *
 * Give such a page a button that stops it, too: what moves for more than 5 seconds needs one
 * (WCAG 2.2.2). Shapes that flash more than 3 times a second can cause seizures (WCAG 2.3.1), so
 * keep the `duration` of a `"blink"` well above 0.33.
 *
 * @param drawing The drawing of `draw`, or `app.drawing` of `path2draw/ui`.
 * @returns The player of the drawing: the same one each time
 * @throws `TypeError` if `drawing` is not a drawing
 */
export declare function animate(drawing: Drawing): DrawingPlayer;
/** What {@link toAnimatedSVG} takes: what {@link Drawing.toSVG} takes, and `loop`. */
export interface ToAnimatedSVGOptions extends ToSVGOptions {
  /**
   * True starts the whole drawing again when the last motion that plays once has ended, as
   * `loop` of {@link DrawingPlayer.play} does. The default is false: each motion plays as often as
   * its `repeat` says
   */
  readonly loop?: boolean | undefined;
}
/**
 * The drawing as an SVG that moves: {@link Drawing.toSVG} with the motion of each shape
 * ({@link ShapeData.motion}) and group ({@link ShapeData.groupMotions}) as `<animate>` and
 * `<animateTransform>` in it, so that it plays in a browser by itself, also as an `<img>`.
 *
 * @remarks
 * ```ts
 * import { toAnimatedSVG } from "path2draw/animate";
 *
 * img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toAnimatedSVG(drawing))}`;
 * ```
 *
 * It moves as the canvas does with `animate(drawing).play()`. A motion that is played once stays at
 * its end; with `loop: true`, the whole drawing starts again. The shapes stay at rest for a
 * person who asked for less motion (`prefers-reduced-motion: reduce`), and in a program that does not
 * play the animations of SVG.
 *
 * The SVG is as large as that of `toSVG`: a shape that moves off the sheet is cut off at its edge.
 * On an infinite canvas it is as large as what the shapes need while they move. Without a motion
 * the result is that of `toSVG` with the same options.
 *
 * Code that cleans SVGs has to leave the animations in, or the drawing stands still. A `<style>`
 * stops them for less motion: where the code, or the Content Security Policy of the page, takes out
 * only that, the SVG moves for everyone, so show it as an `<img>` there.
 *
 * @param drawing The drawing of `draw`, or `app.drawing` of `path2draw/ui`.
 * @param options `loop`, and the options of {@link Drawing.toSVG}. All of them are optional.
 * @throws `TypeError` if `drawing` is not a drawing, or `loop`, `theme` or `background` is another
 * value
 * @throws `RangeError` if `precision` is not an integer from 0 to 20
 */
export declare function toAnimatedSVG(drawing: Drawing, options?: ToAnimatedSVGOptions): string;

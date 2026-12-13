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
 * Thrown by {@link Drawing.add}, {@link Drawing.preview}, {@link Drawing.update} and {@link draw}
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
 * `true` if `error` is a {@link ValidationError} thrown by `drawing.add`, `drawing.preview`,
 * `drawing.update` or `draw` for invalid path data, an invalid style, or `data` that is not a
 * saved drawing. It narrows the type so that `error.issues` (including `path`, `message`, `code`
 * and `offset`) can be read without a cast, even across multiple copies of the package.
 */
export declare function isValidationError(error: unknown): error is ValidationError;
/**
 * A tool for {@link Drawing.tool}: it decides what a press and drag on the canvas do. Make one with
 * {@link penTool}, {@link lineTool}, {@link polylineTool}, {@link shapeTool}, {@link eraserTool},
 * {@link moveTool} or {@link editTool}.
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
 * - {@link eraserTool}: removes every shape it touches; with `part: true` it erases the part of a
 *   line it touches and leaves the rest.
 * - {@link moveTool}: selects the pressed shape and moves it; its corner handles resize it.
 * - {@link editTool}: selects the pressed shape and shows its points as handles to drag.
 *
 * The color, the fill and the width of the next shape are {@link Drawing.color},
 * {@link Drawing.fill} and {@link Drawing.lineWidth}. Set them from your color picker; there is no
 * need to make the tool again. A tool made with its own `strokeStyle`, `fillStyle` or `lineWidth`
 * uses that instead. The sizes in tool options are in drawing units, except where an option says
 * CSS pixels.
 *
 * A tool of your own is ordinary pointer code. Set `drawing.tool = null` so that no built-in tool
 * reacts, listen to the canvas, convert each event with {@link Drawing.pointOf}, show a draft with
 * {@link Drawing.preview} on `pointermove` (it is not in `paths`, is not an undo step and fires no
 * `"change"`), and finish with {@link Drawing.add} on `pointerup`, which is one undo step and
 * clears the preview. Call `canvas.setPointerCapture` on `pointerdown` so that the drag goes on
 * outside the canvas. To put your own tool in the drawing app, see {@link AppTool}.
 */
export interface Tool {
  /** Only marks the type, so that nothing but the result of a tool function fits. It does not exist at run time */
  readonly "~tool": unique symbol;
}
/** What `zoomGestures` takes. Every option has a default, so `zoomGestures()` works. */
export interface ZoomGesturesOptions {
  /** The largest zoom the gestures go to. Default: `drawing.maxZoom` (8 unless `draw` was given another `maxZoom`) */
  max?: number;
  /**
   * Under `moveTool` or `editTool`, two fingers that both go down inside the frame of the
   * selected shape resize the shape instead of zooming: it grows and shrinks around the point
   * between them, as one undo step written when a finger lifts. `false` makes two fingers always
   * zoom. Default `true`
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
 *   Otherwise the wheel scrolls the page as usual.
 * - Dragging with the middle button, or with Space held down, scrolls the view. Space is taken
 *   only while the pointer is over the canvas or the canvas has focus.
 * - Two fingers pinch to zoom and move to scroll. A line the first finger started is cancelled,
 *   so nothing of it stays. A pen draws as usual.
 * - Under `moveTool` or `editTool`, two fingers inside the frame of the selected shape resize
 *   the shape instead (see `pinchResizesSelection`).
 *
 * Without them `drawing.zoom`, `zoomAt` and `panBy` still work, and the page has none of this code.
 *
 * @throws `TypeError` if `max` is not a number or `pinchResizesSelection` is not a boolean
 * @throws `RangeError` if `max` is not a finite number of at least 1
 */
export declare function zoomGestures(options?: ZoomGesturesOptions): ZoomGestures;
/** What {@link Drawing.toSVG} takes. */
export interface ToSVGOptions {
  /** Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding */
  readonly precision?: number;
}
/** What {@link Drawing.toBlob} takes. The names follow `canvas.toBlob`. */
export interface ToBlobOptions {
  /** Image format (MIME type). Default is `"image/png"`. Formats the browser cannot produce fall back to PNG */
  readonly type?: string;
  /** 0 to 1. Affects only lossy formats such as JPEG and WebP */
  readonly quality?: number;
  /** Pixel scale factor (a positive finite number). The output is the drawing's width and height × scale pixels (rounded). Default is 1 */
  readonly scale?: number;
  /**
   * Called after the background and before the shapes, with a context in drawing units, as
   * {@link DrawOptions.beforeDraw} is on the screen. Pass the same function to put the picture
   * under the lines in the image too. The context is an `OffscreenCanvasRenderingContext2D` where
   * the browser has `OffscreenCanvas`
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
 * {@link Drawing.add}, {@link Drawing.preview} and {@link Drawing.update} take an object literal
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
}
/**
 * A saved drawing: what {@link Drawing.toJSON} returns, and what the `data` option of {@link draw}
 * takes.
 *
 * @remarks
 * `JSON.stringify(drawing)` gives the drawing as text (it calls `toJSON()`), and `data` starts a
 * drawing from it again. Keep it wherever text goes: `localStorage`, a file, a database. To save
 * after every change, listen for the `"change"` event, and skip it while {@link Drawing.active} is
 * `true`: a stroke that is still being drawn is saved when it ends.
 *
 * It is plain JSON (`JSON.stringify` and `JSON.parse` keep all of it) with a `schema` number, the
 * number of the format. It holds the size, the background and every shape, each with its style, its
 * place and its flags. It does not hold the undo history, a line a tool is still drawing or the
 * preview. A loaded drawing starts with nothing to undo, and uses its own size and background, not
 * the `width`, `height` and `background` options.
 *
 * You can read it: `shapes` holds every shape by its id, as a {@link ShapeData}. To change a
 * drawing, use the methods of {@link Drawing} rather than editing the data; {@link Drawing.apply}
 * writes shapes by id. `JSON.parse(text) as DrawingData` is a safe cast, because `draw` checks the
 * value.
 *
 * Data saved by one version of path2draw is read by every later version: when the format changes,
 * `schema` goes up, and the older numbers are still read. An older version is not promised to read
 * data from a newer one.
 *
 * Data you do not trust can be passed in. `draw` checks all of it before it touches the canvas, and
 * throws a {@link ValidationError} if something is wrong. Loading runs no code and puts no string
 * of the data into the page. It does not limit the size, so limit the length of the text yourself
 * where that matters. `data` is an option of `draw`, so to load another drawing into the same
 * canvas, call {@link Drawing.destroy} and attach again.
 */
export interface DrawingData {
  /** The number of the format the data is in. `1` for now */
  readonly schema: number;
  /** The width of the drawing, in drawing units */
  readonly width: number;
  /** The height of the drawing, in drawing units */
  readonly height: number;
  /** The CSS color painted behind the shapes, if there is one */
  readonly background?: string;
  /** Every shape, by its id. The order of the keys means nothing: `z` orders the shapes */
  readonly shapes: Readonly<Record<string, ShapeData>>;
}
/**
 * One shape of a saved drawing, as in {@link DrawingData.shapes}, the `"change"` event
 * ({@link DrawingChangeEvent.shapes}) and {@link Drawing.apply}.
 *
 * @remarks
 * More kinds may be added, with a higher `schema`: skip a shape whose `type` you do not know.
 *
 * - `"path"`: SVG path data in `d`.
 * - `"stroke"`: a pen line as x, y pairs in `points` (and one pressure for each point, from 0 to
 *   1, in `pressures`, if the pen had it). It is drawn as the curve that {@link PathInfo.d} gives.
 *
 * Every kind has:
 *
 * - `id`: the id of the shape, the same as its key in `shapes`. 1 to 64 letters, digits, `_` or
 *   `-`.
 * - `z`: where the shape is in the stack. Shapes are drawn from the smallest `z` to the largest,
 *   comparing the strings by code unit, and shapes with the same `z` in the order of their ids.
 *   It is made of digits and letters (`0-9A-Za-z`) and does not end in `0`.
 * - `style`: how the shape is painted.
 * - `transform`: where the shape is drawn, as the `a, b, c, d, e, f` of a `DOMMatrix`. Left out
 *   if the shape is drawn where its points are.
 * - `hidden` and `locked`: `true` if the shape is hidden or locked (see {@link Drawing.update}),
 *   left out if not. They are never `false`.
 *
 * You normally pass on a shape as a drawing gave it. One you made or changed yourself has to
 * follow these rules: `data` and {@link Drawing.apply} check it.
 */
export type ShapeData = {
  /** The id of the shape: the same as its key in `shapes`. 1 to 64 letters, digits, `_` or `-` */
  readonly id: string;
  /** Where the shape is in the stack: shapes are drawn from the smallest `z` to the largest, comparing the strings by code unit. Digits and letters, not ending in `0` */
  readonly z: string;
  /** How the shape is painted */
  readonly style: PathStyle;
  /** Where the shape is drawn, as the `a, b, c, d, e, f` of a `DOMMatrix` (6 finite numbers). Left out if the shape is drawn where its points are */
  readonly transform?: readonly [number, number, number, number, number, number];
  /** Present and `true` if the shape is hidden (see {@link Drawing.update}). Never `false` */
  readonly hidden?: true;
  /** Present and `true` if the shape is locked (see {@link Drawing.update}). Never `false` */
  readonly locked?: true;
} & (
  | {
      /** A shape drawn from SVG path data */
      readonly type: "path";
      /** The SVG path data */
      readonly d: string;
    }
  | {
      /** A line drawn with the pen */
      readonly type: "stroke";
      /** x, y pairs */
      readonly points: readonly number[];
      /** One pressure for each point, from 0 to 1 */
      readonly pressures?: readonly number[];
    }
);
/**
 * Shapes by id: a {@link ShapeData} for a shape that is there now (added or changed), `null` for
 * one that is gone. What the `"change"` event tells and what {@link Drawing.apply} takes.
 */
export type ShapeChanges = Readonly<Record<string, ShapeData | null>>;
/**
 * The `"change"` event of a {@link Drawing}.
 *
 * @remarks
 * `shapes` has the shapes that changed since the last `"change"` event, so you can save or send
 * only those, and write them in another copy of the drawing with {@link Drawing.apply}. It can be
 * empty, for example after an `undo()` that changed no shape: skip such an event.
 *
 * While a tool is pressed, `shapes` is empty. What changed during the press (what the tool drew,
 * and what a method such as `add` did meanwhile) comes in one `"change"` event when the press
 * ends, with one entry for each shape that changed, as the shape is then. A press that is
 * cancelled changes no shape. What `apply` writes does not wait for the press: its event comes
 * at once.
 */
export interface DrawingChangeEvent extends Event {
  /** The shapes that changed since the last `"change"` event, by id (`null` for one that is gone). Empty while a tool is pressed, unless `apply` wrote them. A copy: changing it does not change the drawing */
  readonly shapes: ShapeChanges;
  /** `true` if {@link Drawing.apply} made the change: do not send it back to where it came from */
  readonly applied: boolean;
}
/**
 * SVG path data such as `"M0 0L10 10"`, or a function that draws on a `CanvasPath`. Not a `Path2D`.
 *
 * @remarks
 * Path data is a string with absolute or relative commands. A `Path2D` object is not a shape: the
 * methods that take one throw `TypeError` for anything that is not a string or a function.
 *
 * The function is called once with a `CanvasPath` and draws on it (`moveTo`, `lineTo`, `arc`,
 * `ellipse`, `arcTo`, `roundRect`, `rect`, `bezierCurveTo`, …; `Path2D` and a canvas context share
 * these methods). This is what `add`, `preview` and `drawing.update` take.
 */
export type ShapeInput = string | ((path: CanvasPath) => void);
/**
 * What {@link Drawing.get} returns for a shape in the drawing.
 */
export interface PathInfo {
  /** The id of the shape: its key in {@link DrawingData.shapes}. It stays the same while the shape is in the drawing, also when its `Path2D` changes */
  readonly id: string;
  /** The SVG path data as the canvas shows it, or `undefined` if the shape has none. */
  readonly d: string | undefined;
  /** How the shape is painted (a copy; changing it does not change the shape). */
  readonly style: PathStyle;
  /** Where the shape is now (a new `DOMMatrix`; changing it does not change the shape). */
  readonly transform: DOMMatrix;
  /**
   * The bounding box of the shape as the canvas shows it, in drawing units, with `transform`
   * applied (a new `DOMRectReadOnly`). It follows the curve itself and leaves out the width of
   * the line. `null` if the shape has no drawing commands.
   */
  readonly bounds: DOMRectReadOnly | null;
  /** `true` if the shape is hidden. */
  readonly hidden: boolean;
  /** `true` if the shape is locked. */
  readonly locked: boolean;
}
/**
 * What {@link Drawing.update} takes to change a shape.
 */
export interface PathUpdate {
  /** Style properties laid over the shape's current style (`undefined` removes a property). */
  readonly style?: PathStyle;
  /** New uniform scale and translation (`a === d > 0`, `b === c === 0`). */
  readonly transform?: DOMMatrix2DInit;
  /** Hide (`true`) or show (`false`) the shape. */
  readonly hidden?: boolean;
  /** Lock (`true`) or unlock (`false`) the shape. */
  readonly locked?: boolean;
  /** New geometry for the shape (creates a new `Path2D`). */
  readonly shape?: ShapeInput;
}
/** What `draw` takes besides the canvas. */
export interface DrawOptions {
  /**
   * The width of the drawing, in drawing units. The drawing starts blank, unless `data` is given.
   * Default: the canvas's CSS width (its content box, in CSS px) when it is attached
   */
  width?: number;
  /** The height of the drawing, in drawing units. Default: the canvas's CSS height when it is attached */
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
  /** The number of undo steps kept (an integer of 0 or more). Default 200. One drag, `add`, `remove`, `clear`, `update` and `reorder` are each one step */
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
   * and two-finger scrolling. Default: none (`drawing.zoom` still works)
   */
  zoom?: ZoomGestures | null;
  /**
   * The largest zoom `drawing.zoom` and `drawing.zoomAt` allow (a finite number of at least 1).
   * Default 8, or `zoomGestures({ max })` if that is larger and `maxZoom` is omitted
   */
  maxZoom?: number;
  /** How the drawing fits the canvas at zoom 1, as for {@link Drawing.fit}. Default `"contain"` */
  fit?: "contain" | "width" | { readonly width: number };
  /** Upper limit for `devicePixelRatio` when sizing the canvas bitmap (a positive finite number). Default 3 */
  maxPixelRatio?: number;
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
   */
  beforeDraw?(ctx: CanvasRenderingContext2D): void;
  /**
   * Called after each redraw with a context in drawing coordinates. Use it for overlays such as an
   * eraser cursor or a selection outline. Only the canvas shows it; it is not in `toJSON`, `toSVG`
   * or `toBlob`.
   *
   * @remarks
   * To outline the selected shape in your own way (for example with `moveTool({ frame: false })`),
   * keep {@link Drawing.selected} in a variable from the `"select"` event, because this function
   * first runs inside `draw`, before the drawing has its value. Then read {@link Drawing.get} for
   * it, apply its `transform` with `ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)`, and call
   * `ctx.stroke(path)`. It runs after every redraw, so the outline follows the shape while it is
   * dragged.
   */
  afterDraw?(ctx: CanvasRenderingContext2D): void;
}
/**
 * What {@link draw} returns: the drawing on one canvas. Its state is {@link Drawing.paths}, a list
 * of `Path2D`; the other members change it, read it, undo it and export it.
 * It is an `EventTarget` that fires `"change"` after each change.
 *
 * @remarks
 * A `Path2D` is also the handle you pass back to {@link Drawing.remove} and the other methods. A
 * method that takes a `Path2D` returns `false` or `undefined` for one that is not in the drawing,
 * and does nothing.
 *
 * To keep undo and redo buttons in step, call {@link Drawing.watch}: it runs now and after every
 * change, so the buttons are right from the first moment and you set their `disabled` from
 * {@link Drawing.canUndo}, {@link Drawing.canRedo} and `paths.length`.
 *
 * What a `Path2D` promises: a shape keeps its `Path2D` for as long as its geometry is the same.
 * Moving it, resizing it or changing its style keeps it, and `undo()` and `redo()` bring a shape
 * back with the `Path2D` it had. When the geometry changes ({@link editTool} moves a point,
 * {@link Drawing.update} with a `shape`), the old `Path2D` leaves `paths` and a new one enters.
 */
export interface Drawing extends EventTarget {
  /** The current tool. Setting it cancels a drag that is in progress. `null` means the canvas only displays */
  tool: Tool | null;
  /**
   * The color of the next line (a CSS color) that `penTool`, `lineTool`, `polylineTool` and
   * `shapeTool` draw, unless the tool was made with its own `strokeStyle`. Default `"#000"`. The
   * line being drawn and the shapes already drawn keep their color, and setting it makes no undo
   * step and no `"change"` event. To recolor a shape, use {@link Drawing.update}.
   *
   * @throws `TypeError` when set to something that is not a string
   * @throws `RangeError` when the string is longer than 200 characters
   */
  color: string;
  /**
   * The fill color (a CSS color) of the next shape that `shapeTool` (unless made with its own
   * `fillStyle`) and closed `polylineTool` polygons draw, or `null` for no fill. Default `null`.
   * Shapes already drawn and shapes being drawn keep their fill, and setting it makes no undo
   * step and no `"change"` event. To recolor a shape, use {@link Drawing.update}.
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
   * How the drawing fits the canvas at zoom 1.
   *
   * @remarks
   * - `"contain"` (the default): the whole drawing fills the canvas. Give the canvas the aspect
   *   ratio of the drawing, or it looks stretched (`draw` warns once).
   * - `{ width }`: the canvas shows this many drawing units across, with the same scale in both
   *   directions. Scroll any part that extends beyond the canvas with `panBy` (or the wheel and two
   *   fingers of `zoomGestures`). A smaller drawing sits at the left or top on that axis, with
   *   nothing drawn outside it.
   * - `"width"`: shorthand for `{ width: drawing.width }`. Use it for a long page, such as a
   *   full-page screenshot, on a canvas of the size of the screen.
   *
   * It is only the view, like {@link Drawing.zoom}: setting it keeps the zoom and the shapes,
   * clamps the scroll position, and fires a `"zoom"` event if the fit changed. The getter keeps the
   * form used to set it, and setting another object with the same width leaves the view as it is.
   *
   * A long drawing, such as a screenshot of a whole page, is a thin strip when all of it fits the
   * canvas. With `"width"`, zoom 1 is the width of the drawing across the canvas, so the canvas can
   * be the size of the screen and the drawing scrolls up and down; a drawing shorter than the
   * canvas sits at the top, with nothing below it. For example
   * `draw(canvas, { width: 1280, height: 5000, fit: "width", zoom: zoomGestures() })`, then
   * `drawing.panBy(0, 400)` shows 400 CSS pixels further down. With `{ width: 1000 }`, zoom 1 shows
   * 1000 drawing units across the canvas, and the canvas can have any aspect ratio. A drawing that
   * extends beyond the view scrolls on that axis, and `"width"` has the same effect as
   * `{ width: drawing.width }`. Changing it at any time keeps the shapes, the undo history and the
   * zoom.
   *
   * @throws `TypeError` for another fit or a non-numeric width
   * @throws `RangeError` for a width that is not finite and greater than zero
   */
  fit: "contain" | "width" | { readonly width: number };
  /**
   * How much the canvas is zoomed in: 1 (the default) uses the scale of {@link Drawing.fit},
   * up to {@link Drawing.maxZoom} (8 by default). A finite number out of that
   * range goes to the nearest end. Setting it zooms around the middle of the view.
   * It is only the view: it is not in `toJSON`, `toSVG` or `toBlob`, and makes no undo step and
   * no `"change"` event (a `"zoom"` event instead). Lines keep their width in drawing units, so
   * they look thicker zoomed in.
   *
   * @throws `TypeError` when set to something that is not a number
   * @throws `RangeError` when set to `NaN` or an infinite number
   */
  zoom: number;
  /** The largest zoom `drawing.zoom` and `drawing.zoomAt` allow. Default 8 */
  readonly maxZoom: number;
  /**
   * Zooms so that the drawing point (`x`, `y`) stays at the same place on the canvas, as far as
   * the view can go: it never shows anything outside the drawing.
   *
   * @throws `TypeError` if `zoom`, `x` or `y` is not a number
   * @throws `RangeError` if `zoom`, `x` or `y` is not a finite number
   */
  zoomAt(zoom: number, x: number, y: number): void;
  /**
   * Scrolls the view by CSS pixels, as `window.scrollBy` does: a positive `dx` shows more of the
   * right side. It stops at the edges of the drawing. At zoom 1, it scrolls on any axis where the
   * drawing extends beyond the view set by {@link Drawing.fit}.
   *
   * @throws `TypeError` if `dx` or `dy` is not a number
   * @throws `RangeError` if `dx` or `dy` is not a finite number
   */
  panBy(dx: number, dy: number): void;
  /** `true` while a drag is in progress */
  readonly active: boolean;
  /** The width of the drawing, in drawing units */
  readonly width: number;
  /** The height of the drawing, in drawing units */
  readonly height: number;
  /** `true` if there is something to undo. Use it with {@link Drawing.watch} to disable an Undo button */
  readonly canUndo: boolean;
  /** `true` if there is something to redo. Use it with {@link Drawing.watch} to disable a Redo button */
  readonly canRedo: boolean;
  /**
   * Undoes the last step. Does nothing if there is nothing to undo.
   *
   * @remarks
   * One drag of a tool, {@link Drawing.add}, {@link Drawing.remove}, {@link Drawing.clear},
   * {@link Drawing.update} and {@link Drawing.reorder} are each one undo step; 200 steps are kept
   * unless {@link DrawOptions.historyLimit} says otherwise. Undo brings back what Clear removed,
   * with the same `Path2D` objects. The canvas is redrawn at most once per animation frame, so call
   * {@link Drawing.redraw} right after if you read pixels at once.
   */
  undo(): void;
  /** Redoes the last undone step. Does nothing if there is nothing to redo */
  redo(): void;
  /**
   * The drawing as an SVG string.
   *
   * @remarks
   * It does not need a DOM, so it is the same on any page. A hidden shape is not in it. An SVG
   * cannot be loaded back into a drawing: to edit a drawing again later, save it with
   * {@link Drawing.toJSON}.
   *
   * @param options `precision`: the number of decimal places for numbers (0 to 20, default 6);
   * path data is written as is, without rounding.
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
   * @param options The names follow `canvas.toBlob`. `type`: the image format (a MIME type;
   * default `"image/png"`; a format the browser cannot produce falls back to PNG). `quality`: 0 to
   * 1, for lossy formats such as JPEG and WebP. `scale`: the pixel scale factor (default 1); the
   * image is the drawing's width and height × `scale` pixels. `beforeDraw`: called after the
   * background and before the shapes, as on the screen.
   */
  toBlob(options?: ToBlobOptions): Promise<Blob>;
  /**
   * The drawing as plain data, for saving: the size, the background and the shapes in `paths`.
   * A stroke that a tool is still drawing, the preview and the undo history are not in it.
   * `JSON.stringify(drawing)` calls this, so that one call gives the text to keep. To continue
   * from it, pass it as the `data` option of `draw`.
   *
   * @returns A new value on every call. It shares nothing with the drawing
   */
  toJSON(): DrawingData;
  /** Converts viewport coordinates (such as a `MouseEvent`, `PointerEvent`, `Touch`, or `{ clientX, clientY }`) to a point in the drawing's coordinates, through the zoom */
  pointOf(
    event: Readonly<{
      clientX: number;
      clientY: number;
    }>,
  ): DOMPoint;
  /**
   * The shapes as `Path2D`, bottom to top. The same array object until the drawing changes.
   *
   * @remarks
   * A shape keeps its `Path2D` while its geometry is the same (moving and restyling keep it),
   * so a `Path2D` holds the outline as it was added: read where the shape is now with
   * {@link Drawing.get}, which also tells how it is painted.
   * A stroke that a tool is still drawing is not in it until the drag ends.
   */
  readonly paths: readonly Path2D[];
  /**
   * Adds a shape on top, as one undo step, and clears the preview.
   *
   * @remarks
   * The shape is SVG path data (a string with absolute or relative commands) or a function that
   * draws on a `CanvasPath`, the path methods that `Path2D` and a canvas context share (`moveTo`,
   * `lineTo`, `arc`, `bezierCurveTo`, …). The style has the property names of
   * `CanvasRenderingContext2D`; see {@link PathStyle}. A shape with neither `fillStyle` nor
   * `strokeStyle` draws nothing and cannot be hit.
   *
   * @param shape What to draw: SVG path data, or a function that draws on the `CanvasPath` it is
   * given (see {@link ShapeInput}). A `Path2D` object cannot be passed in.
   * @param style Canvas property names (`fillStyle`, `strokeStyle`, `lineWidth`, …).
   * @returns The `Path2D` that `add` creates for the shape. It is in `paths`, and it is the same
   * object that `remove` and `pathAt` use.
   * @throws An error that `isValidationError` recognizes (its `name` is `"ValidationError"`), and
   * writes nothing, if the path data or the style is invalid.
   * @throws `TypeError` if `shape` is neither a string nor a function
   */
  add(shape: ShapeInput, style?: PathStyle): Path2D;
  /** Removes the shape of `path`, as one undo step. Returns `false` if it is not in the drawing */
  remove(path: Path2D): boolean;
  /**
   * Removes every shape, as one undo step: one `undo()` brings them all back, with the same
   * `Path2D` objects. It first cancels a drag in progress and clears the preview. The size and
   * the background stay. Does nothing (no undo step, no `"change"` event) if the drawing is empty
   */
  clear(): void;
  /**
   * The topmost shape at a point in the drawing's coordinates, or `undefined`. `tolerance` defaults to 4.
   *
   * @remarks
   * It uses the platform's `isPointInPath` and `isPointInStroke`, with each shape's own style and
   * transform. A line is hit within half its `lineWidth` plus `tolerance`; a filled shape inside
   * it. Use {@link Drawing.pointOf} to get the point from a pointer event.
   */
  pathAt(x: number, y: number, tolerance?: number): Path2D | undefined;
  /**
   * What the drawing has for a shape, read in one call.
   *
   * @remarks
   * The returned {@link PathInfo} has:
   *
   * - `d`: its SVG path data as the canvas shows it: a move or a resize is in the numbers, and a
   *   pen stroke gives the curve it is drawn with. Numbers have at most 2 decimals and the commands
   *   are absolute (`M`, `L`, `Q`, `C`, `A`, `Z`), so the text can differ from what `add` was
   *   given. Every shape has one now; a kind of shape that has none may be added later, so handle
   *   `undefined`.
   * - `style`: how it is painted: the style it was added with (a tool's style for a shape a tool
   *   made), with the changes of `update`.
   * - `transform`: where it is now: the transform the drawing applies to its `Path2D` when it
   *   paints it. The identity until the shape is moved; while `moveTool` drags the shape, it is
   *   the transform the canvas shows. Apply it when you use the `Path2D` yourself, for example
   *   `ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)` before `ctx.stroke(path)` or
   *   `ctx.isPointInPath(path, x, y)`.
   * - `hidden` and `locked`: its flags (see {@link Drawing.update}).
   * - `id`: its id, the key of the shape in `toJSON().shapes` and in the `"change"` event.
   *
   * @param shape The `Path2D` of the shape, from `paths`, `add` or `pathAt`, or its id.
   * @returns A new object on every call, with a copy of the style and a new `DOMMatrix` (changing
   * them does not change the shape), or `undefined` if the shape is not in the drawing
   */
  get(shape: Path2D | string): PathInfo | undefined;
  /**
   * Changes a shape, as one undo step. Only what `changes` names changes, and if the shape
   * already is as asked, nothing happens: no undo step and no `"change"` event.
   *
   * @remarks
   * Use it to recolor or restyle a shape that is already there. What can change:
   *
   * - `style` is laid over the style the shape has: the properties it names are replaced and the
   *   others stay (a pen stroke keeps its `lineCap` and `lineJoin` when you change only its
   *   `strokeStyle`). A property set to `undefined` is removed, so `{ style: { fillStyle:
   *   undefined } }` takes the fill away. A `lineWidth` replaces the width the pen pressure made.
   * - `transform` moves and resizes the shape: it replaces where the shape is drawn (the
   *   `transform` of {@link Drawing.get}). It is a scale, the same across and down, and a move:
   *   `{ a: 2, d: 2, e: 10, f: 0 }` or `new DOMMatrix().translate(10, 0).scale(2)`; `b` and `c`
   *   are 0. The line width grows and shrinks with the shape.
   * - `hidden` and `locked` hide or lock the shape, or show or unlock it. A hidden shape is not
   *   drawn and is not in `toSVG` and `toBlob`. A locked shape is drawn. Neither is found by
   *   `pathAt`, touched by a tool (an eraser goes over it) or selected by {@link Drawing.select};
   *   if the selected shape gets hidden or locked, the selection is cleared. Both stay in `paths`
   *   and in `toJSON`, and `remove` and `clear` still remove them.
   * - `shape` gives the shape new geometry: SVG path data, or a function that draws on the
   *   `CanvasPath` it is given (see {@link ShapeInput}). The shape keeps its place in `paths`, its
   *   style and its flags, and gets a new `Path2D` (returned; `selected` follows it, with a
   *   `"select"` event). Its move or resize is cleared, since `shape` says where it is drawn; a
   *   resized shape keeps its look, because the scale is multiplied into its `lineWidth` and
   *   `lineDash`. A pen stroke becomes a path: its pressure is gone. `undo()` gives back the old
   *   shape with its old `Path2D`. Path data that is the `d` of {@link Drawing.get} (or, for an
   *   unmoved path, the path data it has) changes nothing. With `shape`, the `style` and the
   *   `transform` of the same call apply to the new geometry.
   *
   * Without `shape`, the geometry does not change, so the shape keeps its place in `paths` and
   * its `Path2D`. A style that {@link Drawing.add} would reject throws the same error and changes
   * nothing. To build the new value from the old one, read it with {@link Drawing.get} first.
   *
   * @param path The `Path2D` of the shape, from `paths`, `add` or `pathAt`.
   * @param changes What to change: any of `style`, `transform`, `hidden`, `locked` and `shape`.
   * @returns The `Path2D` the shape has now: `path` itself, or a new one when `shape` changed the
   * geometry. `undefined`, with nothing written, if `path` is not in the drawing (or, with
   * `shape`, if its shape has no path data)
   * @throws An error that `isValidationError` recognizes, and writes nothing, if a property of
   * `style` is unknown or a value is out of range, or if the path data of `shape` is invalid (its
   * message says at which character and why, and `issues` has the same)
   * @throws `RangeError`, and writes nothing, for a `transform` that is not finite, or that flips,
   * skews, rotates or stretches the shape
   * @throws `TypeError` if `shape` is neither a string nor a function
   */
  update(path: Path2D, changes: PathUpdate): Path2D | undefined;
  /**
   * Writes shapes by id, as they are, without an undo step: to show what another copy of the
   * drawing changed.
   *
   * @remarks
   * To keep two copies of a drawing in step, listen for the `"change"` event of each, send its
   * `shapes` to the other copy (they are plain JSON), and pass them to `apply` there. Leave out
   * the events whose `applied` is `true`, so that a change does not go back and forth, and those
   * whose `shapes` is empty (see {@link DrawingChangeEvent}).
   *
   * - A {@link ShapeData} puts the shape: it is added, or it replaces the shape with the same id
   *   (which keeps its `Path2D` if it is a `"path"` with the same `d`, and gets a new one
   *   otherwise). `null` removes the shape. A shape whose id is not named does not change.
   * - A shape is written whole: if two copies changed the same shape, the one written last stays.
   * - It is not an undo step, and `undo()`, `redo()` and cancelling a press do not take it back.
   *   Your own undo steps go back over your own changes only: a shape that `apply` wrote or
   *   removed stays as `apply` left it, so a step you made on that shape before then changes
   *   nothing.
   * - It shows at once in `paths` and on the canvas, also while a tool is pressed. The press goes
   *   on, and what it draws is written when it ends.
   * - It fires one `"change"` event, with `applied: true` and the shapes it wrote in `shapes`, or
   *   none if it wrote nothing.
   * - It may be called from a `"change"` listener, for example to take back a change you do not
   *   accept. The listeners after that one then get the event of `apply` first, and the event
   *   they were about to get after it.
   * - A shape is checked as `data` is: its `transform` is any 6 finite numbers (unlike
   *   {@link Drawing.update}, which takes only a scale and a move). A shape that is not valid (its
   *   path data, its style, its `z`, a `type` this version does not know, an `id` that is not its
   *   key) is skipped, and the others are written.
   *
   * @param shapes Shapes by id: a {@link ShapeData} to put, `null` to remove. It is copied.
   * @returns `true` if every shape was written, `false` if some were skipped
   * @throws `TypeError`, and writes nothing, if `shapes` is not an object of shapes by id
   */
  apply(shapes: ShapeChanges): boolean;
  /**
   * Moves a shape to another place in `paths`, as one undo step. The shape keeps its `Path2D`.
   * If it is already there, nothing happens: no undo step and no `"change"` event.
   *
   * @param path The `Path2D` of the shape, from `paths`, `add` or `pathAt`.
   * @param index Where it goes in `paths`: `0` is the bottom, `paths.length - 1` the top. A number
   * out of that range goes to the nearest end.
   * @returns `true` if the shape is in the drawing (also when it did not have to move), `false` if it is not
   */
  reorder(path: Path2D, index: number): boolean;
  /**
   * The selected shape, as the `Path2D` it has now, or `null`. {@link moveTool} and
   * {@link editTool} select the shape that is pressed, and {@link Drawing.select} selects one from
   * your code.
   *
   * @remarks
   * The selection belongs to the drawing, not to the tool, and stays when you change the tool. It
   * becomes `null` when the shape is removed, hidden or locked. {@link moveTool} and
   * {@link editTool} draw a dashed frame around the selected shape; with another tool, or none,
   * nothing marks it, so mark it your own way (see {@link DrawOptions.afterDraw}). A `Path2D` holds
   * the outline as it was added and does not change when the shape is moved: apply
   * {@link PathInfo.transform} before you draw or hit-test it on your own context.
   *
   * Read it when you need it instead of keeping the `Path2D`: when `editTool` moves, adds or
   * removes a point of the shape, the shape gets a new `Path2D` (and `undo()` gives it the old one
   * back), and `selected` is always the one that is in `paths`. It is `null` once the shape is
   * removed (`remove`, `clear`, an undo of its `add`). Changing the tool keeps the selection
   */
  readonly selected: Path2D | null;
  /**
   * Selects a shape, or nothing with `null`. Nothing is written: no undo step and no `"change"`
   * event. A `"select"` event fires if `selected` changed.
   *
   * @param path The `Path2D` of the shape, from `paths`, `add` or `pathAt`, or `null`.
   * @returns `false`, and the selection stays as it was, if `path` is not in the drawing, or if
   * its shape is hidden or locked
   */
  select(path: Path2D | null): boolean;
  /**
   * Shows one shape on top without adding it (no `paths`, no undo step, no `"change"` event).
   * The next `preview`, `add`, `preview(null)` or `cancel()` replaces it.
   *
   * @remarks
   * It is the draft of a tool of your own; see {@link Tool}.
   *
   * @param shape What to draw, as for {@link Drawing.add} (see {@link ShapeInput}). A `Path2D`
   * object cannot be passed in. `null` clears the preview.
   * @param style Canvas property names, as for {@link Drawing.add}.
   * @returns Nothing: a preview is not a shape, so there is no `Path2D` to return.
   * @throws An error that `isValidationError` recognizes, for invalid path data or style.
   * @throws `TypeError` if `shape` is neither a string, a function nor `null`
   */
  preview(shape: ShapeInput, style?: PathStyle): void;
  /** Clears the preview. Does nothing if there is none */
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
   * Removes the listeners and observers. After `destroy()`, setters and mutating methods are no-ops and no `"change"`, `"select"` or `"zoom"` events fire.
   *
   * @remarks
   * It takes back everything {@link draw} did to the canvas. Call it before you drop the canvas, or
   * to attach another drawing to the same canvas.
   */
  destroy(): void;
  /**
   * Calls `listener` now, and again after every change to the drawing (the same moments as the `"change"` event).
   * Returns a function that stops the calls.
   *
   * @remarks
   * Use it to keep your UI in step with the drawing, for example the `disabled` state of an Undo
   * button. It is the `"change"` event plus one call at the start, so the buttons are right from
   * the first moment, with nothing to add to the HTML.
   */
  watch(listener: () => void): () => void;
  /**
   * `"change"` is a {@link DrawingChangeEvent}, fired after the drawing changed (a tool, `add`,
   * `remove`, `update`, `reorder`, `apply`, `clear`, `undo`, `redo`). Its `shapes` tells which
   * shapes changed. A preview does not fire it
   */
  addEventListener(
    type: "change",
    listener: (event: DrawingChangeEvent) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /**
   * `"select"` is a plain `Event`, fired after `selected` changed: another shape was selected, the
   * selection was cleared, the selected shape was removed, or it got another `Path2D` (its points
   * were edited, or `undo()` or `redo()` changed them back). Read `drawing.selected` in the listener
   */
  addEventListener(
    type: "select",
    listener: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** `"zoom"` is a plain `Event`, fired after `zoom`, `fit` or the scrolled place of the view changed */
  addEventListener(
    type: "zoom",
    listener: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** The `addEventListener` of `EventTarget`, for any other event type */
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Removes a `"change"` listener added with {@link Drawing.addEventListener} */
  removeEventListener(
    type: "change",
    listener: (event: DrawingChangeEvent) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a `"select"` listener added with {@link Drawing.addEventListener} */
  removeEventListener(
    type: "select",
    listener: (event: Event) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a `"zoom"` listener added with {@link Drawing.addEventListener} */
  removeEventListener(
    type: "zoom",
    listener: (event: Event) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  /** The `removeEventListener` of `EventTarget`, for any other event type */
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void;
}
/**
 * Makes `canvas` a drawing surface: it shows the drawing and runs `options.tool` on pointer input.
 * It returns the {@link Drawing}, the object with everything else.
 *
 * @remarks
 * The drawing starts blank, `width` × `height` drawing units (by default the canvas's CSS size
 * when it is attached), or from `options.data`, a drawing saved with {@link Drawing.toJSON} (it has
 * its own size and background, so `width`, `height` and `background` are not used then). The
 * returned drawing fires a `"change"` event after each change; a preview does not fire it.
 *
 * What it does to the canvas:
 *
 * - The canvas needs a CSS size. The bitmap has the pixels the browser shows the canvas with, also
 *   when its CSS size has a fraction or `devicePixelRatio` is 1.25 (at most `maxPixelRatio` pixels
 *   per CSS pixel), and follows them when they change. Give the canvas the aspect ratio of the
 *   drawing; a different one stretches the drawing, with one `console.warn`. With `fit: "width"`
 *   any aspect ratio is fine.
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
 * - `TypeError`: a wrong argument or option type (in {@link Drawing.add}, {@link Drawing.preview},
 *   `draw`, the tool functions including `shapeTool({ shape })`, {@link zoomGestures}, and setters
 *   such as {@link Drawing.fit}); no `width` or `height`, no `data` and a canvas with no CSS size;
 *   a non-number passed to {@link Drawing.zoom}, {@link Drawing.zoomAt} or {@link Drawing.panBy}.
 * - `RangeError`: a numeric or length option out of range (`width`, `height`, `lineWidth`,
 *   `color`, `fill`, `historyLimit`, `maxPixelRatio`, `maxZoom`, `zoomGestures`, tool options); a
 *   `NaN` or infinite number passed to `zoom`, `zoomAt` or `panBy`; {@link Drawing.update} with a
 *   `transform` that rotates, skews, flips or stretches.
 *
 * @throws `TypeError` if `width` or `height` is left out, there is no `data`, and the canvas
 * has no CSS size (it is not in the document, or it is hidden), or if any option has the wrong type
 * @throws `RangeError` if `width`, `height`, `background`, `color`, `fill`, `lineWidth`,
 * `historyLimit`, `maxPixelRatio` or `maxZoom` is out of range
 * @throws {@link ValidationError} if `data` is not a saved drawing. Its `issues` say what is wrong,
 * and where. Nothing has been done to the canvas then
 * @throws `Error` if `canvas` already has an active drawing (call {@link Drawing.destroy} first)
 */
export declare function draw(canvas: HTMLCanvasElement, options?: DrawOptions): Drawing;
/** What `editTool` takes. Every option has a default, so `editTool()` works. */
export interface EditToolOptions {
  /** How far from a shape a press still selects it (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 */
  tolerance?: number | ((event: PointerEvent) => number);
  /**
   * Called with the `Path2D` of the selected shape (the one in `drawing.paths`): on each press
   * that selects a shape or, with `null`, nothing, and again after a point was moved, added or
   * removed, because the shape has a new `Path2D` then. `drawing.selected` is the same value, also
   * after an undo.
   */
  onSelect?(selected: Path2D | null): void;
  /**
   * The color of the point handles, control points, chosen segments and the dashed frame around
   * the selected shape (a CSS color). Unlike `moveTool`'s `frame`, it cannot be turned off
   * because the handles are required to edit points. Default `"#2563eb"`
   */
  color?: string;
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
 * - A pen stroke saved by an earlier version (points): it stays a stroke of the same points; no
 *   point is dropped and the line is not smoothed again. The points that keep its shape are the
 *   handles (40 at most), chosen when it is selected, and they stay the same handles while the
 *   stroke keeps its number of points. Drag a handle and the points between the handles before
 *   and after it move with it, less the farther they are along the line from it; those two
 *   handles and the points beyond them stay. A part between two handles is chosen as on a curve,
 *   and a drag on it bends it: the spot you pressed follows the pointer, the points of the part
 *   move by `sin(π·s/S) / sin(π·f/S)` (`s` along the part from its start, `S` its length, `f` the
 *   spot, kept within 1/6 and 5/6 of `S`), and its two handles stay. It has no control points.
 *   A stroke of one point, or of points all at one place (a tap), has no handles.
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
 *
 * Two presses in a row, a double click or a double tap, add or remove a point of the selected
 * shape: on a handle they remove that point, and on the line between two handles they add one
 * there. This is for a pen line and any other shape of curves or straight lines with one part (one
 * `M`) and for a pen stroke saved by an earlier version, not for a rectangle. On a path, a point
 * added is where the line was pressed: the part is split there, so the shape does not change, and
 * the new point is chosen (its control points show). A point removed joins the two parts beside
 * it into one `c`, which keeps the direction of the two outer control points and is fitted to the
 * line that was there (two straight parts become one straight part); at the end of an open line
 * the part is removed, and no other part changes in `d`. An open line keeps 2 points at least and a
 * closed shape 3. A pen stroke gets a point at the nearest spot of the line it draws, between the
 * two points there, and that point is a handle (it has the pressure of the point before it); on
 * a handle, the points between the handles before and after it go, that handle with them, and
 * the pressures of those points too. The two presses count as one when they are within 350 ms
 * and 12 CSS pixels (24 for touch) of each other and the shape was selected before the first of
 * them. Each point added or removed is one undo step, written when the second press is released.
 *
 * The selected shape has a dashed frame around it, as with {@link moveTool}. Moving a point gives
 * the shape a new `Path2D`; {@link Drawing.selected} is the current one, and `"select"` fires
 * again. A press on nothing clears the
 * selection. The handles are 5 CSS pixels in radius and are grabbed within 12 pixels (22 for
 * touch), whatever the size the canvas is shown at.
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
 * - A line erased in the middle becomes two shapes, each with a `Path2D` of its own. The first
 *   part keeps the place of the line in `paths`, and the others go just above it. A closed outline
 *   becomes an open line.
 * - A curve is cut where the circle of the eraser meets it, and what is left draws the same curve
 *   as before. A part with a curve is written as `M x y` and then relative `c`, `l` and `z`
 *   commands with two decimals (a `Q` becomes a `c`); a part of straight lines only is written as
 *   `M`, `L` and `Z`.
 * - An arc is cut as cubic curves of the same arc (one for each eighth of a turn or less), so what
 *   is left of a rounded rectangle or an ellipse is written with `c`.
 * - A fill is never erased. A filled shape keeps its fill whole, without its line, and what is
 *   left of its outline goes just above it as shapes without a fill. A shape with only a fill is
 *   left as it is (without `part`, the eraser removes it).
 * - One drag is one undo step, and `undo()` brings back the one shape, with the `Path2D` it had.
 * - What is left of a line of points saved by an earlier version is saved as points about one
 *   unit apart, with its width and without the pressures. A dashed line starts its dashes again at
 *   each cut.
 *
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
 * @throws `TypeError` or `RangeError` if `strokeStyle`, `lineWidth`, `lineCap` or `minLength` is invalid
 */
export declare function lineTool(options?: LineToolOptions): Tool;
/** What `moveTool` takes. */
export interface MoveToolOptions {
  /** How far from a shape still counts as a hit (drawing units). A function gets the pointer event of the press (`pointerType`, `pressure`), so it can make the range larger for touch. Default 4 */
  tolerance?: number | ((event: PointerEvent) => number);
  /**
   * Called on each press with the `Path2D` of the picked shape (the one in `drawing.paths`), or `null` when the press hit nothing.
   * Keep it to remove the shape (`drawing.remove`) or to outline it (the `transform` of `drawing.get`).
   * `drawing.selected` is the same shape afterwards.
   */
  onSelect?(selected: Path2D | null): void;
  /**
   * The color of the dashed frame the tool draws around the selected shape (a CSS color), or
   * `false` for no frame, when you show the selection yourself. Unlike `editTool`'s `color`
   * (which also colors the point handles and cannot be turned off), `frame` controls only the
   * selection outline. Default `"#2563eb"`
   */
  frame?: string | false;
  /**
   * `false` leaves out the handles at the corners of the selected shape that resize it, and the
   * two-finger resize of `zoomGestures`. Default `true`
   */
  resize?: boolean;
}
/**
 * Picks the topmost shape under the pointer and moves it. The move is one undo step, written on
 * release.
 *
 * @remarks
 * The shape keeps its `Path2D`; the `transform` of {@link Drawing.get} tells where it is now. The
 * picked shape is the selected one ({@link Drawing.selected}), and has a dashed frame around it.
 *
 * The selected shape has a square handle at each corner of its frame. Dragging one resizes the
 * shape with the opposite corner in place, keeping its proportions; the line width grows and
 * shrinks with it. It is one undo step, written on release, and the shape stays at least 4 CSS
 * pixels on screen. The handles are 8 CSS pixels and are grabbed within 12 (22 for touch); on a
 * shape smaller than 24 pixels they sit outside the frame, so that the shape can still be moved.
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
 * `drawing.lineWidth`, read when each line starts.
 *
 * @remarks
 * While the pointer is down, the line is a list of points. When it lifts, the line is written once
 * as a `path` of `M x y` and relative `c` curves, fitted to what was drawn within a quarter of the
 * line width and one CSS pixel (at least half a pixel). It has no points and no pressures after
 * that, only its `lineWidth`, and nothing converts it again. One `undo()` removes it. A tap is a
 * dot, `M x y l0.01 0`. With a pressure-sensitive pen, the line width follows the average pressure
 * of the line.
 *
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
 * release within 12 pixels (24 for a finger) of its first point once it has three points (and
 * filled with {@link Drawing.fill} when set), and then it ends too. The next press starts a new
 * line.
 *
 * The line is found again among the shapes on every press, so a new line starts instead when the
 * shape was removed, was moved (it has a `transform`), or has anything but `M` and `L` in its path
 * data. {@link editTool} moves, adds and removes the points of such a line and bends its parts, and
 * {@link eraserTool} with `part: true` cuts it.
 *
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
 * @throws `TypeError` if `shape` is not one of the three, or if an option has the wrong type
 * @throws `RangeError` if `strokeStyle`, `fillStyle`, `lineWidth` or `minSize` is out of range
 */
export declare function shapeTool(options?: ShapeToolOptions): Tool;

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
  /** The name of the rectangle tool. */
  readonly rect: string;
  /** The name of the ellipse tool, and of an ellipse in the list of shapes. */
  readonly ellipse: string;
  /** The name of the rounded rectangle tool. A rounded rectangle in the list of shapes is named `shapeRect`. */
  readonly roundRect: string;
  /** The name of the ▾ button of the toolbar that opens the menu of the shapes (the rectangle, the rounded rectangle and the ellipse), and of the menu. */
  readonly shapes: string;
  /** The name of the ▾ button of the toolbar that opens the menu of the erasers (the eraser and the part eraser), and of the menu. */
  readonly erasers: string;
  /** The name of the ▾ button of the toolbar that opens the menu of the tools that select (move and edit), and of the menu. */
  readonly selection: string;
  /** The name of the eraser, which removes every shape it touches. */
  readonly eraser: string;
  /** The name of the part eraser, which erases only the part of a line it touches. */
  readonly partEraser: string;
  /** The name of the move tool. */
  readonly move: string;
  /** The name of the edit tool, which moves the points of a shape. */
  readonly edit: string;
  /** The hint on an empty drawing. */
  readonly drawHere: string;
  /** The name of the canvas, which screen readers read. */
  readonly drawing: string;
  /** The name of the button that shows the current color and width and opens the colors and the widths, and of what it opens. */
  readonly paint: string;
  /** The name of the toggle between line color and fill color in the palette. */
  readonly paintTarget: string;
  /** The name of the group of color swatches (the legend of the palette). */
  readonly colors: string;
  /** The name of the group of width swatches (the legend of the widths). */
  readonly widths: string;
  /** The name of the color input that opens the color picker of the browser. */
  readonly customColor: string;
  /** The name of the slider that picks any line width. */
  readonly customLineWidth: string;
  /** The name of the group of undo, redo and clear buttons. */
  readonly history: string;
  /** The name of the undo button. */
  readonly undo: string;
  /** The name of the redo button. */
  readonly redo: string;
  /** The name of the button that removes every shape. */
  readonly clear: string;
  /** What the notice under the canvas says after Clear. Its button is named by `undo`. */
  readonly cleared: string;
  /** The name of the group of download buttons. */
  readonly download: string;
  /** The name of the button that downloads the drawing as an SVG file. */
  readonly downloadSvg: string;
  /** The name of the button that downloads the drawing as a PNG file. */
  readonly downloadPng: string;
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
  /**
   * The name of a shape in the list that is not a pen line, a line, a rectangle or an ellipse. When the list
   * has several shapes with the same name, they are numbered from the bottom: "Pen 1", "Pen 2".
   */
  readonly shape: string;
  /** The name of a rectangle, rounded or not, in the list (`pen` and `line` name the other kinds). */
  readonly shapeRect: string;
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
  /** The name of the button that removes a shape. */
  readonly delete: string;
  /** What the list of shapes shows while there is no shape. */
  readonly noShapes: string;
  /**
   * What screen readers read after a shape moved in the list. `{name}` is the name it had,
   * `{position}` where it is now, counted from the top of the list, and `{count}` the number of shapes.
   */
  readonly moved: string;
  /** The name of the button that zooms in. */
  readonly zoomIn: string;
  /** The name of the button that zooms out. */
  readonly zoomOut: string;
  /** The name of the button that shows the zoom as a percentage and puts it back to 100%. */
  readonly resetZoom: string;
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
  /** The title of the section with the position and the size of the selected shape. */
  readonly positionAndSize: string;
  /** The name of the button that keeps the width and the height in proportion. */
  readonly lockAspect: string;
  /** The name of the field for how round the corners of a rectangle are. */
  readonly cornerRadius: string;
  /** The title of the list of the points (and control points) of the selected shape. */
  readonly points: string;
  /** The name of the button that closes an open path with a line from its end to its start. */
  readonly closePath: string;
  /** The name of the button that opens a closed path. */
  readonly openPath: string;
  /** The name of the button that switches to the edit tool to drag the points on the canvas. */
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
  /** The name of the button that unfolds the sliders and the numbers of a color. */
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
}
/**
 * The name of a tool that comes with the app: nine of them, in the order of the default toolbar.
 *
 * @remarks
 * - `"pen"`: a freehand line ({@link penTool}).
 * - `"line"`: a line of straight pieces ({@link polylineTool}).
 * - `"rect"`, `"roundRect"` and `"ellipse"`: the three shapes of {@link shapeTool}.
 * - `"eraser"` and `"partEraser"`: {@link eraserTool} without and with `part: true`.
 * - `"move"` and `"edit"`: {@link moveTool} and {@link editTool}.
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
  | "rect"
  | "roundRect"
  | "ellipse"
  | "eraser"
  | "partEraser"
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
 * {@link shapeTool} draw with them unless you give them a `strokeStyle` or a `lineWidth`.
 *
 * `make` is for customizing the options of the seven built-in tool functions ({@link penTool},
 * {@link lineTool}, {@link polylineTool}, {@link shapeTool}, {@link eraserTool}, {@link moveTool}
 * and {@link editTool}), because {@link Tool} is opaque. If you need pointer behavior of your own,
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
       */
      make?(context: { readonly reach: (event: PointerEvent) => number }): Tool;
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
       */
      make(context: { readonly reach: (event: PointerEvent) => number }): Tool;
    };
/**
 * A file of the drawing, made by the Download control (SVG or PNG) of {@link mountDrawingApp}.
 */
export interface ExportedFile {
  /** Which format was exported. */
  readonly format: "svg" | "png";
  /**
   * The file: an SVG of the lines with the coordinates rounded to 2 digits, or a PNG of twice the
   * pixels of the drawing. With a `backgroundImage`, the PNG is `background`, white, the picture
   * and the lines as the canvas stacks them, one pixel per drawing unit.
   */
  readonly blob: Blob;
  /** Its name with the extension, such as `"drawing.png"`. */
  readonly fileName: string;
}
/**
 * The options of {@link mountDrawingApp}. Every part is on by default, and every option is optional.
 *
 * @remarks
 * Keys. By default they are heard while the focus is in the app, so the keys of the rest of the
 * page stay as they are; the app takes the focus when you start drawing. `shortcuts: "window"` hears
 * them on the whole page. `Ctrl` below is `Cmd` on a Mac.
 *
 * - Ctrl + Z: Undo. Ctrl + Shift + Z, Ctrl + Y: Redo.
 * - Delete, Backspace: remove the selected shape.
 * - Escape: end the line being drawn; with none, clear the selection, close the sheet of shapes or,
 *   in a dialog, cancel. Enter (on the canvas or the page): end the line being drawn.
 * - P, L, R, Shift + R, O: Pen, Line, Rect, Rounded rect, Ellipse. E, Shift + E, V, A: Eraser, Part
 *   eraser, Move, Edit. The keys of the tools change the face of a slot as well.
 * - `+` or `=`, `-`, `0`: zoom in, zoom out (1.25 times each), back to 100%.
 * - `]`, `[`: the selected shape 1.1 times bigger, smaller (around its center). Each press is one
 *   step of Undo.
 * - Arrow keys (Shift: 10 times as far): the selected shape moves 1 unit; with nothing selected,
 *   the view scrolls 50px.
 * - PageUp, PageDown, Home, End: scroll vertically while the app shows part of a long or big
 *   drawing (see `fit` and `scrollBeyond`).
 *
 * The keys do nothing while a text field, a select or an editable element has the focus, and
 * while {@link DrawingApp.disabled} is true. The arrow keys and Enter work while the focus is on
 * the canvas, the app or the page, not on a button or in the list of shapes (Enter on a button
 * still presses it). Escape ends a line that is being drawn wherever the focus is. Without `move`
 * and `edit`, Delete and Escape do nothing for a selection; without `undo`, Ctrl + Z does nothing;
 * `zoom: false` leaves out `+`, `-` and `0`. In the list of shapes, ↑ and ↓ move the focus,
 * Alt + ↑ and Alt + ↓ move the shape, Enter and Space select it, Delete removes it, H hides it and
 * L locks it. In the path data of the selected shape, Ctrl + Enter applies it and Escape puts it
 * back.
 *
 * Theming and CSS contract. The app's styles live in the cascade layer `@layer path2draw-ui`, so
 * any unlayered page CSS, or custom properties set on the container, override them cleanly. These
 * 11 custom properties are the supported styling contract (defaults light / dark):
 *
 * - `--p2d-bg`: the app backdrop (`#f1f3f5` / `#15171a`).
 * - `--p2d-surface`: panels, popovers and buttons (`#ffffff` / `#22262b`).
 * - `--p2d-fg`: primary text and icons (`#1f2328` / `#e6e8eb`).
 * - `--p2d-muted`: secondary text and hints (`#59636e` / `#a3acb5`).
 * - `--p2d-border`: borders and dividers (`#7d8590` / `#6e7781`).
 * - `--p2d-accent`: the active tool, focus rings and accents (`#1971c2` / `#4dabf7`).
 * - `--p2d-accent-fg`: the foreground on `--p2d-accent` (`#ffffff` / `#0b1d2e`).
 * - `--p2d-radius`: the corner radius (`10px`).
 * - `--p2d-gap`: the spacing between controls (`4px`).
 * - `--p2d-target`: the minimum size of an interactive control (`32px`, `44px` on a coarse
 *   pointer).
 * - `--p2d-font`: the UI font family (`system-ui, sans-serif`).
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
   * own. The default is all nine. A name that is not a tool, two tools with the same id, no tool,
   * or a new tool that misses a field throws a TypeError.
   *
   * @remarks
   * The toolbar has five buttons for the nine tools, because tools that do the same kind of thing
   * share one slot: `"rect"`, `"roundRect"` and `"ellipse"` (the group `"shapes"`), `"eraser"` and
   * `"partEraser"` (`"erasers"`), `"move"` and `"edit"` (`"selection"`). A slot shows the tool
   * picked last (the first at the start; it is not saved). The ▾ button beside it opens a menu of
   * its tools, each with its icon and its name: ArrowDown opens it too, the arrow keys, Home and
   * End move in it, Enter or a click picks one, and Escape closes it. With only one tool of a
   * group in `tools` it is an ordinary button, with no ▾, and `{ id: "edit", group: undefined }`
   * gives a tool a button of its own again. A tool of your own joins a slot with the `group` field
   * of its {@link AppTool}; the ▾ button is named by the group, a key of {@link Labels}
   * (`"shapes"`, `"erasers"`, `"selection"`) or the text itself. When nothing is left in the bar on
   * top, the bar goes too.
   */
  tools?: readonly (ToolName | AppTool)[];
  /** The colors to pick from: a CSS color such as `"#e03131"`, or a color with the name that screen readers read and tooltips show (`{ value, label }`). The default is black, red, orange, green and blue. False leaves them out: lines are drawn in `color`. */
  colors?:
    | readonly (
        | string
        | {
            readonly value: string;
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
            readonly value: number;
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
   */
  paintPopover?: boolean;
  /** False leaves out Undo and Redo, and their keys. The default is true. */
  undo?: boolean;
  /** False leaves out the button that removes every shape. The default is true. Clear is one step of Undo; see `confirmClear` */
  clear?: boolean;
  /**
   * False leaves out the list of shapes and its button. The default is true.
   *
   * @remarks
   * The list shows each shape with a name, and lets you select, reorder, hide, lock and remove it.
   * On a narrow container it opens as a sheet from the bottom.
   */
  layers?: boolean;
  /**
   * False leaves out the zoom bar, the keys that zoom (`+`, `-`, `0`) and the gestures (pinch,
   * Ctrl or ⌘ + wheel, two-finger scrolling). The keys that resize and move the selected shape
   * stay. The default is true.
   *
   * @remarks
   * The zoom bar is a small bar over the corner of the canvas (bottom right; top right when the
   * app is narrower than 640px): **−**, the zoom (press it to go back to 100%) and **+**. Each
   * press is 1.25 times, around the middle of the view; the zoom goes from 100% to 800%. The zoom
   * is only the view: it is not saved, not exported and not an undo step. The app also turns on
   * the gestures of {@link zoomGestures} (pinch, Ctrl or ⌘ + wheel, two-finger scrolling), and
   * screen readers hear the zoom (`aria-live`). The scroll bars and the page keys of `fit` and
   * `scrollBeyond` work with `zoom: false` too; the wheel and two fingers come with `zoom`.
   */
  zoom?: boolean;
  /**
   * False leaves out the details of the selected shape under the list of shapes: its line and fill
   * colors (any CSS color), its width, its opacity, its dash, line ends, corners and fill rule, and
   * its path data. The default is true; without `layers` there are none.
   *
   * @remarks
   * Nothing selected: the details are not shown. Each change is one step of Undo.
   *
   * - A color (line and fill alike) is a **None** box, a swatch and a text field. The field takes
   *   any CSS color (`#e03131`, `rgb()`, `rgba()`, `hsl()`, a name), also one with an alpha, which
   *   is kept as typed; a wrong one says "Not a color" and the shape stays as it was. Pick or type
   *   a color while None is checked and it turns the line or the fill on again. A folded Color
   *   details part under the field is described at `customColor`.
   * - **None** takes the line or the fill away, so a shape can be only a fill or only a line. It
   *   puts back the color the shape had before (then the other color, then the color of the app).
   *   The last one of the two cannot be taken away: its None box is disabled ("Keep line or
   *   fill"). A shape added with `drawing.add(d, {})` has neither; both boxes are checked and
   *   either can be unchecked. While there is no line, the width is disabled.
   * - The line width is a number over 0. The opacity (`globalAlpha`) is a slider from 0% to 100%;
   *   the shape gets it once, when the slider is let go. 100% is written as no `globalAlpha`.
   * - **Style details** is a closed part with the rest of {@link PathStyle}. **Dash** is a choice
   *   of Solid, Dashed (`8, 4`), Dotted (`2, 4`), Dash-dot (`10, 4, 2, 4`) and Custom, with the
   *   numbers beside it; type them with commas or spaces (`6 3`) and press Enter. Numbers that are
   *   not 0 or more say "Enter numbers of 0 or more" and the shape stays as it was; Escape puts
   *   back the shape's own. **Dash offset** is disabled while the line is solid. **Line cap**
   *   (Flat, Round, Square) and **Corners** (Sharp, Round, Bevel) are radio buttons with a small
   *   picture each, so they do not rely on color. **Miter limit** is a number over 0 (10 when not
   *   set), and is disabled unless the corners are Sharp. **Fill rule** (Nonzero, Even-odd) is
   *   disabled while there is no fill. A choice of the default is written as no value.
   * - **Position & size** is a closed part with the box of the shape ({@link PathInfo.bounds}, in
   *   drawing units, two decimals). **X** and **Y** move the shape with its `transform`. **W** and
   *   **H** resize it from its top left corner, and the lock button beside them (**Lock aspect
   *   ratio**, on at first) keeps the two in proportion; both are at least 1 (anything smaller,
   *   or not a number, goes back to what it was), and a vertical line has no W and a horizontal
   *   line no H. The shape is written again with {@link Drawing.update}, so the scale goes into its
   *   geometry and the line stays as wide as it was drawn. A rectangle, a rounded rectangle and an
   *   ellipse are written again in the form {@link editTool} has handles for, so they keep them;
   *   any other path is scaled point by point (an arc becomes the scaled ellipse). **Corner
   *   radius** shows for a rectangle and a rounded rectangle written as {@link shapeTool} writes
   *   them: 0 is a rectangle, more is a rounded rectangle, up to half of the shorter side.
   * - **Path data** has two buttons and a closed **Points** list above the path data. **Close
   *   path** / **Open path** adds or takes away the closing `Z` of one line of `M L Q C` (two sides
   *   or more, or one curve); it is not there for a rectangle, a rounded rectangle, an ellipse, a
   *   path with an arc or with more than one line. **Edit on canvas** switches to the edit tool and
   *   keeps the shape selected; it is there only when the app has the edit tool. **Points** has a
   *   row for each command (`M L Q C A`, not `Z`) with a number field for each coordinate: **X** and
   *   **Y** of its end point, **C1 X/Y** and **C2 X/Y** of a `C`, **Q X/Y** of a `Q`, and **RX** and
   *   **RY** (more than 0) of an `A`. Enter or leaving the field writes it as one step of Undo; a
   *   value that is not a number goes back. Only that command changes, and with an end point also
   *   the control points that hang on it move by the same amount, as {@link editTool} does. At
   *   most 30 rows are made at first; a longer path has a **Show all N points** button.
   * - The path data is checked 150 ms after you stop typing, and the message says at which
   *   character it is wrong. Apply (or Ctrl + Enter, or leaving the field) writes it with
   *   {@link Drawing.update}; Revert (or Escape) puts back the shape's own. Path data that is wrong
   *   is never written.
   */
  inspector?: boolean;
  /** The Download control: true (the default) shows a Download menu for SVG and PNG, false leaves it out, or pass the formats in their order, such as `["png"]` (one format becomes a button that downloads at once). */
  export?: boolean | readonly ("svg" | "png")[];
  /**
   * The keys. True (the default) hears them while the focus is in the app; `"window"` hears them
   * on the whole page, for a page that is only the app; false binds none. The list of keys is in
   * the remarks of {@link DrawingAppOptions}.
   */
  shortcuts?: boolean | "window";
  /**
   * Called with `drawing.toJSON()` after every change: a stroke that ended, Undo, Redo, Clear, and
   * every change in the list of shapes. Not in the middle of a stroke, and not for the drawing the
   * app starts with.
   *
   * @remarks
   * Send it to your server. It is what `data` takes, so what `onChange` got starts the app again.
   */
  onChange?: (data: DrawingData) => void;
  /**
   * Gets the file from the Download menu or button instead of downloading it. While the promise it
   * returns is pending, the Download control is disabled.
   *
   * @remarks
   * Use it to show the exported file on the page, or to upload it.
   */
  onExport?: (file: ExportedFile) => void | Promise<void>;
  /**
   * Asked before Clear. Return false (or a promise of false) to keep the drawing. Without it,
   * Clear removes every shape at once, and a notice under the canvas offers Undo for 6 seconds.
   *
   * @remarks
   * The notice says "Everything cleared" with an Undo button. The 6 seconds are counted again from
   * when the focus or the pointer leaves it. One Undo, or Ctrl + Z, brings everything back; the
   * notice goes away at once when the drawing changes, and gives the focus it had to the app, or to
   * the Undo button after its own Undo. Pass `confirmClear` only if you want a question first.
   */
  confirmClear?: () => boolean | Promise<boolean>;
  /** The name of the exported file, without the extension. The default is `"drawing"`. */
  fileName?: string;
  /**
   * The width of a new drawing, in drawing units. The default is the width the canvas has room
   * for, or the width of `backgroundImage`.
   */
  width?: number;
  /**
   * The height of a new drawing, in drawing units. The default is the height the canvas has room
   * for, or the height of `backgroundImage`.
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
   * How the drawing fits the room of the canvas.
   *
   * @remarks
   * - `"contain"` (the default): the whole drawing, as large as the room lets it be.
   * - `"width"`: the width of the drawing, one CSS pixel per drawing unit or narrower, and as tall
   *   as the room. A taller drawing scrolls up and down: the wheel, two fingers, the scroll bar at
   *   the right, PageUp, PageDown, Home and End. For a long page, such as a full-page screenshot.
   * - `"auto"`: `"width"` when the whole drawing would be narrower than 45% of the room, and
   *   `"contain"` otherwise. It chooses again when the room changes size (a window resized or a
   *   phone turned), and keeps the drawing and Undo.
   *
   * 100% on the zoom bar is the drawing as it fits. The scroll bar and the page keys work with
   * `zoom: false` too.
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
   * at the right and bottom of the paper, with the wheel (Shift + wheel goes sideways), or with two
   * fingers on the canvas; one finger on the canvas draws. With the canvas or app focused, the arrow
   * keys with no shape selected, PageUp, PageDown, Home and End scroll vertically. The bars and
   * page keys also work with `zoom: false`, and Tab can focus the canvas for keyboard scrolling.
   */
  scrollBeyond?: { width: number; height: number };
  /** The drawing to start from, what `drawing.toJSON()` returned. It wins over the saved drawing of `storageKey`. */
  data?: DrawingData;
  /**
   * Keeps the drawing in `localStorage` under this key: it is saved 300 ms after the last change (at
   * once when the page is hidden or the app is destroyed), and loaded the next time. A saved
   * drawing that cannot be read is left out, and the drawing starts blank. A drawing without shapes
   * removes the key.
   */
  storageKey?: string;
  /** The id of the first tool. The default is the first tool. */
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
   * The drawing of path2draw on the canvas: `toJSON()`, `toSVG()`, `toBlob()`, `undo()`, events…
   *
   * @remarks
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
   * @throws `TypeError` when set to an id that is not in the app's `tools`
   */
  get tool(): string;
  set tool(id: ToolName | (string & {}));
  /** Takes the app away: the drawing, the parts and the keys. The container is as it was. */
  destroy(): void;
}
/**
 * Adds a whole drawing app to the container, in one call: a canvas, the tools, the colors and the
 * widths, Undo, Redo and Clear, Download (SVG and PNG), the list of shapes with the details of the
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
 * - Narrower than 640px: Undo, Redo, Clear, Download and the button of the list of shapes on top,
 *   the canvas, then the tools with the button of the colors and the widths at the end of their row
 *   (the tools take a second row when large text, or an app narrower than about 340px, makes them
 *   too wide to fit). The panel of the colors and the widths opens above its button. The list of
 *   shapes opens as a sheet from the bottom.
 * - 640px or wider: the tools and, under them, the button of the colors and the widths in a column
 *   on the left, the canvas in the middle, the list of shapes on the right. The panel opens beside
 *   its button, over the canvas. The same button closes and opens the list.
 * - Low and wide (480px high or less, and at least 1.3 times as wide as high, such as a phone held
 *   sideways), at any width: the tools (by their icons; their names stay for screen readers and in
 *   their tooltips) and the button of the colors and the widths in a column on the left, the canvas
 *   in the middle with the whole height, and Undo, Redo, Clear, Download and the button of the list
 *   of shapes in a column on the right. The list of shapes starts closed and opens over the canvas
 *   from the right. The app marks this with `data-p2d-low` on its root.
 *
 * The canvas keeps the aspect ratio of the drawing inside the room it has. "Draw here" shows while
 * the drawing is empty. The app keeps clear of the notch of a phone on its sides and at the bottom
 * (`env(safe-area-inset-*)`); a page that reaches under the notch (`viewport-fit=cover`) keeps
 * clear of it at the top itself.
 *
 * Accessibility:
 *
 * - The tools, the colors and the widths are radio buttons in a `<fieldset>` with a `<legend>`:
 *   arrow keys move between them, and screen readers say "Pen, 1 of 5". The tools of a slot are one
 *   of the five: only the one the slot shows is there. Its ▾ button is named "More shapes", "More
 *   erasers" or "More ways to select" (`aria-haspopup="menu"`, `aria-expanded`); the menu is a
 *   popover with `role="menu"`, its items are `menuitemradio` with `aria-checked`, and the focus
 *   goes to the tool that is showing when it opens and back to the slot when a tool is picked (to
 *   ▾ on Escape).
 * - The button of the colors and the widths is named "Color and width" (`aria-haspopup="dialog"`,
 *   `aria-expanded`); its panel is a popover with `role="dialog"` and the same name, and the focus
 *   goes to the color that is picked when it opens. Inside, a radio group ("Line or fill")
 *   switches between line color and fill color. The Download button (`aria-haspopup="menu"`) opens
 *   a popover with `role="menu"` of two `menuitem`s. Escape in a panel or a menu closes only that,
 *   gives the focus back to its button, and leaves a dialog around the app open.
 * - Every button that shows only an icon has an `aria-label`, and a `title` that names its key.
 *   Hide and Lock are `aria-pressed`; the row of the selected shape is `aria-current`; the button
 *   of the sheet has `aria-expanded` and `aria-controls`.
 * - The focus shows as a ring (`:focus-visible`). A button is 44px on a touch screen and 32px
 *   otherwise. The colors meet WCAG AA, light and dark. The list of shapes is `role="list"`.
 * - The sheet of the list of shapes on a narrow screen is a dialog while it is open:
 *   `role="dialog"` and `aria-modal`, named by the title of the list. The focus moves to its close
 *   button and goes round inside it with Tab, the rest of the app is `inert` (a browser before
 *   Chrome 102, Firefox 112 and Safari 15.5 ignores `inert`), and Escape or the close button gives
 *   the focus back to the button that opened it.
 * - In forced colors (Windows high contrast), the tool that is picked is filled with `Highlight`,
 *   the color swatches keep their colors, the width samples are drawn, and the color or width that
 *   is picked has a ring.
 * - The canvas is an image (`role="img"`) named "Drawing". The list of shapes reads where a moved
 *   shape went (`aria-live`). The zoom bar has named buttons (the one that puts the zoom back is
 *   "Reset zoom 125%", with the percentage it shows), and the zoom is read aloud (`aria-live`)
 *   when it changes.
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
   * since it opened. Return false (or a promise of false) to keep drawing.
   */
  confirmCancel?: () => boolean | Promise<boolean>;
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
   * The PNG, as the Download PNG option makes it: twice the pixels of the drawing, or, with a
   * `backgroundImage`, `background`, white, the picture and the lines as the canvas stacks them,
   * one pixel per drawing unit.
   */
  readonly png: Blob;
  /** The SVG text, as the Download SVG option makes it (coordinates rounded to 2 digits). */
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
 * nothing), and the focus goes back where it was when the question is answered "no". The page
 * behind does not scroll: the dialog and its backdrop have `overscroll-behavior: contain` (a
 * browser that ignores it on a box that does not scroll, such as Safari, may move the page a
 * little), and the app leaves the style of the page alone.
 */
export declare function openDrawingAppDialog(
  options?: DrawingAppDialogOptions,
): Promise<DrawingAppDialogResult | null>;

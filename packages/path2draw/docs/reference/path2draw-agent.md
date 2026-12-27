# `path2draw/agent`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Tools for an AI agent to read and change a drawing, with `registerDrawingTools`: registered with
WebMCP when the browser has it, and callable from your own code in every browser.

`registerDrawingTools(drawing)` takes a drawing of `path2draw` (or `app.drawing` of
`path2draw/ui`), registers its tools with WebMCP, and returns them with `list`, `call` and
`dispose`. Nothing is registered until you call it.

It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
page that does not import it carries none of it.

```ts
import { … } from "path2draw/agent";
```

| Functions | |
| --- | --- |
| [`registerDrawingTools`](#registerdrawingtools) | Gives an AI agent tools to read and change a drawing. |

| Types | |
| --- | --- |
| [`DrawingToolInfo`](#drawingtoolinfo) | One tool of [`DrawingTools`](#drawingtools), as an agent sees it. |
| [`DrawingTools`](#drawingtools) | What [`registerDrawingTools`](#registerdrawingtools) returns. |
| [`DrawingToolsSurface`](#drawingtoolssurface) | Where [`registerDrawingTools`](#registerdrawingtools) registered the tools. |
| [`RegisterDrawingToolsOptions`](#registerdrawingtoolsoptions) | The options of [`registerDrawingTools`](#registerdrawingtools). |

## Functions

### `registerDrawingTools`

```ts
function registerDrawingTools(drawing: Drawing, options?: RegisterDrawingToolsOptions): DrawingTools;
```

Gives an AI agent tools to read and change a drawing: registers them with WebMCP, the API
through which a page hands tools to the agent of the browser, and returns them for an agent of
your own. For a drawing of [`draw`](path2draw.md#draw), or the one of the drawing app
(`registerDrawingTools(app.drawing)`).

Nothing is registered until you call it: `draw`, `mountDrawingApp` and `openDrawingAppDialog`
register no tool, and a page that does not import `path2draw/agent` carries none of it. It
writes nothing on `window`.

The tools act on the drawing through its public members, as your own code does. Every place
and size they take and give is in drawing units, the units of [`Drawing.width`](path2draw.md#drawingwidth) and
[`Drawing.height`](path2draw.md#drawingheight): the origin is the top-left corner (on an infinite canvas, where the
drawing started, and places can be negative), x grows to the right and y grows downward. The
zoom and the scroll of the view do not change them.

The tools (their names start with `path2draw_`):

- `path2draw_read_drawing` reads the drawing: its size (on an infinite canvas, the part in view:
 its `x`, `y`, `width` and `height`, with `infinite: true`), each shape (bottom to top, with the box
 around it as it is drawn, its style, and whether it is hidden or locked; its path data when
 asked for), the box around the visible shapes, the ids the person has selected, whether there
 is something to undo or redo, and the color, fill and line width of the next shape.
- `path2draw_edit_shapes` adds, changes and removes shapes in one call (up to 100 of each). A
 shape to add is SVG path data, a `rect`, an `ellipse`, a `line` or a `polyline`, drawn in the
 color, fill and line width of the next shape unless it has a `style`, or a `text`
 (`{ value, x, y, size, family }`, with `x` and `y` the top-left corner of its box): the same
 text shape as [`textTool`](path2draw.md#texttool) makes, in `style.fillStyle` or the color of the next shape. It
 takes no `strokeStyle`; `value` is at most 1000 characters and not only spaces, `size`
 (default 20) at most 10000, `x` and `y` from -1000000 to 1000000. A shape to change takes
 a new form or `style`, `moveBy` or `transform`, a place in the stack (`above`, `below`),
 `hidden` and `locked`. A shape to add and a shape to change both take `groups`
 ([`ShapeData.groups`](path2draw.md#shapedata); `[]` takes a shape out of all): an agent that draws a picture with several shapes gives them one group, and the
 person can then move them as one. `change` and `remove` take the ids of shapes only, not of
 groups; removing all of a group that can be selected removes its hidden and locked shapes
 too, as [`Drawing.remove`](path2draw.md#drawingremove) does, with the groups as `add` and `change` of the same call
 leave them. Everything is checked first: if one item is wrong, nothing is
 written, and the result is `{ error, issues }` whose `path`s name the item (`add[2].path`,
 with the `offset` for path data). It gives the ids it wrote, the number of undo steps the
 call made (0 to 2: the add and change are one step, the remove another), and the new state
 as `path2draw_read_drawing` gives it.
- `path2draw_undo` and `path2draw_redo` go back and forward `steps` steps (1 to 50), and give
 how many they took and the new state.
- `path2draw_export` gives the drawing as SVG text ([`Drawing.toSVG`](path2draw.md#drawingtosvg)), or as the saved
 drawing of [`Drawing.toJSON`](path2draw.md#drawingtojson).

It looks for WebMCP in `window.toolManager`, `document.modelContext` and
`navigator.modelContext`, in this order, and registers every tool with the first that has a
`registerTool` function, in the form that place takes ([`DrawingToolsSurface`](#drawingtoolssurface)), with the
signal of an `AbortController` that [`DrawingTools.dispose`](#drawingtoolsdispose) aborts. Every tool is
registered as one whose result is untrusted: the words of a drawing are data, whoever wrote
them. A page without WebMCP (most browsers today) still has
[`DrawingTools.list`](#drawingtoolslist) and [`DrawingTools.call`](#drawingtoolscall). The tools of one drawing can be
registered at a time on a page, because the names are the same: dispose of the tools of one
drawing before you register those of another.
```ts
import { registerDrawingTools } from "path2draw/agent";

const tools = registerDrawingTools(drawing);
console.log(await tools.registered); // "document.modelContext", or null without WebMCP
const state = await tools.call("path2draw_read_drawing");
tools.dispose();
```

| Parameter | |
| --- | --- |
| `drawing` | The drawing the tools read and change. |
| `options` | Whether to register the tools with WebMCP. |

**Returns:** The tools: where they were registered, and `list`, `call` and `dispose`

**Throws:** `TypeError` if `drawing` is not a drawing

## Types

### `DrawingToolInfo`

```ts
interface DrawingToolInfo { … }
```

One tool of [`DrawingTools`](#drawingtools), as an agent sees it: what [`DrawingTools.list`](#drawingtoolslist) gives for
each, and what is registered with WebMCP besides the function that runs it.

| Member | Type | |
| --- | --- | --- |
| `annotations` | `{ readonly readOnlyHint: boolean; readonly untrustedContentHint: boolean; }` | Hints for the agent |
| `description` | `string` | What the tool does and when to use it, in English, for an agent |
| `inputSchema` | `Readonly<Record<string, unknown>>` | The JSON Schema of what the tool takes: an object |
| `name` | `string` | The name of the tool, which [`DrawingTools.call`](#drawingtoolscall) takes. Each starts with `path2draw_` |
| `outputSchema?` | `Readonly<Record<string, unknown>>` | The JSON Schema of what the tool returns, `{ error }` included. Every tool of `path2draw/agent` has one |

### `DrawingTools`

```ts
interface DrawingTools { … }
```

What [`registerDrawingTools`](#registerdrawingtools) returns: the tools of one drawing, for an agent.

#### `DrawingTools.call`

```ts
call(name: string, input?: unknown): Promise<unknown>;
```

Runs a tool as WebMCP runs it, and gives what it returns: plain JSON. A tool does not throw:
a wrong input, the name of no tool, or a call after [`DrawingTools.dispose`](#drawingtoolsdispose) gives
`{ error }` (with `issues` that say which part of the input is wrong, when it is known), which
an agent reads to try again.

| Parameter | |
| --- | --- |
| `name` | The name of the tool, as [`DrawingTools.list`](#drawingtoolslist) gives it. |
| `input` | What the tool takes, as its `inputSchema` describes it. Default `{}` |

**Returns:** A promise of what the tool returned: a copy that shares nothing with the drawing or
with an earlier result

#### `DrawingTools.dispose`

```ts
dispose(): void;
```

Takes the tools out of WebMCP (it aborts the signal they were registered with). After it,
[`DrawingTools.call`](#drawingtoolscall) gives `{ error }`. Calling it again does nothing. The drawing stays
as it is. Call it when the drawing leaves the page, before `drawing.destroy()`.

#### `DrawingTools.list`

```ts
list(): DrawingToolInfo[];
```

The tools, as an agent sees them: their names, descriptions and JSON Schemas. Give them to an
agent that is not the browser's (one on the page, or a test), and run what it asks for with
[`DrawingTools.call`](#drawingtoolscall).

**Returns:** New copies on every call

#### `DrawingTools.registered`

```ts
readonly registered: Promise<DrawingToolsSurface | null>;
```

Where the tools were registered with WebMCP, once every tool is: the
[`DrawingToolsSurface`](#drawingtoolssurface) that took them, or `null` if the page has no WebMCP, if
[`RegisterDrawingToolsOptions.webMcp`](#registerdrawingtoolsoptions) is `false`, if the browser
refused a tool (then none of them stays registered), or if [`DrawingTools.dispose`](#drawingtoolsdispose) was
called first. It never rejects. [`DrawingTools.list`](#drawingtoolslist) and [`DrawingTools.call`](#drawingtoolscall) work in
every case

### `DrawingToolsSurface`

```ts
type DrawingToolsSurface = "toolManager" | "document.modelContext" | "navigator.modelContext";
```

Where [`registerDrawingTools`](#registerdrawingtools) registered the tools: the first of these that the page has
with a `registerTool` function, in this order. They are the places the WebMCP API has had in
the browsers that have it behind a flag, as the draft of the API changed.

`"toolManager"` takes a tool in the form of the draft of December 2026: its description, schemas
and hints inside `naturalLanguageProperties`, with the hints `effectHint` and `outputTrustHint`.
The two `modelContext` places take them beside the name, with the hints `readOnlyHint` and
`untrustedContentHint`. [`registerDrawingTools`](#registerdrawingtools) gives each place its form.

### `RegisterDrawingToolsOptions`

```ts
interface RegisterDrawingToolsOptions { … }
```

The options of [`registerDrawingTools`](#registerdrawingtools).

| Member | Type | |
| --- | --- | --- |
| `webMcp?` | `boolean` | `false` registers nothing with WebMCP: [`DrawingTools.registered`](#drawingtoolsregistered) is `null`, and the tools are reached through [`DrawingTools.list`](#drawingtoolslist) and [`DrawingTools.call`](#drawingtoolscall) only. For a page that hands the tools to an agent of its own and checks each call first (refusing a change while the drawing is being sent, for example): a tool registered with WebMCP runs without those checks. Default `true` |

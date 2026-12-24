# AI agent tools (WebMCP)

With `path2draw/agent`, an AI agent in the browser draws on the same canvas as the person. You ask "draw a house and move it to the right", the agent calls the tools of your page, and the drawing changes in front of you. You can go on drawing, and undo what the agent did.

## What WebMCP is

[WebMCP](https://github.com/webmachinelearning/webmcp) is a proposed web standard by which a page hands tools of its own to an agent of the browser: a name, a description, a schema of the input, and a function of the page that runs. Without it, an agent has to look at screenshots and click or drag where it guesses the controls are. With it, the agent says "move the shape `roof` 40 to the right" and your code does exactly that.

## From your page to a drawing

1. **The page registers the tools.** One call, after `draw` (or with `app.drawing` of `path2draw/ui`):

   ```ts
   import { draw, penTool } from "path2draw";
   import { registerDrawingTools } from "path2draw/agent";

   const drawing = draw(document.querySelector("canvas")!, {
     width: 800,
     height: 600,
     background: "#fff",
     tool: penTool({ lineWidth: 4 }),
   });
   const drawingTools = registerDrawingTools(drawing);
   ```

2. **The browser lists them** for its agent: the five tools below.
3. **The person asks** the agent for something.
4. **The agent calls a tool**, the page runs it, and the drawing changes.
5. **The person goes on:** draws, moves, or undoes. The agent reads the result the next time.

## What it looks like

The calls, results and pictures below are real: they were run in Chrome 159 through the WebMCP tools of the page above, by hand. A model chooses its own ids, colors and places, so what yours sends differs.

### "Draw a house, then move it to the right."

`path2draw_edit_shapes`:

```json
{
  "add": [
    {
      "id": "wall",
      "rect": { "x": 180, "y": 300, "width": 200, "height": 150 },
      "style": { "strokeStyle": "#495057", "lineWidth": 4, "fillStyle": "#fff3bf" },
      "groups": ["house"]
    },
    {
      "id": "roof",
      "polyline": { "points": [[160, 300], [280, 200], [400, 300]], "closed": true },
      "style": { "strokeStyle": "#495057", "lineWidth": 4, "fillStyle": "#ced4da" },
      "groups": ["house"]
    },
    {
      "id": "door",
      "rect": { "x": 255, "y": 370, "width": 50, "height": 80 },
      "style": { "strokeStyle": "#495057", "lineWidth": 4, "fillStyle": "#a5d8ff" },
      "groups": ["house"]
    }
  ]
}
```

It returns `"added": ["wall", "roof", "door"]`, `"undoSteps": 1` and every shape with its box.

![A house: a yellow wall, a gray roof and a blue door, left of the middle](images/agent-1-house.png)

Then `path2draw_edit_shapes` again:

```json
{
  "change": [
    { "id": "wall", "moveBy": { "dx": 220, "dy": 0 } },
    { "id": "roof", "moveBy": { "dx": 220, "dy": 0 } },
    { "id": "door", "moveBy": { "dx": 220, "dy": 0 } }
  ]
}
```

It returns `"changed": ["wall", "roof", "door"]`; the box of `wall` now starts at `"x": 400`.

![The same house, moved to the right](images/agent-2-moved.png)

### "What is in this picture? Make the roof red."

`path2draw_read_drawing` with `{}`. The model gets no pixels, only data such as this (shortened), and describes the picture from the ids, groups, boxes and colors:

```json
{
  "width": 800,
  "height": 600,
  "shapes": [
    {
      "id": "wall",
      "bounds": { "x": 400, "y": 300, "width": 200, "height": 150 },
      "groups": ["house"]
    },
    {
      "id": "roof",
      "bounds": { "x": 380, "y": 200, "width": 240, "height": 100 },
      "groups": ["house"]
    },
    {
      "id": "door",
      "bounds": { "x": 475, "y": 370, "width": 50, "height": 80 },
      "groups": ["house"]
    }
  ],
  "canUndo": true
}
```

Then `path2draw_edit_shapes`:

```json
{ "change": [{ "id": "roof", "style": { "fillStyle": "#ff8787" } }] }
```

![The house with a red roof](images/agent-3-red-roof.png)

### You draw a line, then: "Take that line away."

![A black line drawn by the person under the house](images/agent-4-person.png)

`path2draw_read_drawing` now lists a fourth shape, the line, with an id that path2draw made. `path2draw_undo` with `{}` returns `"undone": 1` and `"canRedo": true`, and the line is gone.

## The five tools

| Tool                     | Input                                            | Result                                                                      |
| ------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------- |
| `path2draw_read_drawing` | `{}`, or `ids`, `includePathData`                | the size, every shape (id, box, style), the selection, `canUndo`, `canRedo` |
| `path2draw_edit_shapes`  | `add`, `change`, `remove` (up to 100 items each) | `added`, `changed`, `removed`, `undoSteps`, and the drawing as it is now    |
| `path2draw_undo`         | `{}`, or `steps` (1 to 50)                       | `undone`, and the drawing                                                   |
| `path2draw_redo`         | `{}`, or `steps` (1 to 50)                       | `redone`, and the drawing                                                   |
| `path2draw_export`       | `{ "format": "svg" }` or `{ "format": "json" }`  | `{ "svg": … }` or `{ "json": … }`                                           |

**They can** draw paths, rectangles, ellipses, lines, polylines and texts; paint them; move, redraw, stack, group, hide and lock them; and hand back the drawing as SVG or as saved data.

**They cannot** add an image or read the picture of one, change the words of a text (remove it and add a new one), change the size or the background, zoom or scroll, or select shapes for the person. Every field is in [the reference](reference/path2draw-agent.md).

A tool never throws. A wrong input returns `error` and `issues`, and **nothing of that call is written**:

```json
{
  "error": "change[0].id: no shape in the drawing has this id",
  "issues": [{ "path": "change[0].id", "message": "no shape in the drawing has this id" }]
}
```

## Where it works

As of 2026-12-24. WebMCP is a draft and this changes fast.

**Turning it on:**

| Where                      | What to do                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Your own Chrome            | enable `chrome://flags/#enable-webmcp-testing` and relaunch ([Chrome's documentation](https://developer.chrome.com/docs/ai/webmcp)); the page on `https:` or `localhost` |
| The visitors of your site  | register for the [origin trial](https://developer.chrome.com/blog/ai-webmcp-origin-trial) (from Chrome 149)                                                              |
| A Chrome started by a tool | `--enable-features=WebMCP`                                                                                                                                               |
| Other browsers             | not tried                                                                                                                                                                |

The tools were registered and run in Chrome 159 (macOS, headless, a temporary profile) with `--enable-features=WebMCP`. The flag page itself was not tried.

**Which agent can call the tools:**

| Agent                                  | State                                                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Claude Code with Chrome DevTools MCP   | listing and running the tools was checked through that server; a model choosing the calls was not tried. [Set up](#claude-code)                                                                        |
| Model Context Tool Inspector extension | named in [Chrome's documentation](https://developer.chrome.com/docs/ai/webmcp); it uses Gemini with your API key. Not tried                                                                            |
| Gemini in Chrome                       | [announced](https://developer.chrome.com/blog/chrome-at-io26) by Google; not confirmed as available                                                                                                    |
| Claude in Chrome                       | **support not confirmed**: [its documentation](https://code.claude.com/docs/en/chrome) does not mention WebMCP, and a [request for it](https://github.com/anthropics/claude-code/issues/76809) is open |

### Claude Code

[Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) gives Claude Code the tools `list_webmcp_tools` and `execute_webmcp_tool` (Chrome 150 or later):

```sh
claude mcp add chrome-devtools -- npx chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chrome-arg=--enable-features=WebMCP
```

Start your dev server, then ask:

> Open http://localhost:5173, list the WebMCP tools of the page and draw a house with them. Then move it to the right.

It opens a Chrome window with a profile of its own, and you can draw in that window too. The agent can read and change everything in that browser, so do not sign in to anything there.

## Check that it is registered

```ts
import { draw } from "path2draw";
import { registerDrawingTools } from "path2draw/agent";

const drawing = draw(document.querySelector("canvas")!, { width: 800, height: 600 });
const drawingTools = registerDrawingTools(drawing);

console.log(await drawingTools.registered); // "document.modelContext", or null
```

In the console of the browser, `await document.modelContext.getTools()` lists the five tools.

Without WebMCP nothing goes wrong: `registered` is `null`, no agent of the browser sees the tools, and `drawingTools.list()` and `drawingTools.call(name, input)` still work. If you get `null` where you expect a name, check the flag and that the page is on `https:` or `localhost`.

## Undo, and drawing together

The agent and the person share one history. Each call of `path2draw_edit_shapes` is one or two steps (`undoSteps`), and each stroke of the person is one. So `path2draw_undo` takes back **the latest change, whoever made it**. Ask the agent to read the drawing before it undoes. `path2draw_redo` has nothing to bring back once the drawing changed after an undo.

## Untrusted input

- Words in a drawing are data a person wrote, or that came with a saved drawing. A model that reads them can take them for instructions, so give it no other tools that could do harm on their say-so.
- The tools can remove every shape, with no confirmation. Undo is the way back.
- `dispose()` takes the tools back from the browser.

## Without WebMCP

The same five tools work two other ways, with Claude or with any model that supports tool calling.

### A script in the page

Put `window.drawingTools = drawingTools;` in your page. A coding agent with a browser tool that runs JavaScript can then call `drawingTools.list()` and `drawingTools.call(name, input)`. Tell it so: "`window.drawingTools.list()` describes the drawing tools of the page; use them to draw a house." This was checked with the [Playwright CLI](https://github.com/microsoft/playwright-cli). If `window.drawingTools` is undefined, reload the page and look at its console.

### The Claude API in your app

The drawing is in the browser and the API key must not be, so the page runs the tools and your server talks to Claude. The server, with `@anthropic-ai/sdk` ([tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)):

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // the key stays on the server

export async function POST(request: Request): Promise<Response> {
  // check who is asking before this line: every request here costs money
  const { messages, tools } = await request.json();
  const reply = await client.beta.messages.create({
    model: "claude-opus-5-6",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // another model answers what this one declines
    system:
      "You draw on the person's canvas with the tools. Read the drawing before you change it.",
    messages,
    tools,
  });
  return Response.json(reply);
}
```

The page gives Claude the tools, runs every call Claude returns, and sends the results back until Claude is done:

```ts
import { draw, penTool } from "path2draw";
import { registerDrawingTools } from "path2draw/agent";

const drawing = draw(document.querySelector("canvas")!, {
  width: 800,
  height: 600,
  tool: penTool(),
});
const drawingTools = registerDrawingTools(drawing);

const tools = drawingTools
  .list()
  .map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }));

type Block = { type: string; id: string; name: string; input: unknown; text?: string };
const messages: unknown[] = [];

export async function ask(request: string): Promise<Block[]> {
  const before = messages.length;
  messages.push({ role: "user", content: request });
  for (let turn = 0; turn < 10; turn++) {
    const response = await fetch("/api/claude", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages, tools }),
    });
    if (!response.ok) break;
    const reply: { stop_reason: string; content: Block[] } = await response.json();
    messages.push({ role: "assistant", content: reply.content });
    if (reply.stop_reason === "end_turn") return reply.content;
    if (reply.stop_reason !== "tool_use") break;

    const results = [];
    for (const block of reply.content) {
      if (block.type !== "tool_use") continue;
      const result = await drawingTools.call(block.name, block.input);
      results.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
        is_error: typeof result === "object" && result !== null && "error" in result,
      });
    }
    messages.push({ role: "user", content: results });
  }
  messages.length = before; // a half-done exchange would break the next request
  throw new Error("Claude did not finish");
}
```

`await ask("Draw a house and move it to the right")` resolves to what Claude says at the end. This loop was checked against a stand-in for the API, not against a model.

- **400 from the API:** send `response.content` back as it came, and answer every `tool_use` block with a `tool_result` in the next message.
- **The loop does not end:** the limit of 10 turns stops it. Raise it for larger drawings.
- **Shapes stay after an error:** calls that already ran are not taken back. `drawing.undo()` does that.

A page whose buttons call the tools is in the source: [demo/testing/pages/agent](../../../demo/testing/pages/agent).

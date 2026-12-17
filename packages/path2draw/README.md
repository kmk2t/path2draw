<!-- A copy of the README.md of the repository, made by scripts/readme-copy.mjs. Edit that file, then run bun run readme. -->

# path2draw

Hand drawing on a `<canvas>`, with undo. Every shape is SVG path data with an id. No dependencies.

[![CI](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg)](https://github.com/kmk2t/path2draw/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![npm](https://img.shields.io/npm/v/path2draw)](https://www.npmjs.com/package/path2draw)

<p align="center">
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.webp" width="560" alt="The drawing app: the pen writes “hello”, the rounded rectangle tool, picked from the shapes menu, draws a frame and the edit tool fills it with pale blue, the pen draws a house on it, the move tool moves the frame, the edit tool pulls up the top of the roof, a click on a color recolors it, the trim tool rubs out a piece of a line, and undo brings it back"></a>
  <a href="https://kmk2t.github.io/path2draw/"><img src="https://github.com/kmk2t/path2draw/raw/main/media/demo.png" width="175" alt="The same app on a phone, drawn with a finger: the tools and one button for the color and the width are under the paper, and the selected house shows its points as handles"></a>
</p>

**[Try the demo](https://kmk2t.github.io/path2draw/)** · **[Examples](https://kmk2t.github.io/path2draw/examples/)**

## Usage

```sh
npm install path2draw   # or: pnpm add path2draw / bun add path2draw
```

The whole drawing app, its CSS included, in an element with a height:

```ts
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, { storageKey: "my-drawing" });
```

ESM-only, browser-only (needs a bundler, or try `https://kmk2t.github.io/path2draw/path2draw.js`). Setup for npm, pnpm, Yarn and Bun: [Install](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/install.md).

- `path2draw/ui`: [`mountDrawingApp`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#mountdrawingapp) puts the app in an element, and [`openDrawingAppDialog`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#opendrawingappdialog) opens it in a dialog. Their options and callbacks: [`DrawingAppOptions`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-ui.md#drawingappoptions).
- `path2draw`: [`draw`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw.md#draw) draws on your own `<canvas>`, with your own UI and the tools you give it (`penTool`, `eraserTool`, `shapeTool`, `moveTool`, `editTool` and more), undo, saving and export. See [the reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw.md) and [the examples of each feature](https://kmk2t.github.io/path2draw/examples/#features).
- `path2draw/room`: [`createRoom`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-room.md#createroom) joins copies of one drawing, over a connection you bring: see [Draw together](#draw-together).

The package exports only these three import paths. React, Vue, Svelte and SSR frameworks: [examples/react](https://github.com/kmk2t/path2draw/tree/main/demo/examples/react).

## Draw together

`createRoom` of `path2draw/room` puts a drawing in a room, so that people who draw on copies of the same drawing get each other's changes. Each change you finish (a line when you lift the pen, a move, an undo) goes to your `send` as one message of plain JSON, and `receive` writes the changes of the others. The room also sends your cursor position and selected shape IDs so others can see your cursor and selection. Only your own edits go into your undo history and out through `send`. Two drawings on one page, each one's `send` given to the other's `receive`:

```ts
import { draw, penTool } from "path2draw";
import { createRoom } from "path2draw/room";

const canvases = document.querySelectorAll("canvas");
const ann = draw(canvases[0]!, { width: 800, height: 600, tool: penTool() });
const bo = draw(canvases[1]!, { width: 800, height: 600, tool: penTool() });
const annRoom = createRoom(ann, { id: "ann", send: (message) => boRoom.receive(message) });
const boRoom = createRoom(bo, { id: "bo", send: (message) => annRoom.receive(message) });
```

The room has no connection of its own. Between two computers, give `send` and `receive` to yours, such as a WebSocket to a server that passes each message on to everyone else in the room:

```ts
const socket = new WebSocket("wss://example.com/rooms/42");
const room = createRoom(drawing, {
  id: crypto.randomUUID(),
  send: (message) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  },
});
socket.addEventListener("open", () => room.join());
socket.addEventListener("message", (event) => room.receive(JSON.parse(event.data)));
```

The drawing app of `path2draw/ui` goes in a room the same way: `createRoom(app.drawing, …)`. Try it in [the Room example](https://kmk2t.github.io/path2draw/examples/room/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples/room)); every name is in [the reference of `path2draw/room`](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/path2draw-room.md).

The room passes the changes on, and leaves the rest to you:

- **Someone who comes in later** gets the changes made from then on, not the drawing so far. Give it to them: as `data` (the `drawing.toJSON()` of someone who is there, or a copy your server keeps), or as one more message, `{ type: "edit", shapes }` with every shape of `drawing.shapes` by its id.
- **Two people who change one shape at the same time** each end up with the other's shape, because a message replaces a shape whole. To merge such changes, write the messages into a CRDT instead of sending them, and give the room what the CRDT changed: `room.receive({ type: "edit", shapes })`.
- **Who is there, and what they are doing,** the room does show. Each member is sent as `{ id, name, color, cursor, selected }`. On your drawing the room draws each other member's cursor as an arrow with their name, in their color, the same size at any zoom, and an outline around the shapes they have selected. This is on the canvas only: it is not in `drawing.shapes`, `toJSON()`, `toSVG()` or `toBlob()`. While someone has a shape selected, your tools and `select` leave it alone as they leave a locked shape, and it is let go when they select something else, leave, or you call `room.join()` or `room.destroy()`. A shape you had selected first stays yours. The room never forgets a member by time: send a `"leave"` (a server can send it when the connection closes). A name is cut at 24 characters, and a color that is not a CSS color is replaced by one made from the id.

## Docs

- [Reference](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/reference/README.md): every function and type, with what it does and the example pages that use it, made from the source.
- [Examples](https://kmk2t.github.io/path2draw/examples/) ([source](https://github.com/kmk2t/path2draw/tree/main/demo/examples)): one use, or one feature, on each page.
- [Install](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/install.md): the release file, the registry, and when the install fails.
- [Compared with other libraries](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/docs/comparison.md), and when to use something else.
- [Changelog](https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/CHANGELOG.md). The version is 0.x, so the API may change in any release.

## License

[MIT](LICENSE).

# `path2draw/room`

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

A room for a drawing, with `createRoom`: the people who draw on copies of the same drawing get
each other's changes, over a connection of your own.

`createRoom(drawing, options)` puts a drawing of `path2draw` (or `app.drawing` of
`path2draw/ui`) in a room. The room hands each change you make to `options.send` as a plain
JSON message, and writes the messages of the others that you give to `room.receive`. It
connects to nothing itself: carry the messages over a WebSocket, a `BroadcastChannel`, or a
CRDT that merges them.

It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
page that does not import it carries none of it.

```ts
import { … } from "path2draw/room";
```

| Functions | |
| --- | --- |
| [`createRoom`](#createroom) | Puts a drawing in a room. |

| Types | |
| --- | --- |
| [`Room`](#room) | What [`createRoom`](#createroom) returns. |
| [`RoomMember`](#roommember) | Someone in a room, as the messages of the room carry them. |
| [`RoomMessage`](#roommessage) | One message of a room. |
| [`RoomOptions`](#roomoptions) | What [`createRoom`](#createroom) takes besides the drawing. |

## Functions

### `createRoom`

```ts
function createRoom(drawing: Drawing, options: RoomOptions): Room;
```

**Examples:** [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts))

Puts a drawing in a room: the people who draw on copies of the same drawing get each other's
changes. For a drawing of [`draw`](path2draw.md#draw), or the one of the drawing app
(`createRoom(app.drawing, options)`).

The room connects to nothing. It hands each message to `send`, and you give it the messages of
the others with [`Room.receive`](#roomreceive): over a WebSocket, a `BroadcastChannel`, or anything else
that carries JSON.

What the room does with its drawing:

- It sends what you changed: one `"edit"` for each call of [`Drawing.onChange`](path2draw.md#drawingonchange) that has
 shapes and is not made while a tool is pressed (a tool is lifted, `update`, `remove`, `undo`,
 `redo`), with those shapes. None while a tool is pressed, none for a change of the selection
 or the view alone, and none for what `receive` wrote.
- It writes what the others changed, when you give it their `"edit"` ([`Room.receive`](#roomreceive)): it
 is no undo step of yours, and it shows at once, also while you are drawing.
- It tells the others where you are: your pointer over the drawing (in drawing units, `null`
 while it is off the drawing) and the ids you have selected, in a `"move"` once a frame at
 most and not for the values it last sent, and with each `"edit"` and `"join"`. It answers the
 `"join"` of someone else with one `"move"`, and ignores messages with your own id.
- It shows the others on your drawing, on the canvas only (not in `shapes`, `toJSON()`,
 `toSVG()`, `toBlob()` or a download): each member's cursor as an arrow with the name beside
 it, in the member's color, the same size at any zoom and only over the drawing; and an outline
 in that color around the shapes the member has selected, with the name once above them.
 A shape that two members have selected is outlined for the one the room heard of first. The
 name is cut at 24 characters and drawn as text. A color that is not a CSS color is replaced
 by one made from the id, and the name is drawn in black or white, whichever is read on the
 color.
- It keeps the shapes the others have selected from your tools and from `select`, as a locked
 shape is: you cannot erase, move or edit them while someone else has them selected, and
 `select` returns `false` for them. Shapes you had selected first stay yours, and the others
 cannot take them. `update`, `remove`, `undo`, `redo` and `receive` still change them, and the
 drawing, its `toJSON()` and its `onChange` do not tell that a shape is kept. It lets go
 when the member selects other shapes, leaves (`"leave"`), or when you call
 [`Room.join`](#roomjoin) or [`Room.destroy`](#roomdestroy). A member that was heard of is never dropped for
 being quiet: only a `"leave"`, or [`Room.join`](#roomjoin), forgets it.

What it leaves to you:

- It does not merge. An `"edit"` replaces each of its shapes whole, and the one received last
 stays: two people who change one shape at the same time each end up with the other's.
- It does not catch anyone up. It passes on each change once, when it is made, so someone who
 comes in later, or whose connection was down, has missed the changes made until then. Give
 them the drawing: as [`DrawOptions.data`](path2draw.md#drawoptionsdata) (the [`Drawing.toJSON`](path2draw.md#drawingtojson) of someone who is
 there), or as an `"edit"` with every shape of [`Drawing.shapes`](path2draw.md#drawingshapes) by its id.
- With a CRDT that merges the drawing for you, write your `"edit"` messages into it instead of
 passing them on, and give the room what the CRDT changed as an `"edit"` with no `member`.

A drawing is in one room at a time. After `drawing.destroy()` the room does nothing more; call
[`Room.destroy`](#roomdestroy) first, so that the others hear that you left.

| Parameter | |
| --- | --- |
| `drawing` | The drawing to put in the room. |
| `options` | Who you are, and where the messages go. |

**Returns:** The room of `drawing`, with you in it

**Throws:**

- `TypeError` if `id` is not a string of 1 to 64 characters, `name` or `color` is not a
  string, or `send` is not a function
- `Error` if `drawing` is already in a room

## Types

### `Room`

```ts
interface Room { … }
```

**Examples:** [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts))

What [`createRoom`](#createroom) returns: the room of one drawing, with you in it.

#### `Room.destroy`

```ts
destroy(): void;
```

Leaves the room: sends your `"leave"` and stops listening to the drawing, so that nothing more
is sent or written. The cursors and outlines of the others go from the drawing, and the shapes
kept for them are let go. The drawing itself stays as it is, and can be put in a room again.

#### `Room.join`

```ts
join(): void;
```

Tells the others that you are in the room: first forgets the members it knew (their cursors
and outlines go, and the shapes kept for them are let go), then sends a `"join"` with where
you are. The others answer with a `"move"` each, so you get to know them again. Call it when
your connection opens, and again when it opens again. Your changes are sent, and those of the
others written, whether you call it or not.

#### `Room.receive`

```ts
receive(message: RoomMessage): boolean;
```

Takes a message that the room of someone else sent, or an `"edit"` from a CRDT that merges
the drawing.

An `"edit"` is what another copy of the drawing changed, so it is written in another way than
[`Drawing.update`](path2draw.md#drawingupdate) writes your own changes:

- A [`ShapeData`](path2draw.md#shapedata) puts the shape whole, with its id: it is added, or it replaces the shape
 with the same id (a property the other person removed is gone here too). `null` removes the
 shape. A shape whose id is not named does not change, and one that already is as given is
 left alone.
- It is not an undo step of yours: `undo()`, `redo()` and cancelling a press do not take it
 back. It also stays when you undo a change you made to that shape before it came: the shape
 is then as it was received, not as it was before your change. An `undo()` or `redo()` that
 changes no shape this way calls no [`Drawing.onChange`](path2draw.md#drawingonchange), though it changes
 [`Drawing.canUndo`](path2draw.md#drawingcanundo) and [`Drawing.canRedo`](path2draw.md#drawingcanredo): set your Undo and Redo buttons after
 you call them too.
- It does not call [`Drawing.onChange`](path2draw.md#drawingonchange), and it is not sent again, so nothing goes back to
 where it came from.
- It shows at once, also while a tool is pressed; the press goes on. A selected shape that is
 removed leaves the selection.
- Each shape is checked as the shapes of [`DrawOptions.data`](path2draw.md#drawoptionsdata) are. A shape that is not
 valid is skipped, and the others are written.

A `"join"`, a `"move"` and a `"leave"` do not change the shapes. A message that has a `member`
(an `"edit"` too) sets what the room knows of that member, and a `"join"` is answered with one
`"move"` of yours. See [`createRoom`](#createroom) for what is shown of the others.

Parse JSON before passing it to `receive`: the room checks the decoded value
(`room.receive(JSON.parse(text) as RoomMessage)`). If your `send` callback throws while
answering a join, the error propagates to the caller. A message with your own id changes
nothing. After [`Room.destroy`](#roomdestroy) it does nothing.

| Parameter | |
| --- | --- |
| `message` | A message as the `send` of another room got it. |

**Returns:** `true` if the message was taken: an `"edit"` whose shapes were all written (or were
already as given), a `"join"`, a `"move"` or a `"leave"`, or a message with your own id.
`false` if `message` is not a message of a room (nothing changes then), if some shapes of an
`"edit"` were skipped (the others are written), or after [`Room.destroy`](#roomdestroy)

### `RoomMember`

```ts
interface RoomMember { … }
```

Someone in a room, as the messages of the room carry them: you in the messages your room sends,
someone else in the ones it receives.

| Member | Type | |
| --- | --- | --- |
| `color?` | `string` | The color of the member (a CSS color), as [`RoomOptions.color`](#roomoptions) gave it. Left out without one |
| `cursor` | `{ readonly x: number; readonly y: number; } \| null` | Where the pointer of the member is, in drawing units. `null` while it is not on the drawing. A room sends where the pointer of its own drawing is, and shows the cursor of each member it hears of at this place |
| `id` | `string` | The id of the member: unique in the room. 1 to 64 characters |
| `name?` | `string` | The name of the member, as [`RoomOptions.name`](#roomoptions) gave it. Left out without one |
| `selected` | `readonly string[]` | The ids of the shapes the member has selected (the `ids` of [`Drawing.selection`](path2draw.md#drawingselection)). Empty while there are none. A room sends the selection of its own drawing, outlines these shapes on its drawing in the color of the member, and leaves them alone (see [`createRoom`](#createroom)) |

### `RoomMessage`

```ts
type RoomMessage = {
  readonly type: "edit";
  readonly member?: RoomMember;
  readonly shapes: ShapeChanges;
} | {
  readonly type: "join";
  readonly member: RoomMember;
} | {
  readonly type: "move";
  readonly member: RoomMember;
} | {
  readonly type: "leave";
  readonly id: string;
};
```

**Examples:** [room](https://kmk2t.github.io/path2draw/examples/room/) ([source](../../../../demo/examples/room/main.ts))

One message of a room: one thing that happened in it. Plain JSON, so it can be sent as it is.

- `"edit"`: the member finished a change to the drawing. `shapes` has the shapes that changed,
 as [`Drawing.onChange`](path2draw.md#drawingonchange) gets them. A room that receives it writes them in its drawing (see
 [`Room.receive`](#roomreceive)). An `"edit"` with no `member` is a change from somewhere else, such as a
 CRDT that merges the copies of the drawing.
- `"join"`: the member came into the room, or came back. The ones who are there answer it with
 a `"move"`, so the new member gets to know them.
- `"move"`: the pointer or the selection of the member changed.
- `"leave"`: the member with this id is gone.

A room sends an `"edit"` for each change you make, a `"join"` from [`Room.join`](#roomjoin), a
`"move"` when your pointer or your selection changes (once a frame at most, and not for the
values it last sent), and a `"leave"` from [`Room.destroy`](#roomdestroy). An `"edit"` and a `"join"`
carry where you are now.

A room checks the form of each message it receives. It writes the shapes of an `"edit"`. Every
message that has a `member` also tells it who is in the room and where they are: it shows the
cursor and the selection of each member, and a `"leave"` takes the member away (see
[`createRoom`](#createroom)). A message with your own id changes nothing.

### `RoomOptions`

```ts
interface RoomOptions { … }
```

What [`createRoom`](#createroom) takes besides the drawing.

| Member | Type | |
| --- | --- | --- |
| `color?` | `string` | Your color (a CSS color), for the others to show you in. It is sent with you in each message, as `member.color`, and does not change the color you draw in |
| `id` | `string` | Your id in the room: the others tell you apart by it, so it has to be unique among the members. 1 to 64 characters |
| `name?` | `string` | Your name, for the others to show. It is sent with you in each message, as `member.name` |
| `send` | `(message: RoomMessage) => void` | Called with each message of this room, once for each thing that happened here, at the moment it happened. Take it to the rooms of the others in any way you like, and give it to [`Room.receive`](#roomreceive) there. The room keeps no message for later: one that your connection cannot carry now is not sent again. |

/**
 * A room for a drawing, with `createRoom`: the people who draw on copies of the same drawing get
 * each other's changes, over a connection of your own.
 *
 * @remarks
 * `createRoom(drawing, options)` puts a drawing of `path2draw` (or `app.drawing` of
 * `path2draw/ui`) in a room. The room hands each change you make to `options.send` as a plain
 * JSON message, and writes the messages of the others that you give to `room.receive`. It
 * connects to nothing itself: carry the messages over a WebSocket, a `BroadcastChannel`, or a
 * CRDT that merges them.
 *
 * It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
 * page that does not import it carries none of it.
 *
 * @packageDocumentation
 */

import type * as Public from "./publicInterface.ts";
import { createRoom } from "./room/room.ts";

export type { Room, RoomMember, RoomMessage, RoomOptions } from "./publicInterface.ts";

export { createRoom };

createRoom satisfies typeof Public.createRoom;

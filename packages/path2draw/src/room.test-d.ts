import { expectTypeOf } from "vitest";
import type { Drawing, ShapeChanges } from "./index.ts";
import {
  createRoom,
  type Room,
  type RoomMember,
  type RoomMessage,
  type RoomOptions,
} from "./room.ts";
import type { DrawingApp, DrawingAppOptions } from "./ui.ts";

declare const drawing: Drawing;
declare const app: DrawingApp;
declare const shapes: ShapeChanges;
declare const member: RoomMember;

expectTypeOf<RoomMessage["type"]>().toEqualTypeOf<"edit" | "join" | "move" | "leave">();
declare const message: RoomMessage;
if (message.type === "edit") {
  expectTypeOf(message.shapes).toEqualTypeOf<ShapeChanges>();
  expectTypeOf(message.member).toEqualTypeOf<RoomMember | undefined>();
} else if (message.type === "leave") {
  expectTypeOf(message.id).toEqualTypeOf<string>();
} else {
  expectTypeOf(message.member).toEqualTypeOf<RoomMember>();
}

declare const other: Room;
const room = createRoom(drawing, { id: "me", send: (sent) => other.receive(sent) });
expectTypeOf(room).toEqualTypeOf<Room>();
expectTypeOf(createRoom(app.drawing, { id: "me", send: () => {} })).toEqualTypeOf<Room>();
expectTypeOf<Parameters<RoomOptions["send"]>[0]>().toEqualTypeOf<Parameters<Room["receive"]>[0]>();

room.receive({ type: "edit", shapes });
room.receive({ type: "edit", member, shapes });
// @ts-expect-error
room.receive({ type: "join" });
// @ts-expect-error
room.receive({ type: "leave", member });

expectTypeOf<RoomMember["selected"]>().toEqualTypeOf<readonly string[]>();
expectTypeOf<RoomMember["cursor"]>().toEqualTypeOf<{
  readonly x: number;
  readonly y: number;
} | null>();
expectTypeOf(room.join).toEqualTypeOf<() => void>();
expectTypeOf(room.destroy).toEqualTypeOf<() => void>();
expectTypeOf(room.receive).returns.toEqualTypeOf<boolean>();

// @ts-expect-error
room.editing;
// @ts-expect-error
const withRoom: DrawingAppOptions = { room };
expectTypeOf(withRoom).toBeObject();

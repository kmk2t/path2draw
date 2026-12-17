import { writeShapes } from "../pointer/internals.ts";
import type { Drawing, Room, RoomMember, RoomMessage, RoomOptions } from "../publicInterface.ts";

const inARoom = new WeakSet<Drawing>();

type Plain = Readonly<Record<string, unknown>>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= 64;
const isStringOrNothing = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

function isMember(value: unknown): value is RoomMember {
  if (!isPlain(value)) return false;
  const { id, name, color, cursor, selected } = value;
  return (
    isId(id) &&
    isStringOrNothing(name) &&
    isStringOrNothing(color) &&
    (cursor === null ||
      (isPlain(cursor) && Number.isFinite(cursor.x) && Number.isFinite(cursor.y))) &&
    Array.isArray(selected) &&
    selected.every((selectedId) => typeof selectedId === "string")
  );
}

function isMessage(value: unknown): value is RoomMessage {
  if (!isPlain(value)) return false;
  switch (value.type) {
    case "edit":
      return isPlain(value.shapes) && (value.member === undefined || isMember(value.member));
    case "join":
    case "move":
      return isMember(value.member);
    case "leave":
      return isId(value.id);
    default:
      return false;
  }
}

const senderId = (message: RoomMessage): string | undefined =>
  message.type === "leave" ? message.id : message.member?.id;

export function createRoom(drawing: Drawing, options: RoomOptions): Room {
  const { id, name, color, send } = (isPlain(options) ? options : {}) as Partial<RoomOptions>;
  if (!isId(id)) throw new TypeError("createRoom: id must be a string of 1 to 64 characters");
  if (!isStringOrNothing(name)) throw new TypeError("createRoom: name must be a string");
  if (!isStringOrNothing(color)) throw new TypeError("createRoom: color must be a string");
  if (typeof send !== "function") throw new TypeError("createRoom: send must be a function");
  if (inARoom.has(drawing)) {
    throw new Error("createRoom: the drawing is already in a room; destroy that room first");
  }
  inARoom.add(drawing);

  const me: RoomMember = Object.freeze({
    id,
    ...(name !== undefined && { name }),
    ...(color !== undefined && { color }),
    cursor: null,
    selected: Object.freeze([]),
  });
  let open = true;
  const stopListening = drawing.onChange((change) => {
    if (Object.keys(change.shapes).length > 0) {
      send({ type: "edit", member: me, shapes: change.shapes });
    }
  });

  return {
    receive(message: RoomMessage): boolean {
      if (!open || !isMessage(message)) return false;
      if (senderId(message) === id || message.type !== "edit") return true;
      return writeShapes(drawing, message.shapes);
    },
    join() {
      if (open) send({ type: "join", member: me });
    },
    destroy() {
      if (!open) return;
      open = false;
      stopListening();
      inARoom.delete(drawing);
      send({ type: "leave", id });
    },
  };
}

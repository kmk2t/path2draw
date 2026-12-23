import { penTool, type Tool } from "path2draw";
import { createRoom, type Room, type RoomMember, type RoomMessage } from "path2draw/room";
import { board, type Xy } from "./eraser-board.ts";
import { fire, frames } from "./page.ts";

export const RED = "#e03131";
export const BLUE = "#2020e0";

export function roomBoard(
  id: string,
  options: {
    tool?: Tool | null;
    name?: string;
    color?: string;
    send?: (message: RoomMessage) => void;
    shownWidth?: number;
    syncThrottle?: number;
  } = {},
) {
  const b = board(options.tool === undefined ? penTool() : options.tool, {
    shownWidth: options.shownWidth ?? 800,
  });
  const sent: RoomMessage[] = [];
  const room: Room = createRoom(b.drawing, {
    id,
    ...(options.name !== undefined && { name: options.name }),
    ...(options.color !== undefined && { color: options.color }),
    ...(options.syncThrottle !== undefined && { syncThrottle: options.syncThrottle }),
    send(message) {
      sent.push(message);
      options.send?.(message);
    },
  });
  const moves = () =>
    sent.filter(
      (message): message is Extract<RoomMessage, { type: "move" }> => message.type === "move",
    );
  const cursors = () => moves().map((message) => message.member.cursor);
  const hover = (at: Xy | null) =>
    at
      ? fire(b.canvas, "pointermove", ...at, { buttons: 0 })
      : fire(b.canvas, "pointerleave", 0, 0);
  return { b, room, sent, moves, cursors, hover };
}

export const peer = (id: string, more: Partial<RoomMember> = {}): RoomMember => ({
  id,
  name: id,
  color: RED,
  cursor: null,
  selected: [],
  ...more,
});

/** The message of the member `you`, who has these shapes selected. */
export const selects = (...selected: string[]): RoomMessage => ({
  type: "move",
  member: peer("you", { selected }),
});

type Side = { tool?: Tool | null; name?: string; color?: string; syncThrottle?: number };

export function pair(one: Side = {}, two: Side = {}) {
  const rooms: Record<string, Room> = {};
  const to = (id: string) => (message: RoomMessage) =>
    rooms[id]?.receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
  const first = roomBoard("one", { name: "Ann", color: RED, ...one, send: to("two") });
  const second = roomBoard("two", { name: "Bo", color: BLUE, ...two, send: to("one") });
  rooms.one = first.room;
  rooms.two = second.room;
  return { one: first, two: second };
}

export { frames };

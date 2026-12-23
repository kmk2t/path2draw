import {
  canvasOf,
  freezeShapes,
  isDestroyed,
  onPaint,
  onWrite,
  writeShapes,
} from "../pointer/internals.ts";
import type {
  Drawing,
  Room,
  RoomMember,
  RoomMessage,
  RoomOptions,
  ShapeChanges,
  ShapeData,
} from "../publicInterface.ts";
import { paintPeers } from "./paint.ts";
import { PEER_LIMIT, type Peer, peerOf } from "./peers.ts";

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
  const { id, name, color, cursor, selected, editing } = value;
  return (
    isId(id) &&
    isStringOrNothing(name) &&
    isStringOrNothing(color) &&
    (cursor === null ||
      (isPlain(cursor) && Number.isFinite(cursor.x) && Number.isFinite(cursor.y))) &&
    Array.isArray(selected) &&
    selected.every((selectedId) => typeof selectedId === "string") &&
    (editing === undefined ||
      (isPlain(editing) &&
        Object.values(editing).every((shape) => shape === null || isPlain(shape))))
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
  const { id, name, color, send, syncThrottle } = (
    isPlain(options) ? options : {}
  ) as Partial<RoomOptions>;
  if (!isId(id)) throw new TypeError("createRoom: id must be a string of 1 to 64 characters");
  if (!isStringOrNothing(name)) throw new TypeError("createRoom: name must be a string");
  if (!isStringOrNothing(color)) throw new TypeError("createRoom: color must be a string");
  if (typeof send !== "function") throw new TypeError("createRoom: send must be a function");
  if (syncThrottle !== undefined) {
    if (typeof syncThrottle !== "number") {
      throw new TypeError("createRoom: syncThrottle must be a number");
    }
    if (!Number.isFinite(syncThrottle) || syncThrottle < 0) {
      throw new RangeError("createRoom: syncThrottle must be a finite number of 0 or more");
    }
  }
  if (inARoom.has(drawing)) {
    throw new Error("createRoom: the drawing is already in a room; destroy that room first");
  }

  let open = true;
  let cursor: RoomMember["cursor"] = null;
  const peers = new Map<string, Peer>();
  let frame = 0;
  let repaint = false;
  const editing = new Map<string, ShapeData | null>();
  let editingChanged = false;
  let editingOut: ShapeChanges | undefined;
  let editingOutAt = Number.NEGATIVE_INFINITY;
  let editingOuts = 0;
  let told = JSON.stringify([null, [], 0]);

  const meNow = (): RoomMember => {
    const selected = Object.freeze([...drawing.selection.ids]);
    told = JSON.stringify([cursor, selected, editingOuts]);
    return Object.freeze({
      id,
      ...(name !== undefined && { name }),
      ...(color !== undefined && { color }),
      cursor,
      selected,
      ...(editingOut && { editing: editingOut }),
    });
  };
  const flush = (time: number): void => {
    frame = 0;
    if (!open || isDestroyed(drawing)) return;
    // A press that ends with nothing changed calls no onChange: see here that it has ended
    if (!drawing.active && (editingOut || editingChanged)) dropEditing();
    if (editingChanged) {
      if (time - editingOutAt >= (syncThrottle ?? 0)) {
        editingChanged = false;
        editingOut = Object.freeze(Object.fromEntries(editing));
        editingOutAt = time;
        editingOuts++;
      } else {
        nextFrame();
      }
    }
    if (editingOut) nextFrame();
    if (JSON.stringify([cursor, drawing.selection.ids, editingOuts]) !== told) {
      send({ type: "move", member: meNow() });
    }
    if (repaint) {
      repaint = false;
      drawing.redraw();
    }
  };
  const dropEditing = (): void => {
    editing.clear();
    editingChanged = false;
    if (editingOut) {
      editingOut = undefined;
      editingOuts++;
      nextFrame();
    }
  };
  const nextFrame = (): void => {
    if (!frame && open) frame = requestAnimationFrame(flush);
  };
  const show = (): void => {
    repaint = true;
    nextFrame();
  };

  const freezeSelectedByPeers = (): void => {
    const yours = new Set(drawing.selection.ids);
    const ids = new Set<string>();
    for (const peer of peers.values()) {
      for (const shape of peer.selected) if (!yours.has(shape)) ids.add(shape);
      for (const [shape] of peer.editing) if (!yours.has(shape)) ids.add(shape);
    }
    freezeShapes(drawing, ids);
  };
  const forget = (): void => {
    peers.clear();
    freezeSelectedByPeers();
    show();
  };
  const selectionChanged = (): void => {
    freezeSelectedByPeers();
    nextFrame();
  };

  const watchPointer = (): (() => void) => {
    const canvas = canvasOf(drawing);
    const move = (event: PointerEvent): void => {
      const { x, y } = drawing.pointOf(event);
      const on =
        !Number.isFinite(drawing.width) ||
        (x >= 0 && x <= drawing.width && y >= 0 && y <= drawing.height);
      cursor = on ? Object.freeze({ x, y }) : null;
      nextFrame();
    };
    const leave = (): void => {
      cursor = null;
      nextFrame();
    };
    canvas?.addEventListener("pointermove", move);
    canvas?.addEventListener("pointerleave", leave);
    return () => {
      canvas?.removeEventListener("pointermove", move);
      canvas?.removeEventListener("pointerleave", leave);
    };
  };

  const stopListening = drawing.onChange((change) => {
    if (drawing.active) {
      if (syncThrottle !== undefined) {
        for (const [shapeId, shape] of Object.entries(change.shapes)) {
          if (editing.get(shapeId) !== shape) {
            editing.set(shapeId, shape);
            editingChanged = true;
          }
        }
        if (editingChanged) nextFrame();
      }
    } else {
      dropEditing();
      if (Object.keys(change.shapes).length > 0) {
        send({ type: "edit", member: meNow(), shapes: change.shapes });
      }
    }
    if (change.selection) selectionChanged();
  });
  inARoom.add(drawing);
  const stops = [
    stopListening,
    onWrite(drawing, (change) => {
      if (change.selection) selectionChanged();
    }),
    watchPointer(),
    onPaint(drawing, (ctx, unitsPerPixel) =>
      paintPeers(ctx, unitsPerPixel, drawing, peers.values()),
    ),
  ];

  return {
    receive(message: RoomMessage): boolean {
      if (!open || isDestroyed(drawing) || !isMessage(message)) return false;
      if (senderId(message) === id) return true;
      if (message.type === "leave") {
        if (peers.delete(message.id)) {
          freezeSelectedByPeers();
          show();
        }
        return true;
      }
      if (message.member) {
        if (peers.has(message.member.id) || peers.size < PEER_LIMIT) {
          const peer = peerOf(message.member);
          if (peers.get(peer.id)?.signature !== peer.signature) {
            peers.set(peer.id, peer);
            freezeSelectedByPeers();
            show();
          }
        }
        if (message.type === "join") send({ type: "move", member: meNow() });
      }
      return message.type === "edit" ? writeShapes(drawing, message.shapes) : true;
    },
    join() {
      if (!open || isDestroyed(drawing)) return;
      forget();
      send({ type: "join", member: meNow() });
    },
    destroy() {
      if (!open) return;
      open = false;
      for (const stop of stops) stop();
      if (frame) cancelAnimationFrame(frame);
      peers.clear();
      freezeShapes(drawing, []);
      drawing.redraw();
      inARoom.delete(drawing);
      send({ type: "leave", id });
    },
  };
}

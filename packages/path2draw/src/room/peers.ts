import { checkedShape } from "../pointer/internals.ts";
import type { RoomMember, ShapeData } from "../publicInterface.ts";

export const NAME_LIMIT = 24;

/** The longest color a room keeps: a longer one is no color it can use */
export const COLOR_LIMIT = 100;

/** How many members a room keeps, and how much of the selected and editing of each */
export const PEER_LIMIT = 64;
const SELECTED_LIMIT = 1000;
const EDITING_LIMIT = 100;

export interface Peer {
  readonly id: string;
  readonly name: string | undefined;
  readonly color: string | undefined;
  readonly cursor: { readonly x: number; readonly y: number } | null;
  readonly selected: readonly string[];
  readonly editing: readonly (readonly [id: string, shape: ShapeData | null])[];
  readonly signature: string;
}

export function shortName(name: string | undefined): string | undefined {
  if (name === undefined) return undefined;
  let end = 0;
  let count = 0;
  for (const character of name) {
    if (++count > NAME_LIMIT) return name.slice(0, end);
    end += character.length;
  }
  return name;
}

export function peerOf({ id, name, color, cursor, selected, editing }: RoomMember): Peer {
  const short = shortName(name);
  const at = cursor && Object.freeze({ x: cursor.x, y: cursor.y });
  const ids = Object.freeze(selected.slice(0, SELECTED_LIMIT));
  const usable = color !== undefined && color.length <= COLOR_LIMIT ? color : undefined;
  const shown: [string, ShapeData | null][] = [];
  for (const [shapeId, value] of Object.entries(editing ?? {}).slice(0, EDITING_LIMIT)) {
    const shape = value && checkedShape(shapeId, value);
    if (shape !== undefined) shown.push([shapeId, shape]);
  }
  return {
    id,
    name: short,
    color: usable,
    cursor: at,
    selected: ids,
    editing: shown,
    signature: JSON.stringify([short, usable, at?.x, at?.y, ids, shown]),
  };
}

export function colorOfId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360} 70% 40%)`;
}

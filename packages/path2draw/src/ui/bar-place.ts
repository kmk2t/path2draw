import type { Edges } from "./clear-room.ts";

const CORNER_AND_FINGER_CSS_PX = 22;

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Place {
  readonly left: number;
  readonly top: number;
}

const ABOVE_A_FIELD_CSS_PX = 8;

/**
 * Above the field, at its left edge. Without room there, at the bottom of the room and not just
 * below the field: the field grows downwards, and the bar is not to move from under the finger.
 */
export function placeBesideField(field: Place, bar: Size, room: Edges): Place {
  const above = field.top - ABOVE_A_FIELD_CSS_PX - bar.height;
  const lowest = Math.max(room.top, room.bottom - bar.height);
  return {
    left: Math.max(room.left, Math.min(room.right - bar.width, field.left)),
    top: above >= room.top && above <= lowest ? above : lowest,
  };
}

export function placeBar(shapes: Edges | undefined, bar: Size, room: Edges): Place {
  const lowest = Math.max(room.top, room.bottom - bar.height);
  const farthest = Math.max(room.left, room.right - bar.width);
  const { left, right } = shapes ?? room;
  const middle = (left + right - bar.width) / 2;
  const across = Math.max(room.left, Math.min(farthest, middle));
  if (!shapes) return { left: across, top: lowest };

  const above = shapes.top - CORNER_AND_FINGER_CSS_PX - bar.height;
  const below = shapes.bottom + CORNER_AND_FINGER_CSS_PX;
  const inside = shapes.bottom - CORNER_AND_FINGER_CSS_PX - bar.height;
  const clearOfTheUpperCorners = inside >= shapes.top + CORNER_AND_FINGER_CSS_PX;
  const isInTheRoom = (top: number) => top >= room.top && top + bar.height <= room.bottom;
  const top = [above, below, ...(clearOfTheUpperCorners ? [inside] : [])].find(isInTheRoom);
  return { left: across, top: top ?? lowest };
}

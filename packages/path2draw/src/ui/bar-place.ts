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

export function placeAboveFieldOrAtTheBottom(field: Place, bar: Size, room: Edges): Place {
  const above = field.top - ABOVE_A_FIELD_CSS_PX - bar.height;
  const lowest = Math.max(room.top, room.bottom - bar.height);
  return {
    left: Math.max(room.left, Math.min(room.right - bar.width, field.left)),
    top: above >= room.top && above <= lowest ? above : lowest,
  };
}

/** `handle` is the center of the handle that rotates the shapes. */
export function placeBar(shapes: Edges | undefined, bar: Size, room: Edges, handle?: Place): Place {
  const lowest = Math.max(room.top, room.bottom - bar.height);
  const farthest = Math.max(room.left, room.right - bar.width);
  const { left, right } = shapes ?? room;
  const middle = (left + right - bar.width) / 2;
  const across = Math.max(room.left, Math.min(farthest, middle));
  if (!shapes) return { left: across, top: lowest };

  const highest = Math.min(shapes.top, handle?.top ?? shapes.top);
  const lowestOfThem = Math.max(shapes.bottom, handle?.top ?? shapes.bottom);
  const above = highest - CORNER_AND_FINGER_CSS_PX - bar.height;
  const below = lowestOfThem + CORNER_AND_FINGER_CSS_PX;
  const inside = shapes.bottom - CORNER_AND_FINGER_CSS_PX - bar.height;
  const clearOfTheUpperCorners = inside >= shapes.top + CORNER_AND_FINGER_CSS_PX;
  const isInTheRoom = (top: number) => top >= room.top && top + bar.height <= room.bottom;
  const isNear = (at: number, from: number, length: number) =>
    at > from - CORNER_AND_FINGER_CSS_PX && at < from + length + CORNER_AND_FINGER_CSS_PX;
  const isOnTheHandle =
    !!handle && isNear(handle.top, inside, bar.height) && isNear(handle.left, across, bar.width);
  const canBeInside = clearOfTheUpperCorners && !isOnTheHandle;
  const top = [above, below, ...(canBeInside ? [inside] : [])].find(isInTheRoom);
  return { left: across, top: top ?? lowest };
}

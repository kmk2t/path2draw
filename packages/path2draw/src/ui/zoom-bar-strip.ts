interface Size {
  width: number;
  height: number;
}

/** The box of the zoom bar, and how far its box is from the right and the bottom of the room. */
export interface BarBox extends Size {
  right: number;
  bottom: number;
}

/** Space left between the zoom bar and the paper. */
const GAP = 8;

/** A paper that leaves less than this on every side fills the room, so the bar may stay over it. */
const THE_PAPER_FILLS_THE_ROOM_BELOW = 4;

/**
 * How tall a strip at the bottom of the room has to be, so that the zoom bar (at the bottom right
 * corner of the room) does not cover the paper at zoom 1. The paper is shown whole in the room:
 * where the margin round it already holds the bar, or the paper fills the room, the strip is 0.
 * Otherwise the room is made this much shorter from below, the paper is shown in the rest of it,
 * and the bar stays in the strip. It is no taller than it has to be, so it grows from 0 with the
 * paper's height as the room gets shorter.
 */
export function stripUnderTheRoom(room: Size, paper: Size, bar: BarBox): number {
  if (!(bar.width > 0 && bar.height > 0 && paper.width > 0 && paper.height > 0)) return 0;
  const width = Math.min(room.width, (room.height * paper.width) / paper.height);
  const height = Math.min(room.height, (room.width * paper.height) / paper.width);
  const across = (room.width - width) / 2;
  const down = (room.height - height) / 2;
  if (Math.max(across, down) < THE_PAPER_FILLS_THE_ROOM_BELOW) return 0;
  if (across >= bar.right + bar.width + GAP) return 0;
  const needed = bar.bottom + bar.height + GAP;
  if (down >= needed) return 0;
  return Math.ceil(Math.min(needed, 2 * needed - down * 2));
}

import { describe, expect, it } from "vitest";
import { clearRoom, type Edges } from "./clear-room.ts";

const edges = (left: number, top: number, right: number, bottom: number): Edges => ({
  left,
  top,
  right,
  bottom,
});

describe("clearRoom", () => {
  const phone = edges(0, 0, 390, 844);
  const top = edges(0, 0, 390, 66);
  const controls = edges(8, 780, 382, 836);

  it("is between the top bar and the tools", () => {
    expect(clearRoom(phone, { atTheSides: false, topWithItsGap: top, controls })).toEqual(
      edges(0, 66, 390, 772),
    );
  });

  it("is between the two columns when the app is low and wide", () => {
    const room = clearRoom(edges(0, 0, 844, 390), {
      atTheSides: true,
      topWithItsGap: edges(780, 0, 844, 390),
      controls: edges(8, 20, 60, 370),
    });
    expect(room).toEqual(edges(68, 0, 780, 390));
  });

  it("ends at the list of shapes while it is open on a wide app", () => {
    const wide = edges(0, 0, 1280, 800);
    const bars = {
      atTheSides: false,
      topWithItsGap: edges(0, 0, 1280, 54),
      controls: edges(400, 736, 880, 792),
    };
    expect(clearRoom(wide, bars)).toEqual(edges(0, 54, 1280, 728));
    const layers = edges(982, 54, 1272, 400);
    expect(clearRoom(wide, { ...bars, layers })).toEqual(edges(0, 54, 974, 728));
  });

  it("goes to the edge of the canvas where there is no bar", () => {
    expect(clearRoom(phone, { atTheSides: false })).toEqual(phone);
    expect(clearRoom(phone, { atTheSides: true })).toEqual(phone);
    expect(clearRoom(phone, { atTheSides: false, controls })).toEqual(edges(0, 0, 390, 772));
    expect(clearRoom(phone, { atTheSides: false, topWithItsGap: top })).toEqual(
      edges(0, 66, 390, 844),
    );
  });

  it("is measured from the top left of the canvas, wherever the app is on the page", () => {
    const moved = (at: Edges) => edges(at.left + 100, at.top + 50, at.right + 100, at.bottom + 50);
    const bars = { atTheSides: false, topWithItsGap: moved(top), controls: moved(controls) };
    expect(clearRoom(moved(phone), bars)).toEqual(edges(0, 66, 390, 772));
  });

  it("is the whole canvas when the bars leave nothing", () => {
    const tiny = edges(0, 0, 300, 100);
    const bars = {
      atTheSides: false,
      topWithItsGap: edges(0, 0, 300, 60),
      controls: edges(0, 50, 300, 100),
    };
    expect(clearRoom(tiny, bars)).toEqual(tiny);
  });
});

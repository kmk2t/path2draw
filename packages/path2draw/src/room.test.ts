import { describe, expect, it } from "vitest";
import * as room from "./room.ts";

describe("path2draw/room", () => {
  it("exports createRoom, and no other value", () => {
    expect(Object.keys(room)).toEqual(["createRoom"]);
    expect(room.createRoom.name).toBe("createRoom");
  });
});

import { expect, it } from "vitest";
import { zip } from "./zip.ts";

it("puts files into a zip that says where each is, how long it is and its checksum", async () => {
  const bytes = new Uint8Array(
    await zip({ "media/a.svg": "123456789", "media/あ.svg": "<svg/>" }).arrayBuffer(),
  );
  const view = new DataView(bytes.buffer);
  const text = (at: number, length: number) =>
    new TextDecoder().decode(bytes.subarray(at, at + length));

  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  expect(view.getUint16(end + 10, true)).toBe(2);
  const size = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  expect(at + size).toBe(end);

  const found: Record<string, string> = {};
  for (let i = 0; i < 2; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const [length, nameLength] = [view.getUint32(at + 24, true), view.getUint16(at + 28, true)];
    const name = text(at + 46, nameLength);
    const local = view.getUint32(at + 42, true);
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint32(local + 14, true)).toBe(view.getUint32(at + 16, true));
    expect(text(local + 30, nameLength)).toBe(name);
    found[name] = text(local + 30 + nameLength, length);
    // The value every description of CRC-32 gives for these nine digits
    if (i === 0) expect(view.getUint32(at + 16, true)).toBe(0xcbf43926);
    at += 46 + nameLength;
  }
  expect(found).toEqual({ "media/a.svg": "123456789", "media/あ.svg": "<svg/>" });
});

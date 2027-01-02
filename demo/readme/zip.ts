// A zip file whose files are only put together, not compressed: enough for a few small SVGs.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  return crc;
});
const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  return ~crc >>> 0;
};

const UTF8_NAMES = 0x0800;
// 1 January 1980, the first day a zip can say: the files do not differ from one save to the next
const DATE = 0x0021;

/** Each field is its size in bytes (2 or 4) and its value */
function fields(
  ...all: readonly (readonly [size: 2 | 4, value: number])[]
): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(all.reduce((sum, [size]) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of all) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
}

/** The files as one zip: their paths in it, and their text */
export function zip(files: Readonly<Record<string, string>>): Blob {
  const encoder = new TextEncoder();
  const local: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  const sizeOf = (parts: readonly Uint8Array[]) => parts.reduce((sum, p) => sum + p.length, 0);
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const about = [
      ...([
        [2, 20],
        [2, UTF8_NAMES],
        [2, 0],
        [2, 0],
        [2, DATE],
      ] as const),
      ...([
        [4, crc32(data)],
        [4, data.length],
        [4, data.length],
      ] as const),
      ...([
        [2, name.length],
        [2, 0],
      ] as const),
    ] as const;
    const offset = sizeOf(local);
    local.push(fields([4, 0x04034b50], ...about), name, data);
    central.push(
      fields([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
      name,
    );
  }
  const count = Object.keys(files).length;
  const end = fields(
    ...([
      [4, 0x06054b50],
      [2, 0],
      [2, 0],
      [2, count],
      [2, count],
    ] as const),
    ...([
      [4, sizeOf(central)],
      [4, sizeOf(local)],
      [2, 0],
    ] as const),
  );
  return new Blob([...local, ...central, end], { type: "application/zip" });
}

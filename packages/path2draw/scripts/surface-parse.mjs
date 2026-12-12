// Reads docs/reference/surface.md, which the root's scripts/api-surface.mjs writes (bun run api).
const BLOCK = "```text";

const LINE =
  /^(?<key>\S+) (?<kind>[a-z-]+)(?<readonly> readonly)?(?: (?<name>[^\s?:]+))?(?<optional>\?)?(?:: (?<type>.*))?$/;

/**
 * The records of a surface page, by key.
 * @param {string} page the text of docs/reference/surface.md
 * @returns {Map<string, { key: string, kind: string, readonly: boolean, name?: string,
 *   optional: boolean, type?: string }>}
 */
export function parseSurface(page) {
  const start = page.indexOf(`${BLOCK}\n`);
  if (start === -1) throw new Error(`the surface has no ${BLOCK} block`);
  const body = page.slice(start + BLOCK.length + 1).split("\n```")[0];
  const records = new Map();
  for (const text of body.split("\n").filter(Boolean)) {
    const m = LINE.exec(text);
    if (!m?.groups) throw new Error(`the surface has a line it cannot read: ${text}`);
    const { key, kind, readonly, name, optional, type } = m.groups;
    records.set(key, {
      key,
      kind,
      readonly: readonly !== undefined,
      name,
      optional: optional !== undefined,
      type,
    });
  }
  return records;
}

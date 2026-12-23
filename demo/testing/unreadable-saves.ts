const style = { strokeStyle: "#000", lineWidth: 5 };
const saved = (ofTheShape: object, ofTheDrawing: object = {}) =>
  JSON.stringify({
    schema: 2,
    width: 800,
    height: 600,
    shapes: { a: { id: "a", z: "1", type: "path", d: "M 10 10 L 90 90", style, ...ofTheShape } },
    ...ofTheDrawing,
  });

export const READABLE_SAVE = saved({});

export const UNREADABLE_SAVES = [
  ["a kind of shape it does not know", saved({ type: "hologram" })],
  ["a field of a shape it does not know", saved({ glow: 3 })],
  ["a style it does not know", saved({ style: { ...style, glow: 3 } })],
  ["a field of the drawing it does not know", saved({}, { pages: 2 })],
  ["a newer schema", saved({}, { schema: 99 })],
  ["broken JSON", READABLE_SAVE.slice(0, -5)],
] as const;

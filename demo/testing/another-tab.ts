import type { DrawingData, ShapeData } from "path2draw";

export function saveInAnotherTab(key: string, newValue: string | null): void {
  const oldValue = localStorage.getItem(key);
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  window.dispatchEvent(
    new StorageEvent("storage", { key, oldValue, newValue, storageArea: localStorage }),
  );
}

export const lineShape = (id: string, d = "M 10 10 L 90 90"): ShapeData => ({
  id,
  z: "1",
  d,
  style: { strokeStyle: "#000", lineWidth: 5 },
});

export function drawingWith(...shapes: readonly ShapeData[]): string {
  const data = {
    schema: 2,
    width: 800,
    height: 600,
    shapes: Object.fromEntries(shapes.map((shape) => [shape.id, { type: "path", ...shape }])),
  };
  return JSON.stringify(data satisfies DrawingData);
}

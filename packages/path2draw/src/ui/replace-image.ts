import type { Drawing, ShapeDraft } from "../index.ts";
import {
  fromDOMMatrix2DInit,
  type Matrix,
  multiply,
  type Patch,
  patchesOf,
  toolEnvOf,
  zBetween,
} from "../pointer/internals.ts";

const MOST_GROUPS_AROUND_A_SHAPE = 32;

export interface Replacement {
  readonly ids: readonly string[];
  readonly preview: readonly Patch[];
  write(): void;
}

function zsBetween(lower: string | null, upper: string | null, count: number): string[] {
  if (count <= 0) return [];
  const middle = zBetween(lower, upper);
  const below = count >> 1;
  return [
    ...zsBetween(lower, middle, below),
    middle,
    ...zsBetween(middle, upper, count - 1 - below),
  ];
}

const matrixOf = (transform: NonNullable<ShapeDraft["transform"]>): Matrix =>
  Array.isArray(transform)
    ? (transform as unknown as Matrix)
    : fromDOMMatrix2DInit(transform as DOMMatrix2DInit);

export function planReplacement(
  drawing: Drawing,
  id: string,
  pixels: { readonly width: number; readonly height: number },
  drafts: readonly ShapeDraft[],
): Replacement | undefined {
  const { shapes } = drawing;
  const at = shapes.findIndex((shape) => shape.id === id);
  const shape = shapes[at];
  const store = toolEnvOf(drawing)?.store;
  if (!shape?.image || !store) return undefined;
  const { image, groups: around = [], groupMotions, groupFilters, style } = shape;

  const scene = store.getScene().shapes;
  const next = shapes[at + 1];
  const restacked: Patch[] = [];
  let zs: string[];
  if (next?.z === shape.z) {
    const all = zsBetween(null, null, shapes.length + drafts.length);
    zs = all.splice(at + 1, drafts.length);
    for (const [i, { id: other }] of shapes.entries()) {
      const old = scene[other];
      const z = all[i];
      if (old && z) restacked.push({ op: "put", shape: { ...old, z } });
    }
  } else zs = zsBetween(shape.z, next?.z ?? null, drafts.length);

  const pixelsToDrawing = multiply(shape.transform ?? [1, 0, 0, 1, 0, 0], [
    image.width / pixels.width,
    0,
    0,
    image.height / pixels.height,
    0,
    0,
  ]);
  const made = patchesOf(
    drawing,
    drafts.map((draft, i) => {
      const inside = drafts.length > 1 ? (draft.groups ?? []) : [];
      const fits = around.length + inside.length <= MOST_GROUPS_AROUND_A_SHAPE;
      return {
        ...draft,
        z: zs[i] as string,
        transform: draft.transform
          ? multiply(pixelsToDrawing, matrixOf(draft.transform))
          : pixelsToDrawing,
        groups: fits ? [...around, ...inside] : around,
        ...(groupMotions && { groupMotions }),
        ...(groupFilters && { groupFilters }),
        ...(style.globalAlpha !== undefined && {
          style: {
            ...draft.style,
            globalAlpha: style.globalAlpha * (draft.style?.globalAlpha ?? 1),
          },
        }),
      };
    }),
  );
  const own = scene[id];
  if (!made || !own) return undefined;
  const hiddenButStillDecoded: Patch = { op: "put", shape: { ...own, hidden: true } };
  const patches = [...restacked, ...made.patches];
  return {
    ids: made.ids,
    preview: [...patches, hiddenButStillDecoded],
    write: () => store.apply([...patches, { op: "delete", id }]),
  };
}
